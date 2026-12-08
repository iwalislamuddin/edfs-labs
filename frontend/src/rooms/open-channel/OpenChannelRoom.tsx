import { useEffect, useMemo, useRef, useState } from 'react'
import { fmt } from '../../lab/chart'
import { fitCanvas } from '../../lab/draw'
import { Segmented, Slider } from '../../ui/controls'
import { NotesCards, Readout, type Row } from '../../ui/readout'
import {
  area,
  belanger,
  criticalDepth,
  criticalSlope,
  depthAtEnergy,
  froude,
  hydraulicJump,
  hydR,
  manningQ,
  normalDepth,
  overBump,
  specificEnergy,
  topWidth,
  wetted,
} from './chan'
import { drawChart } from './charts'
import {
  clampParams,
  MATERIALS,
  parseQuery,
  RANGES,
  secOf,
  SETUPS,
  SHAPES,
  shapeDefaults,
  toQuery,
  type Params,
  type Setup,
} from './model'
import { drawBump, drawJump, drawUniform, type Layout } from './stage'
import { t } from '../../i18n'

// ---------- perhitungan memo ----------

function computeUni(p: Params) {
  const s = secOf(p)
  const S = p.S / 1000
  const yn = normalDepth(s, p.Q, p.n, S)
  const yc = criticalDepth(s, p.Q)
  return { s, S, yn, yc, Fr: yn === null ? null : froude(s, yn, p.Q), Sc: criticalSlope(s, p.Q, p.n) }
}

function computeEnergy(p: Params) {
  const s = secOf(p)
  const yc = criticalDepth(s, p.Q)
  const Emin = specificEnergy(s, yc, p.Q)
  const sub = p.sup === 0
  // kedalaman hulu mengikuti cabang yang dipilih
  const y1 = sub ? Math.max(p.y1, yc * 1.001) : Math.min(p.y1, yc * 0.999)
  const bump = overBump(s, p.Q, y1, p.dz, sub)
  const Eup = bump.choked && bump.y1new !== null ? bump.Emin + p.dz : bump.E1
  // kedalaman hilir: cabang sama pada energi hulu (tanpa kehilangan); setelah tercekik: cabang super
  const yDown = bump.choked ? depthAtEnergy(s, p.Q, Eup, false) ?? bump.yc : depthAtEnergy(s, p.Q, bump.E1, sub) ?? y1
  return { s, yc, Emin, sub, y1, bump, yDown, Eup }
}

function computeJump(p: Params) {
  const s = secOf(p)
  const yc = criticalDepth(s, p.Q)
  const y1 = Math.min(p.yg, yc * 0.985)
  const jump = hydraulicJump(s, p.Q, y1)
  return { s, yc, y1, jump }
}

export default function OpenChannelRoom({ query, onQuery }: { query: string; onQuery: (q: string) => void }) {
  const init = useMemo(() => parseQuery(query), []) // eslint-disable-line react-hooks/exhaustive-deps
  const [setup, setSetup] = useState<Setup>(init.setup)
  const [p, setP] = useState<Params>(init.params)
  const [grabbing, setGrabbing] = useState(false)

  useEffect(() => onQuery(toQuery(setup, p)), [setup, p]) // eslint-disable-line react-hooks/exhaustive-deps

  const uni = useMemo(() => computeUni(p), [p.sh, p.b, p.m, p.D, p.Q, p.n, p.S]) // eslint-disable-line react-hooks/exhaustive-deps
  const en = useMemo(() => computeEnergy(p), [p.sh, p.b, p.m, p.D, p.Q, p.y1, p.dz, p.sup]) // eslint-disable-line react-hooks/exhaustive-deps
  const jp = useMemo(() => computeJump(p), [p.sh, p.b, p.m, p.D, p.Q, p.yg]) // eslint-disable-line react-hooks/exhaustive-deps

  const live = useRef({ setup, p, uni, en, jp })
  live.current = { setup, p, uni, en, jp }
  const stageRef = useRef<HTMLCanvasElement>(null)
  const plotRef = useRef<HTMLCanvasElement>(null)
  const layout = useRef<Layout | null>(null)
  const drag = useRef(false)

  useEffect(() => {
    let raf = 0
    const t0 = performance.now()
    const frame = (now: number) => {
      const L = live.current
      const t = (now - t0) / 1e3
      const c = stageRef.current
      if (c) {
        const { w, h, ctx } = fitCanvas(c)
        if (L.setup === 'seragam') {
          layout.current = drawUniform(ctx, w, h, { s: L.uni.s, yn: L.uni.yn, yc: L.uni.yc, Fr: L.uni.Fr, S: L.p.S, t, ymaxPlot: 0, Q: L.p.Q })
        } else if (L.setup === 'energi') {
          layout.current = drawBump(ctx, w, h, { s: L.en.s, Q: L.p.Q, y1: L.en.y1, dz: L.p.dz, sub: L.en.sub, bump: L.en.bump, yDown: L.en.yDown, E1: L.en.bump.E1, t })
        } else if (L.jp.jump) {
          layout.current = drawJump(ctx, w, h, { s: L.jp.s, y1: L.jp.y1, yt: L.p.yt, jump: L.jp.jump, Q: L.p.Q, t })
        } else {
          ctx.clearRect(0, 0, w, h)
          layout.current = null
        }
      }
      const pc = plotRef.current
      if (pc) {
        const { w, h, ctx } = fitCanvas(pc)
        drawChart(ctx, w, h, {
          setup: L.setup,
          s: L.uni.s,
          Q: L.p.Q,
          n: L.p.n,
          S: L.p.S,
          yn: L.uni.yn,
          yc: L.setup === 'seragam' ? L.uni.yc : L.setup === 'energi' ? L.en.yc : L.jp.yc,
          y1: L.en.y1,
          y2: L.en.bump.y2,
          E1: L.en.bump.E1,
          E2: L.en.bump.E2,
          Emin: L.en.Emin,
          jump: L.jp.jump,
          ygate: L.jp.y1,
        })
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [])

  const set = (key: keyof Params) => (val: number) => setP((old) => clampParams({ ...old, [key]: val }))
  const setMany = (o: Partial<Params>) => setP((old) => clampParams({ ...old, ...o }))

  const local = (e: React.PointerEvent) => {
    const r = (e.target as HTMLCanvasElement).getBoundingClientRect()
    return [e.clientX - r.left, e.clientY - r.top] as const
  }
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const l = layout.current
    if (!l || !l.drag) return
    const [x, y] = local(e)
    if (!l.hit(x, y)) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = true
    setGrabbing(true)
  }
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const l = layout.current
    if (!l) return
    const [x, y] = local(e)
    if (!drag.current) {
      e.currentTarget.style.cursor = l.drag && l.hit(x, y) ? 'grab' : 'default'
      return
    }
    if (l.toDepth && l.drag) setMany({ [l.drag]: Math.round(Math.max(0.05, l.toDepth(y)) * 100) / 100 })
  }
  const onUp = () => {
    drag.current = false
    setGrabbing(false)
  }

  const tip =
    setup === 'seragam'
      ? t('Ubah debit, kekasaran n atau kemiringan: kedalaman normal berpindah di kurva Manning; yn < yc berarti aliran super-kritis.', 'Change the discharge, roughness n or slope: normal depth moves along the Manning curve; yn < yc means supercritical flow.')
      : setup === 'energi'
        ? t('Tarik muka air hulu (titik oranye) atau naikkan ambang: pada aliran sub-kritis air turun di atas ambang, hingga ambang menyumbat (tercekik).', 'Drag the upstream water level (orange point) or raise the sill: in subcritical flow the water drops over the sill, until the sill blocks the flow (choking).')
        : t('Tarik kedalaman hilir (titik oranye): sama dengan y₂ loncatan di kaki pintu; lebih dalam tenggelam, lebih dangkal tersapu.', 'Drag the tailwater depth (orange point): equal to y₂ gives a jump at the gate toe; deeper submerges it, shallower sweeps it away.')

  const jumpMissing = setup === 'loncat' && !jp.jump

  return (
    <div className="room">
      <div className="room-bar">
        <a href="#/" className="crumb">
          {t('← Lobby', '← Lobby')}
        </a>
        <span className="crumb-path">
          {t('Zone Fluida', 'Zone Fluids')} › <b>Room Open Channel</b>
        </span>
        <Segmented value={setup} options={SETUPS.map((x) => ({ id: x.id, label: x.label, title: x.hint }))} onChange={setSetup} />
        <button className="btn ghost sm" onClick={() => navigator.clipboard?.writeText(location.href)} title={t('Salin tautan eksperimen ini (parameter tersimpan di URL)', 'Copy a link to this experiment (parameters are stored in the URL)')}>
          {t('Salin tautan', 'Copy link')}
        </button>
      </div>

      <div className="room-grid">
        <section className="stage-col">
          <div className="card stage-card">
            <canvas
              ref={stageRef}
              className={`stage ${grabbing ? 'grabbing' : ''}`}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
            />
            <div className="stage-tip wide-only">{tip}</div>
          </div>
          <div className="card plot-card">
            <div className="plot-head">
              <b>{setup === 'seragam' ? t('Kurva debit–kedalaman', 'Discharge–depth curve') : setup === 'energi' ? t('Diagram energi spesifik', 'Specific energy diagram') : t('Diagram gaya spesifik (momentum)', 'Specific force (momentum) diagram')}</b>
              <span style={{ color: 'var(--mute)', fontSize: 13 }}>
                {setup === 'seragam' ? t('Manning vs kondisi kritis', 'Manning vs critical condition') : setup === 'energi' ? t('dua kedalaman alternatif tiap E > Emin', 'two alternate depths for every E > Emin') : t('y₁ dan y₂ berbagi M yang sama', 'y₁ and y₂ share the same M')}
              </span>
            </div>
            <canvas ref={plotRef} className="plot" />
          </div>
        </section>

        <aside className="side-col">
          <SectionPanel p={p} set={set} onShape={(sh) => setP((o) => clampParams(shapeDefaults(sh, o)))} />
          {setup === 'seragam' && <UniPanel p={p} set={set} setMany={setMany} />}
          {setup === 'energi' && <EnergyPanel p={p} set={set} setMany={setMany} yc={en.yc} />}
          {setup === 'loncat' && <JumpPanel p={p} set={set} yc={jp.yc} y1max={jp.yc * 0.985} />}
          <div className="card">
            <h3>{setup === 'seragam' ? t('Hasil aliran seragam', 'Uniform flow results') : setup === 'energi' ? t('Hasil energi & ambang', 'Energy & sill results') : t('Hasil loncatan hidrolis', 'Hydraulic jump results')}</h3>
            {setup === 'seragam' && <UniTable p={p} u={uni} />}
            {setup === 'energi' && <EnergyTable p={p} e={en} />}
            {setup === 'loncat' && (jumpMissing ? <p style={{ fontSize: 13 }}>{t('Debit terlalu besar untuk penampang ini (kapasitas penuh terlampaui).', 'Discharge is too large for this section (full capacity exceeded).')}</p> : <JumpTable p={p} j={jp} />)}
          </div>
        </aside>
      </div>

      <Notes setup={setup} />
    </div>
  )
}

// ---------- panel ----------

type SetFn = (key: keyof Params) => (v: number) => void

function SectionPanel({ p, set, onShape }: { p: Params; set: SetFn; onShape: (s: Params['sh']) => void }) {
  return (
    <div className="card">
      <h3>{t('Penampang saluran', 'Channel section')}</h3>
      <div style={{ marginBottom: 12 }}>
        <Segmented value={p.sh} options={SHAPES} onChange={onShape} />
      </div>
      {(p.sh === 'persegi' || p.sh === 'trapesium') && <Slider label={t('Lebar dasar', 'Bottom width')} symbol="b" unit="m" value={p.b} {...RANGES.b} onChange={set('b')} />}
      {(p.sh === 'trapesium' || p.sh === 'segitiga') && <Slider label={t('Kemiringan tebing (H : V)', 'Side slope (H : V)')} symbol="m" unit="" value={p.m} {...RANGES.m} onChange={set('m')} />}
      {p.sh === 'lingkaran' && <Slider label={t('Diameter', 'Diameter')} symbol="D" unit="m" value={p.D} {...RANGES.D} onChange={set('D')} />}
      <Slider label={t('Debit', 'Discharge')} symbol="Q" unit="m³/s" value={p.Q} {...RANGES.Q} onChange={set('Q')} />
    </div>
  )
}

function UniPanel({ p, set, setMany }: { p: Params; set: SetFn; setMany: (o: Partial<Params>) => void }) {
  const match = MATERIALS.find((m) => m.n === p.n)
  return (
    <div className="card">
      <h3>{t('Kekasaran & kemiringan', 'Roughness & slope')}</h3>
      <label className="check" style={{ marginBottom: 10, display: 'flex', justifyContent: 'space-between' }}>
        <span>{t('Bahan', 'Material')}</span>
        <select className="speed" value={match ? String(match.n) : ''} onChange={(e) => e.target.value && setMany({ n: Number(e.target.value) })}>
          {!match && <option value="">n = {fmt(p.n, 3)}</option>}
          {MATERIALS.map((m) => (
            <option key={m.label} value={m.n}>
              {m.label} (n = {t(String(m.n).replace('.', ','), String(m.n))})
            </option>
          ))}
        </select>
      </label>
      <Slider label={t('Koefisien Manning', 'Manning coefficient')} symbol="n" unit="s/m^⅓" value={p.n} {...RANGES.n} onChange={set('n')} />
      <Slider label={t('Kemiringan dasar', 'Bed slope')} symbol="S₀" unit="‰" value={p.S} {...RANGES.S} onChange={set('S')} hint={t('1 ‰ = 0,001 (1 m per km)', '1 ‰ = 0.001 (1 m per km)')} />
    </div>
  )
}

function EnergyPanel({ p, set, setMany, yc }: { p: Params; set: SetFn; setMany: (o: Partial<Params>) => void; yc: number }) {
  return (
    <div className="card">
      <h3>{t('Hulu & ambang', 'Upstream & sill')}</h3>
      <div style={{ marginBottom: 12 }}>
        <Segmented
          value={p.sup === 1 ? 'super' : 'sub'}
          options={[
            { id: 'sub', label: t('Sub-kritis', 'Subcritical'), title: t('cabang atas kurva E(y): dalam dan lambat', 'upper branch of the E(y) curve: deep and slow') },
            { id: 'super', label: t('Super-kritis', 'Supercritical'), title: t('cabang bawah: dangkal dan cepat', 'lower branch: shallow and fast') },
          ]}
          onChange={(v) => setMany(v === 'super' ? { sup: 1, y1: Math.min(p.y1, yc * 0.6) } : { sup: 0, y1: Math.max(p.y1, yc * 1.6) })}
        />
      </div>
      <Slider label={t('Kedalaman hulu', 'Upstream depth')} symbol="y₁" unit="m" value={p.y1} {...RANGES.y1} onChange={set('y1')} hint={t(`yc = ${fmt(yc, 3)} m: nilai dipaksa ke cabang yang dipilih`, `yc = ${fmt(yc, 3)} m: the value is forced onto the selected branch`)} />
      <Slider label={t('Tinggi ambang', 'Sill height')} symbol="Δz" unit="m" value={p.dz} {...RANGES.dz} onChange={set('dz')} />
      <div className="btn-row" style={{ marginTop: 0 }}>
        <button className="btn ghost sm" onClick={() => setMany({ dz: 0 })}>
          {t('Tanpa ambang', 'No sill')}
        </button>
      </div>
    </div>
  )
}

function JumpPanel({ p, set, yc, y1max }: { p: Params; set: SetFn; yc: number; y1max: number }) {
  return (
    <div className="card">
      <h3>{t('Loncatan', 'Jump')}</h3>
      <Slider label={t('Kedalaman super-kritis di kaki', 'Supercritical depth at toe')} symbol="y₁" unit="m" value={Math.min(p.yg, y1max)} {...RANGES.yg} onChange={set('yg')} hint={t(`harus < yc = ${fmt(yc, 3)} m (dibatasi otomatis)`, `must be < yc = ${fmt(yc, 3)} m (limited automatically)`)} />
      <Slider label={t('Kedalaman hilir (tailwater)', 'Tailwater depth')} symbol="yt" unit="m" value={p.yt} {...RANGES.yt} onChange={set('yt')} />
    </div>
  )
}

// ---------- tabel ----------

function UniTable({ p, u }: { p: Params; u: ReturnType<typeof computeUni> }) {
  const { s, S, yn, yc, Fr, Sc } = u
  if (yn === null) {
    return <p style={{ fontSize: 13 }}>{t('Debit melebihi kapasitas aliran bebas pipa bulat (Qmaks pada y ≈ 0,94 D): penampang penuh dan bertekanan.', 'Discharge exceeds the free-surface capacity of the circular pipe (Qmax at y ≈ 0.94 D): the section is full and pressurised.')}</p>
  }
  const A = area(s, yn)
  const V = p.Q / A
  const rows: Row[] = [
    [t('Kedalaman normal yn', 'Normal depth yn'), yn, null, 'm', 3],
    [t('Kedalaman kritis yc', 'Critical depth yc'), yc, null, 'm', 3],
    [t('Luas basah A', 'Flow area A'), A, null, 'm²', 3],
    [t('Keliling basah P', 'Wetted perimeter P'), wetted(s, yn), null, 'm', 3],
    [t('Jari-jari hidrolis R = A/P', 'Hydraulic radius R = A/P'), hydR(s, yn), null, 'm', 3],
    [t('Lebar permukaan T', 'Top width T'), topWidth(s, yn), null, 'm', 3],
    [t('Kecepatan V = Q/A', 'Velocity V = Q/A'), V, null, 'm/s', 3],
    [t('Tinggi kecepatan V²/2g', 'Velocity head V²/2g'), (V * V) / (2 * 9.81), null, 'm', 3],
    [t('Bilangan Froude Fr', 'Froude number Fr'), Fr, null, '', 3],
    [t('Kemiringan kritis Sc', 'Critical slope Sc'), Sc * 1000, null, '‰', 3],
    [t('Tegangan geser dasar τ = γ·R·S', 'Bed shear stress τ = γ·R·S'), 9810 * hydR(s, yn) * S, null, 'N/m²', 1],
    [t('Q dari Manning (cek)', 'Q from Manning (check)'), manningQ(s, yn, p.n, S), p.Q, 'm³/s', 3],
  ]
  return (
    <>
      <Readout rows={rows} first={t('Hitung', 'Computed')} second={t('Masukan', 'Input')} />
      <p style={{ fontSize: 13, margin: '8px 0 0' }}>
        {yn > yc ? (
          <>
            <b style={{ color: 'var(--green)' }}>{t('Kemiringan landai', 'Mild slope')}</b> (S₀ &lt; Sc): {t('aliran seragam sub-kritis, kendali dari hilir.', 'subcritical uniform flow, controlled from downstream.')}
          </>
        ) : yn < yc ? (
          <>
            <b style={{ color: 'var(--orange)' }}>{t('Kemiringan curam', 'Steep slope')}</b> (S₀ &gt; Sc): {t('aliran seragam super-kritis, kendali dari hulu.', 'supercritical uniform flow, controlled from upstream.')}
          </>
        ) : (
          <>{t('Kemiringan kritis: aliran tidak stabil (Fr = 1).', 'Critical slope: unstable flow (Fr = 1).')}</>
        )}
      </p>
      <small className="slider-hint" style={{ marginTop: 6 }}>
        {t('Q = (1/n)·A·R^⅔·√S₀ dibalik dengan bagi-dua; yc dari Fr = 1 (Q²T = gA³).', 'Q = (1/n)·A·R^⅔·√S₀ is inverted by bisection; yc from Fr = 1 (Q²T = gA³).')}
      </small>
    </>
  )
}

function EnergyTable({ p, e }: { p: Params; e: ReturnType<typeof computeEnergy> }) {
  const { s, bump, yc, Emin, sub } = e
  const V1 = p.Q / area(s, bump.y1)
  const alt = depthAtEnergy(s, p.Q, bump.E1, !sub)
  const rect = s.kind === 'persegi'
  const rows: Row[] = [
    [t('Kedalaman kritis yc', 'Critical depth yc'), yc, rect ? Math.cbrt((p.Q / s.b) ** 2 / 9.81) : null, 'm', 3],
    [t('Energi minimum Emin', 'Minimum energy Emin'), Emin, rect ? 1.5 * yc : null, 'm', 3],
    [t('Fr hulu', 'Fr upstream'), froude(s, bump.y1, p.Q), null, '', 3],
    [t('Kecepatan hulu V₁', 'Upstream velocity V₁'), V1, null, 'm/s', 3],
    [t('Energi hulu E₁', 'Upstream energy E₁'), bump.E1, null, 'm', 3],
    [t('Kedalaman alternatif', 'Alternate depth'), alt, null, 'm', 3],
    [bump.choked ? t('Energi di ambang (kritis)', 'Energy at sill (critical)') : t('Energi di ambang E₂ = E₁ − Δz', 'Energy at sill E₂ = E₁ − Δz'), bump.E2, null, 'm', 3],
    [t('Kedalaman di atas ambang y₂', 'Depth over sill y₂'), bump.y2, null, 'm', 3],
    [t('Muka air di atas ambang Δz + y₂', 'Water level over sill Δz + y₂'), p.dz + bump.y2, null, 'm', 3],
    [t('Perubahan muka air (ambang − hulu)', 'Water level change (sill − upstream)'), p.dz + bump.y2 - bump.y1, null, 'm', 3],
    [t('Dz maksimum tanpa tercekik', 'Max Δz without choking'), bump.E1 - Emin, null, 'm', 3],
  ]
  if (bump.choked && bump.y1new !== null) rows.splice(7, 0, [t('Kedalaman hulu setelah tercekik', 'Upstream depth after choking'), bump.y1new, null, 'm', 3])
  return (
    <>
      <Readout rows={rows} first={t('Hitung', 'Computed')} second={t('Rumus persegi', 'Rectangular formula')} />
      <p style={{ fontSize: 13, margin: '8px 0 0' }}>
        {bump.choked ? (
          <b style={{ color: 'var(--red, #b5452f)' }}>
            {t('Tercekik:', 'Choked:')} E₁ − Δz &lt; Emin, {t('debit tidak dapat lewat.', 'the discharge cannot pass.')} {sub ? t('Hulu menumpuk sampai E = Emin + Δz.', 'Upstream backs up until E = Emin + Δz.') : t('Aliran super-kritis harus menjalani loncatan hidrolis di hulu.', 'Supercritical flow must go through a hydraulic jump upstream.')}
          </b>
        ) : (
          <>
            {t('Cabang', 'Branch:')} {sub ? t('sub-kritis', 'subcritical') : t('super-kritis', 'supercritical')}: <code>E₂ = E₁ − Δz</code> {t('lalu y₂ dicari pada kurva E(y) yang sama.', 'then y₂ is found on the same E(y) curve.')}
          </>
        )}
      </p>
      <small className="slider-hint" style={{ marginTop: 6 }}>
        {t('E = y + Q²/(2gA²), tanpa kehilangan energi. Kolom kanan memakai rumus tertutup persegi (yc = (q²/g)^⅓, Emin = 1,5·yc).', 'E = y + Q²/(2gA²), no energy loss. The right column uses the closed-form rectangular formulas (yc = (q²/g)^⅓, Emin = 1.5·yc).')}
      </small>
    </>
  )
}

function JumpTable({ p, j }: { p: Params; j: ReturnType<typeof computeJump> }) {
  const J = j.jump!
  const rect = j.s.kind === 'persegi'
  const yb = belanger(j.y1, J.Fr1)
  const state = p.yt < J.y2 * 0.97 ? t('tersapu', 'swept out') : p.yt > J.y2 * 1.03 ? t('tenggelam', 'submerged') : t('di kaki', 'at the toe')
  const rows: Row[] = [
    [t('Kedalaman awal y₁', 'Initial depth y₁'), j.y1, null, 'm', 3],
    [t('Kecepatan awal V₁', 'Initial velocity V₁'), p.Q / area(j.s, j.y1), null, 'm/s', 3],
    [t('Froude awal Fr₁', 'Initial Froude Fr₁'), J.Fr1, null, '', 3],
    [t('Kedalaman konjugasi y₂ (momentum)', 'Conjugate depth y₂ (momentum)'), J.y2, rect ? yb : null, 'm', 3],
    [t('Rasio y₂/y₁', 'Ratio y₂/y₁'), J.y2 / j.y1, rect ? yb / j.y1 : null, '', 3],
    [t('Froude akhir Fr₂', 'Final Froude Fr₂'), J.Fr2, null, '', 3],
    [t('Energi E₁', 'Energy E₁'), J.E1, null, 'm', 3],
    [t('Energi E₂', 'Energy E₂'), J.E2, null, 'm', 3],
    [t('Kehilangan energi ΔE', 'Energy loss ΔE'), J.dE, rect ? (J.y2 - j.y1) ** 3 / (4 * j.y1 * J.y2) : null, 'm', 3],
    [t('Daya terdisipasi γ·Q·ΔE', 'Dissipated power γ·Q·ΔE'), (9.81 * p.Q * J.dE), null, 'kW', 1],
    [t('Efisiensi E₂/E₁', 'Efficiency E₂/E₁'), J.eff, null, '', 3],
    [t('Panjang loncatan Lj ≈ 6·y₂', 'Jump length Lj ≈ 6·y₂'), J.Lj, null, 'm', 2],
    [t('Hilir yt terhadap y₂', 'Tailwater yt relative to y₂'), p.yt / J.y2, null, '', 3],
  ]
  return (
    <>
      <Readout rows={rows} first="Momentum" second="Bélanger/ΔE" />
      <p style={{ fontSize: 13, margin: '8px 0 0' }}>
        {t('Loncatan', 'Jump:')} <b>{J.kind}</b> (Fr₁ = {fmt(J.Fr1, 2)}); {t('posisi:', 'position:')} <b>{state}</b>.{' '}
        {J.Fr1 > 4.5 && J.Fr1 < 9 ? t('Rentang terbaik untuk peredam energi (kolam olak).', 'Best range for energy dissipation (stilling basin).') : ''}
      </p>
      <small className="slider-hint" style={{ marginTop: 6 }}>
        {t('y₂ dicari dari M(y₂) = M(y₁) dengan M = Q²/gA + A·ȳ untuk semua bentuk; kolom kanan rumus tertutup persegi (Bélanger).', 'y₂ is found from M(y₂) = M(y₁) with M = Q²/gA + A·ȳ for all shapes; the right column is the closed-form rectangular formula (Bélanger).')}
      </small>
    </>
  )
}

// ---------- catatan ----------

function Notes({ setup }: { setup: Setup }) {
  if (setup === 'seragam') {
    return (
      <NotesCards
        concept={[
          <>
            <b>{t('Aliran seragam', 'Uniform flow')}</b> {t('(kedalaman konstan, gravitasi seimbang gesekan dasar) mengikuti Manning:', '(constant depth, gravity balanced by bed friction) follows Manning:')} <code>Q = (1/n)·A·R^⅔·√S₀</code>.{' '}
            {t('Dari Q diperoleh kedalaman normal yn.', 'From Q the normal depth yn is obtained.')}
          </>,
          <>
            <b>{t('Kedalaman kritis', 'Critical depth')}</b> yc {t('ditentukan geometri dan Q saja', 'is determined by geometry and Q alone')} (<code>Q²T/gA³ = 1</code>). Fr &lt; 1 {t('sub-kritis (gelombang merambat ke hulu), Fr', 'subcritical (waves travel upstream), Fr')} &gt; 1 {t('super-kritis.', 'supercritical.')}
          </>,
          <>
            <b>{t('Landai vs curam:', 'Mild vs steep:')}</b> {t('bila yn', 'if yn')} &gt; yc {t('kemiringan landai, bila yn', 'the slope is mild, if yn')} &lt; yc {t('curam. Pipa bulat punya Q maks. di y ≈ 0,94 D — lebih dari itu penuh.', 'steep. A circular pipe has its maximum Q at y ≈ 0.94 D — beyond that it flows full.')}
          </>,
        ]}
        tryThis={[
          t('Persegi 5 m, Q = 12, n = 0,015, S = 1‰: baca yn, yc, Fr; lalu naikkan S sampai Fr melewati 1.', 'Rectangular 5 m, Q = 12, n = 0.015, S = 1‰: read yn, yc, Fr; then increase S until Fr passes 1.'),
          t('Ganti bahan ke "Sungai berbatu": yn membesar untuk Q yang sama (n naik → kapasitas turun).', 'Change the material to "Rocky river": yn increases for the same Q (n up → capacity down).'),
          t('Pilih Lingkaran, naikkan Q sampai melebihi kapasitas penuh.', 'Choose Circular, increase Q until it exceeds the full capacity.'),
          t('Bandingkan segitiga dan trapesium dengan luas basah sama: R lebih besar → lebih efisien.', 'Compare triangular and trapezoidal sections with the same flow area: larger R → more efficient.'),
        ]}
      />
    )
  }
  if (setup === 'energi') {
    return (
      <NotesCards
        concept={[
          <>
            <b>{t('Energi spesifik', 'Specific energy')}</b> <code>E = y + V²/2g</code> {t('(relatif dasar). Untuk Q tetap tiap E', '(relative to the bed). For constant Q every E')} &gt; Emin {t('punya dua kedalaman: sub-kritis (dalam) dan super-kritis (dangkal); di minimum', 'has two depths: subcritical (deep) and supercritical (shallow); at the minimum')} <code>y = yc</code>, Emin = {t('1,5', '1.5')} yc {t('(persegi).', '(rectangular).')}
          </>,
          <>
            <b>{t('Ambang naik', 'Raised sill')}</b> (Δz): {t('tanpa kehilangan', 'without losses')} <code>E₂ = E₁ − Δz</code>. {t('Aliran sub-kritis: muka air turun; super-kritis: naik. Keduanya bergeser menuju kritis.', 'Subcritical flow: the water surface drops; supercritical: it rises. Both shift toward critical.')}
          </>,
          <>
            <b>{t('Pencekikan:', 'Choking:')}</b> {t('bila', 'if')} E₁ − Δz &lt; Emin, {t('tidak ada kedalaman yang memenuhi — hulu menumpuk (sub) sampai', 'no depth satisfies the equation — the upstream backs up (subcritical) until')} E₁ = Emin + Δz {t('dan', 'and')} y₂ = yc {t('di atas ambang.', 'over the sill.')}
          </>,
        ]}
        tryThis={[
          t('Naikkan Δz sedikit demi sedikit pada aliran sub-kritis: lihat muka air hulu tetap, lalu mulai naik begitu melewati "Dz maksimum".', 'Raise Δz little by little in subcritical flow: the upstream water level stays the same, then starts to rise once "Max Δz" is exceeded.'),
          t('Ganti ke super-kritis: air di atas ambang naik; tercekik memicu loncatan.', 'Switch to supercritical: the water over the sill rises; choking triggers a jump.'),
          t('Tarik titik oranye hulu mendekati yc: perubahan kecil E menggeser y sangat besar (kurva E(y) datar di dekat kritis).', 'Drag the upstream orange point close to yc: a small change in E shifts y a lot (the E(y) curve is flat near critical).'),
          t('Bandingkan kolom kiri dan rumus persegi: yc dan Emin cocok.', 'Compare the left column and the rectangular formula: yc and Emin agree.'),
        ]}
      />
    )
  }
  return (
    <NotesCards
      concept={[
        <>
          <b>{t('Loncatan hidrolis', 'A hydraulic jump')}</b> {t('mengubah aliran super-kritis menjadi sub-kritis; gaya spesifik (momentum) kekal:', 'turns supercritical flow into subcritical flow; specific force (momentum) is conserved:')} <code>M₁ = M₂</code>, {t('dengan', 'with')}{' '}
          <code>M = Q²/gA + A·ȳ</code>.
        </>,
        <>
          <b>{t('Persegi (Bélanger):', 'Rectangular (Bélanger):')}</b> <code>y₂/y₁ = ½(√(1+8Fr₁²) − 1)</code>; {t('kehilangan energi', 'energy loss')} <code>ΔE = (y₂−y₁)³/(4·y₁·y₂)</code>. {t('Energi tidak kekal; hilang menjadi turbulensi.', 'Energy is not conserved; it is lost to turbulence.')}
        </>,
        <>
          <b>{t('Kedalaman hilir menentukan posisi:', 'Tailwater depth sets the position:')}</b> yt = y₂ → {t('loncatan di kaki pintu;', 'jump at the gate toe;')} yt &gt; y₂ → {t('tenggelam;', 'submerged;')} yt &lt; y₂ → {t('tersapu ke hilir (bahaya gerusan).', 'swept downstream (scour hazard).')}
        </>,
      ]}
      tryThis={[
        t('Perkecil y₁: Fr₁ naik, y₂ dan ΔE membesar; Fr₁ 4,5–9 memberi loncatan stabil terbaik.', 'Reduce y₁: Fr₁ rises, y₂ and ΔE grow; Fr₁ of 4.5–9 gives the best steady jump.'),
        t('Tarik tailwater dari y₂ ke atas dan ke bawah: lihat status berubah (tenggelam/di kaki/tersapu).', 'Drag the tailwater above and below y₂: see the status change (submerged/at the toe/swept out).'),
        t('Ganti trapesium: y₂ lebih kecil daripada persegi untuk Fr₁ sama — momentum numerik vs Bélanger beda.', 'Switch to trapezoidal: y₂ is smaller than for a rectangular section at the same Fr₁ — numerical momentum differs from Bélanger.'),
        t('Dua kali debit pada y₁ tetap: Fr₁ naik, daya terdisipasi melonjak.', 'Double the discharge at constant y₁: Fr₁ rises and the dissipated power jumps.'),
      ]}
    />
  )
}

