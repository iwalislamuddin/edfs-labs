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
      ? 'Ubah debit, kekasaran n atau kemiringan: kedalaman normal berpindah di kurva Manning; yn < yc berarti aliran super-kritis.'
      : setup === 'energi'
        ? 'Tarik muka air hulu (titik oranye) atau naikkan ambang: pada aliran sub-kritis air turun di atas ambang, hingga ambang menyumbat (tercekik).'
        : 'Tarik kedalaman hilir (titik oranye): sama dengan y₂ loncatan di kaki pintu; lebih dalam tenggelam, lebih dangkal tersapu.'

  const jumpMissing = setup === 'loncat' && !jp.jump

  return (
    <div className="room">
      <div className="room-bar">
        <a href="#/" className="crumb">
          ← Lobby
        </a>
        <span className="crumb-path">
          Zone Fluida › <b>Room Open Channel</b>
        </span>
        <Segmented value={setup} options={SETUPS.map((x) => ({ id: x.id, label: x.label, title: x.hint }))} onChange={setSetup} />
        <button className="btn ghost sm" onClick={() => navigator.clipboard?.writeText(location.href)} title="Salin tautan eksperimen ini (parameter tersimpan di URL)">
          Salin tautan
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
              <b>{setup === 'seragam' ? 'Kurva debit–kedalaman' : setup === 'energi' ? 'Diagram energi spesifik' : 'Diagram gaya spesifik (momentum)'}</b>
              <span style={{ color: 'var(--mute)', fontSize: 13 }}>
                {setup === 'seragam' ? 'Manning vs kondisi kritis' : setup === 'energi' ? 'dua kedalaman alternatif tiap E > Emin' : 'y₁ dan y₂ berbagi M yang sama'}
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
            <h3>{setup === 'seragam' ? 'Hasil aliran seragam' : setup === 'energi' ? 'Hasil energi & ambang' : 'Hasil loncatan hidrolis'}</h3>
            {setup === 'seragam' && <UniTable p={p} u={uni} />}
            {setup === 'energi' && <EnergyTable p={p} e={en} />}
            {setup === 'loncat' && (jumpMissing ? <p style={{ fontSize: 13 }}>Debit terlalu besar untuk penampang ini (kapasitas penuh terlampaui).</p> : <JumpTable p={p} j={jp} />)}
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
      <h3>Penampang saluran</h3>
      <div style={{ marginBottom: 12 }}>
        <Segmented value={p.sh} options={SHAPES} onChange={onShape} />
      </div>
      {(p.sh === 'persegi' || p.sh === 'trapesium') && <Slider label="Lebar dasar" symbol="b" unit="m" value={p.b} {...RANGES.b} onChange={set('b')} />}
      {(p.sh === 'trapesium' || p.sh === 'segitiga') && <Slider label="Kemiringan tebing (H : V)" symbol="m" unit="" value={p.m} {...RANGES.m} onChange={set('m')} />}
      {p.sh === 'lingkaran' && <Slider label="Diameter" symbol="D" unit="m" value={p.D} {...RANGES.D} onChange={set('D')} />}
      <Slider label="Debit" symbol="Q" unit="m³/s" value={p.Q} {...RANGES.Q} onChange={set('Q')} />
    </div>
  )
}

function UniPanel({ p, set, setMany }: { p: Params; set: SetFn; setMany: (o: Partial<Params>) => void }) {
  const match = MATERIALS.find((m) => m.n === p.n)
  return (
    <div className="card">
      <h3>Kekasaran & kemiringan</h3>
      <label className="check" style={{ marginBottom: 10, display: 'flex', justifyContent: 'space-between' }}>
        <span>Bahan</span>
        <select className="speed" value={match ? String(match.n) : ''} onChange={(e) => e.target.value && setMany({ n: Number(e.target.value) })}>
          {!match && <option value="">n = {fmt(p.n, 3)}</option>}
          {MATERIALS.map((m) => (
            <option key={m.label} value={m.n}>
              {m.label} (n = {String(m.n).replace('.', ',')})
            </option>
          ))}
        </select>
      </label>
      <Slider label="Koefisien Manning" symbol="n" unit="s/m^⅓" value={p.n} {...RANGES.n} onChange={set('n')} />
      <Slider label="Kemiringan dasar" symbol="S₀" unit="‰" value={p.S} {...RANGES.S} onChange={set('S')} hint="1 ‰ = 0,001 (1 m per km)" />
    </div>
  )
}

function EnergyPanel({ p, set, setMany, yc }: { p: Params; set: SetFn; setMany: (o: Partial<Params>) => void; yc: number }) {
  return (
    <div className="card">
      <h3>Hulu & ambang</h3>
      <div style={{ marginBottom: 12 }}>
        <Segmented
          value={p.sup === 1 ? 'super' : 'sub'}
          options={[
            { id: 'sub', label: 'Sub-kritis', title: 'cabang atas kurva E(y): dalam dan lambat' },
            { id: 'super', label: 'Super-kritis', title: 'cabang bawah: dangkal dan cepat' },
          ]}
          onChange={(v) => setMany(v === 'super' ? { sup: 1, y1: Math.min(p.y1, yc * 0.6) } : { sup: 0, y1: Math.max(p.y1, yc * 1.6) })}
        />
      </div>
      <Slider label="Kedalaman hulu" symbol="y₁" unit="m" value={p.y1} {...RANGES.y1} onChange={set('y1')} hint={`yc = ${fmt(yc, 3)} m: nilai dipaksa ke cabang yang dipilih`} />
      <Slider label="Tinggi ambang" symbol="Δz" unit="m" value={p.dz} {...RANGES.dz} onChange={set('dz')} />
      <div className="btn-row" style={{ marginTop: 0 }}>
        <button className="btn ghost sm" onClick={() => setMany({ dz: 0 })}>
          Tanpa ambang
        </button>
      </div>
    </div>
  )
}

function JumpPanel({ p, set, yc, y1max }: { p: Params; set: SetFn; yc: number; y1max: number }) {
  return (
    <div className="card">
      <h3>Loncatan</h3>
      <Slider label="Kedalaman super-kritis di kaki" symbol="y₁" unit="m" value={Math.min(p.yg, y1max)} {...RANGES.yg} onChange={set('yg')} hint={`harus < yc = ${fmt(yc, 3)} m (dibatasi otomatis)`} />
      <Slider label="Kedalaman hilir (tailwater)" symbol="yt" unit="m" value={p.yt} {...RANGES.yt} onChange={set('yt')} />
    </div>
  )
}

// ---------- tabel ----------

function UniTable({ p, u }: { p: Params; u: ReturnType<typeof computeUni> }) {
  const { s, S, yn, yc, Fr, Sc } = u
  if (yn === null) {
    return <p style={{ fontSize: 13 }}>Debit melebihi kapasitas aliran bebas pipa bulat (Qmaks pada y ≈ 0,94 D): penampang penuh dan bertekanan.</p>
  }
  const A = area(s, yn)
  const V = p.Q / A
  const rows: Row[] = [
    ['Kedalaman normal yn', yn, null, 'm', 3],
    ['Kedalaman kritis yc', yc, null, 'm', 3],
    ['Luas basah A', A, null, 'm²', 3],
    ['Keliling basah P', wetted(s, yn), null, 'm', 3],
    ['Jari-jari hidrolis R = A/P', hydR(s, yn), null, 'm', 3],
    ['Lebar permukaan T', topWidth(s, yn), null, 'm', 3],
    ['Kecepatan V = Q/A', V, null, 'm/s', 3],
    ['Tinggi kecepatan V²/2g', (V * V) / (2 * 9.81), null, 'm', 3],
    ['Bilangan Froude Fr', Fr, null, '', 3],
    ['Kemiringan kritis Sc', Sc * 1000, null, '‰', 3],
    ['Tegangan geser dasar τ = γ·R·S', 9810 * hydR(s, yn) * S, null, 'N/m²', 1],
    ['Q dari Manning (cek)', manningQ(s, yn, p.n, S), p.Q, 'm³/s', 3],
  ]
  return (
    <>
      <Readout rows={rows} first="Hitung" second="Masukan" />
      <p style={{ fontSize: 13, margin: '8px 0 0' }}>
        {yn > yc ? (
          <>
            <b style={{ color: 'var(--green)' }}>Kemiringan landai</b> (S₀ &lt; Sc): aliran seragam sub-kritis, kendali dari hilir.
          </>
        ) : yn < yc ? (
          <>
            <b style={{ color: 'var(--orange)' }}>Kemiringan curam</b> (S₀ &gt; Sc): aliran seragam super-kritis, kendali dari hulu.
          </>
        ) : (
          <>Kemiringan kritis: aliran tidak stabil (Fr = 1).</>
        )}
      </p>
      <small className="slider-hint" style={{ marginTop: 6 }}>
        Q = (1/n)·A·R^⅔·√S₀ dibalik dengan bagi-dua; yc dari Fr = 1 (Q²T = gA³).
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
    ['Kedalaman kritis yc', yc, rect ? Math.cbrt((p.Q / s.b) ** 2 / 9.81) : null, 'm', 3],
    ['Energi minimum Emin', Emin, rect ? 1.5 * yc : null, 'm', 3],
    ['Fr hulu', froude(s, bump.y1, p.Q), null, '', 3],
    ['Kecepatan hulu V₁', V1, null, 'm/s', 3],
    ['Energi hulu E₁', bump.E1, null, 'm', 3],
    ['Kedalaman alternatif', alt, null, 'm', 3],
    [bump.choked ? 'Energi di ambang (kritis)' : 'Energi di ambang E₂ = E₁ − Δz', bump.E2, null, 'm', 3],
    ['Kedalaman di atas ambang y₂', bump.y2, null, 'm', 3],
    ['Muka air di atas ambang Δz + y₂', p.dz + bump.y2, null, 'm', 3],
    ['Perubahan muka air (ambang − hulu)', p.dz + bump.y2 - bump.y1, null, 'm', 3],
    ['Dz maksimum tanpa tercekik', bump.E1 - Emin, null, 'm', 3],
  ]
  if (bump.choked && bump.y1new !== null) rows.splice(7, 0, ['Kedalaman hulu setelah tercekik', bump.y1new, null, 'm', 3])
  return (
    <>
      <Readout rows={rows} first="Hitung" second="Rumus persegi" />
      <p style={{ fontSize: 13, margin: '8px 0 0' }}>
        {bump.choked ? (
          <b style={{ color: 'var(--red, #b5452f)' }}>
            Tercekik: E₁ − Δz &lt; Emin, debit tidak dapat lewat. {sub ? 'Hulu menumpuk sampai E = Emin + Δz.' : 'Aliran super-kritis harus menjalani loncatan hidrolis di hulu.'}
          </b>
        ) : (
          <>
            Cabang {sub ? 'sub-kritis' : 'super-kritis'}: <code>E₂ = E₁ − Δz</code> lalu y₂ dicari pada kurva E(y) yang sama.
          </>
        )}
      </p>
      <small className="slider-hint" style={{ marginTop: 6 }}>
        E = y + Q²/(2gA²), tanpa kehilangan energi. Kolom kanan memakai rumus tertutup persegi (yc = (q²/g)^⅓, Emin = 1,5·yc).
      </small>
    </>
  )
}

function JumpTable({ p, j }: { p: Params; j: ReturnType<typeof computeJump> }) {
  const J = j.jump!
  const rect = j.s.kind === 'persegi'
  const yb = belanger(j.y1, J.Fr1)
  const state = p.yt < J.y2 * 0.97 ? 'tersapu' : p.yt > J.y2 * 1.03 ? 'tenggelam' : 'di kaki'
  const rows: Row[] = [
    ['Kedalaman awal y₁', j.y1, null, 'm', 3],
    ['Kecepatan awal V₁', p.Q / area(j.s, j.y1), null, 'm/s', 3],
    ['Froude awal Fr₁', J.Fr1, null, '', 3],
    ['Kedalaman konjugasi y₂ (momentum)', J.y2, rect ? yb : null, 'm', 3],
    ['Rasio y₂/y₁', J.y2 / j.y1, rect ? yb / j.y1 : null, '', 3],
    ['Froude akhir Fr₂', J.Fr2, null, '', 3],
    ['Energi E₁', J.E1, null, 'm', 3],
    ['Energi E₂', J.E2, null, 'm', 3],
    ['Kehilangan energi ΔE', J.dE, rect ? (J.y2 - j.y1) ** 3 / (4 * j.y1 * J.y2) : null, 'm', 3],
    ['Daya terdisipasi γ·Q·ΔE', (9.81 * p.Q * J.dE), null, 'kW', 1],
    ['Efisiensi E₂/E₁', J.eff, null, '', 3],
    ['Panjang loncatan Lj ≈ 6·y₂', J.Lj, null, 'm', 2],
    ['Hilir yt terhadap y₂', p.yt / J.y2, null, '', 3],
  ]
  return (
    <>
      <Readout rows={rows} first="Momentum" second="Bélanger/ΔE" />
      <p style={{ fontSize: 13, margin: '8px 0 0' }}>
        Loncatan <b>{J.kind}</b> (Fr₁ = {fmt(J.Fr1, 2)}); posisi: <b>{state}</b>.{' '}
        {J.Fr1 > 4.5 && J.Fr1 < 9 ? 'Rentang terbaik untuk peredam energi (kolam olak).' : ''}
      </p>
      <small className="slider-hint" style={{ marginTop: 6 }}>
        y₂ dicari dari M(y₂) = M(y₁) dengan M = Q²/gA + A·ȳ untuk semua bentuk; kolom kanan rumus tertutup persegi (Bélanger).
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
            <b>Aliran seragam</b> (kedalaman konstan, gravitasi seimbang gesekan dasar) mengikuti Manning: <code>Q = (1/n)·A·R^⅔·√S₀</code>. Dari Q diperoleh
            kedalaman normal yn.
          </>,
          <>
            <b>Kedalaman kritis</b> yc ditentukan geometri dan Q saja (<code>Q²T/gA³ = 1</code>). Fr &lt; 1 sub-kritis (gelombang merambat ke hulu), Fr &gt; 1 super-kritis.
          </>,
          <>
            <b>Landai vs curam:</b> bila yn &gt; yc kemiringan landai, bila yn &lt; yc curam. Pipa bulat punya Q maks. di y ≈ 0,94 D — lebih dari itu penuh.
          </>,
        ]}
        tryThis={[
          'Persegi 5 m, Q = 12, n = 0,015, S = 1‰: baca yn, yc, Fr; lalu naikkan S sampai Fr melewati 1.',
          'Ganti bahan ke "Sungai berbatu": yn membesar untuk Q yang sama (n naik → kapasitas turun).',
          'Pilih Lingkaran, naikkan Q sampai melebihi kapasitas penuh.',
          'Bandingkan segitiga dan trapesium dengan luas basah sama: R lebih besar → lebih efisien.',
        ]}
      />
    )
  }
  if (setup === 'energi') {
    return (
      <NotesCards
        concept={[
          <>
            <b>Energi spesifik</b> <code>E = y + V²/2g</code> (relatif dasar). Untuk Q tetap tiap E &gt; Emin punya dua kedalaman: sub-kritis (dalam) dan super-kritis
            (dangkal); di minimum <code>y = yc</code>, Emin = 1,5 yc (persegi).
          </>,
          <>
            <b>Ambang naik</b> (Δz): tanpa kehilangan <code>E₂ = E₁ − Δz</code>. Aliran sub-kritis: muka air turun; super-kritis: naik. Keduanya bergeser menuju kritis.
          </>,
          <>
            <b>Pencekikan:</b> bila E₁ − Δz &lt; Emin, tidak ada kedalaman yang memenuhi — hulu menumpuk (sub) sampai E₁ = Emin + Δz dan y₂ = yc di atas ambang.
          </>,
        ]}
        tryThis={[
          'Naikkan Δz sedikit demi sedikit pada aliran sub-kritis: lihat muka air hulu tetap, lalu mulai naik begitu melewati "Dz maksimum".',
          'Ganti ke super-kritis: air di atas ambang naik; tercekik memicu loncatan.',
          'Tarik titik oranye hulu mendekati yc: perubahan kecil E menggeser y sangat besar (kurva E(y) datar di dekat kritis).',
          'Bandingkan kolom kiri dan rumus persegi: yc dan Emin cocok.',
        ]}
      />
    )
  }
  return (
    <NotesCards
      concept={[
        <>
          <b>Loncatan hidrolis</b> mengubah aliran super-kritis menjadi sub-kritis; gaya spesifik (momentum) kekal: <code>M₁ = M₂</code>, dengan{' '}
          <code>M = Q²/gA + A·ȳ</code>.
        </>,
        <>
          <b>Persegi (Bélanger):</b> <code>y₂/y₁ = ½(√(1+8Fr₁²) − 1)</code>; kehilangan energi <code>ΔE = (y₂−y₁)³/(4·y₁·y₂)</code>. Energi tidak kekal; hilang menjadi turbulensi.
        </>,
        <>
          <b>Kedalaman hilir menentukan posisi:</b> yt = y₂ → loncatan di kaki pintu; yt &gt; y₂ → tenggelam; yt &lt; y₂ → tersapu ke hilir (bahaya gerusan).
        </>,
      ]}
      tryThis={[
        'Perkecil y₁: Fr₁ naik, y₂ dan ΔE membesar; Fr₁ 4,5–9 memberi loncatan stabil terbaik.',
        'Tarik tailwater dari y₂ ke atas dan ke bawah: lihat status berubah (tenggelam/di kaki/tersapu).',
        'Ganti trapesium: y₂ lebih kecil daripada persegi untuk Fr₁ sama — momentum numerik vs Bélanger beda.',
        'Dua kali debit pada y₁ tetap: Fr₁ naik, daya terdisipasi melonjak.',
      ]}
    />
  )
}

