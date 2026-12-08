import { useEffect, useMemo, useRef, useState } from 'react'
import { fmt } from '../../lab/chart'
import { fitCanvas } from '../../lab/draw'
import { Segmented, Slider } from '../../ui/controls'
import { NotesCards, Readout, type Row } from '../../ui/readout'
import { drawChart } from './charts'
import {
  clampParams,
  FLUIDS,
  parallelPipes,
  parseQuery,
  RANGES,
  resSys,
  SETUPS,
  toQuery,
  venturiOf,
  type Params,
  type Setup,
} from './model'
import {
  area,
  CAV_LIMIT,
  profile,
  solveParallel,
  solveReservoir,
  venturi,
  venturiQ,
  type Prof,
  type ResSol,
} from './pipe'
import { drawParallel, drawReservoir, drawVenturi, type Layout } from './stage'
import { t } from '../../i18n'

function computeRes(p: Params) {
  const sys = resSys(p)
  const sol = solveReservoir(sys)
  const sj = solveReservoir(sys, 'swamee')
  const prof = profile(sys, sol, p.zi, p.zh, p.xh)
  return { sys, sol, sj, prof }
}

export default function PipeFlowRoom({ query, onQuery }: { query: string; onQuery: (q: string) => void }) {
  const init = useMemo(() => parseQuery(query), []) // eslint-disable-line react-hooks/exhaustive-deps
  const [setup, setSetup] = useState<Setup>(init.setup)
  const [p, setP] = useState<Params>(init.params)
  const [grabbing, setGrabbing] = useState(false)

  useEffect(() => onQuery(toQuery(setup, p)), [setup, p]) // eslint-disable-line react-hooks/exhaustive-deps

  const res = useMemo(() => computeRes(p), [p.H, p.zi, p.zh, p.xh, p.L, p.D, p.e, p.kin, p.kv, p.nu]) // eslint-disable-line react-hooks/exhaustive-deps
  const ven = useMemo(() => venturi(venturiOf(p)), [p.vQ, p.vD1, p.vD2, p.vCd, p.vh]) // eslint-disable-line react-hooks/exhaustive-deps
  const par = useMemo(() => {
    const { p1, p2, Qt, nu } = parallelPipes(p)
    return { p1, p2, nu, sol: solveParallel(p1, p2, nu, Qt), sj: solveParallel(p1, p2, nu, Qt, 'swamee') }
  }, [p.qT, p.d1, p.l1, p.d2, p.l2, p.e, p.k2, p.nu]) // eslint-disable-line react-hooks/exhaustive-deps

  const live = useRef({ setup, p, res, ven, par })
  live.current = { setup, p, res, ven, par }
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
        if (L.setup === 'reservoir') layout.current = drawReservoir(ctx, w, h, { p: L.p, sol: L.res.sol, prof: L.res.prof, t })
        else if (L.setup === 'venturi') layout.current = drawVenturi(ctx, w, h, { p: L.p, s: L.ven, t })
        else layout.current = drawParallel(ctx, w, h, { p: L.p, s: L.par.sol, t })
      }
      const pc = plotRef.current
      if (pc) {
        const { w, h, ctx } = fitCanvas(pc)
        drawChart(ctx, w, h, {
          setup: L.setup,
          p: L.p,
          res: { sys: L.res.sys, Q: L.res.sol.Q },
          par: { p1: L.par.p1, p2: L.par.p2, nu: L.par.nu, Q1: L.par.sol.Q1, Q2: L.par.sol.Q2, h: L.par.sol.h },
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
    if (!l || setup !== 'reservoir') return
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
      e.currentTarget.style.cursor = l.hit(x, y) ? 'grab' : 'default'
      return
    }
    if (l.toZ) setMany({ zh: Math.round(Math.max(0, l.toZ(y)) * 10) / 10 })
  }
  const onUp = () => {
    drag.current = false
    setGrabbing(false)
  }

  const tip =
    setup === 'reservoir'
      ? t('Tarik titik oranye (puncak pipa) naik-turun: tekanan di puncak = HGL − z, turun di bawah −10 m berarti kavitasi / kolom air putus.', 'Drag the orange point (pipe crest) up and down: pressure at the crest = HGL − z; dropping below −10 m means cavitation / water column separation.')
      : setup === 'venturi'
        ? t('Ubah debit dan diameter leher: beda tekan naik ∝ Q², manometer membaca Δh; leher yang terlalu sempit memicu kavitasi.', 'Change the discharge and throat diameter: pressure difference rises ∝ Q², the manometer reads Δh; a throat that is too narrow triggers cavitation.')
        : t('Pipa lebih besar dan lebih pendek menyalurkan debit lebih banyak; katup di pipa 2 menggeser pembagian debit.', 'A larger, shorter pipe carries more flow; the valve in pipe 2 shifts the flow split.')

  return (
    <div className="room">
      <div className="room-bar">
        <a href="#/" className="crumb">
          {t('← Lobby', '← Lobby')}
        </a>
        <span className="crumb-path">
          {t('Zone Fluida', 'Zone Fluids')} › <b>Room Pipe Flow</b>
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
              <b>{setup === 'reservoir' ? t('Kurva sistem: tinggi energi vs debit', 'System curve: energy head vs discharge') : setup === 'venturi' ? t('Manometer vs debit', 'Manometer vs discharge') : t('Kehilangan tinggi vs debit tiap pipa', 'Head loss vs discharge for each pipe')}</b>
              <span style={{ color: 'var(--mute)', fontSize: 13 }}>
                {setup === 'reservoir' ? t('perpotongan dengan H tersedia = debit kerja', 'intersection with available H = operating discharge') : setup === 'venturi' ? 'Δh ∝ Q²' : t('debit dijumlahkan pada hf yang sama', 'flows are summed at the same hf')}
              </span>
            </div>
            <canvas ref={plotRef} className="plot" />
          </div>
        </section>

        <aside className="side-col">
          {setup === 'reservoir' && <ResPanel p={p} set={set} setMany={setMany} />}
          {setup === 'venturi' && <VenPanel p={p} set={set} />}
          {setup === 'paralel' && <ParPanel p={p} set={set} setMany={setMany} />}
          <div className="card">
            <h3>{setup === 'reservoir' ? t('Hasil (Colebrook vs Swamee–Jain)', 'Results (Colebrook vs Swamee–Jain)') : setup === 'venturi' ? t('Hasil venturimeter', 'Venturi meter results') : t('Hasil pipa paralel (Colebrook vs Swamee–Jain)', 'Parallel pipe results (Colebrook vs Swamee–Jain)')}</h3>
            {setup === 'reservoir' && <ResTable p={p} sol={res.sol} sj={res.sj} prof={res.prof} />}
            {setup === 'venturi' && <VenTable p={p} />}
            {setup === 'paralel' && <ParTable sol={par.sol} sj={par.sj} p1D={par.p1.D} p2D={par.p2.D} />}
          </div>
        </aside>
      </div>

      <Notes setup={setup} />
    </div>
  )
}

// ---------- panel ----------

type SetFn = (key: keyof Params) => (v: number) => void

function FluidSelect({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const match = FLUIDS.find((f) => f.nu === value)
  return (
    <label className="check" style={{ marginBottom: 10, display: 'flex', justifyContent: 'space-between' }}>
      <span>{t('Fluida', 'Fluid')}</span>
      <select className="speed" value={match ? String(match.nu) : ''} onChange={(e) => e.target.value && onChange(Number(e.target.value))}>
        {!match && <option value="">ν = {fmt(value, 1)}</option>}
        {FLUIDS.map((f) => (
          <option key={f.label} value={f.nu}>
            {f.label} (ν = {f.nu})
          </option>
        ))}
      </select>
    </label>
  )
}

function ResPanel({ p, set, setMany }: { p: Params; set: SetFn; setMany: (o: Partial<Params>) => void }) {
  return (
    <>
      <div className="card">
        <h3>{t('Reservoir & profil pipa', 'Reservoir & pipe profile')}</h3>
        <Slider label={t('Selisih muka air – ujung keluar', 'Water level – outlet difference')} symbol="H" unit="m" value={p.H} {...RANGES.H} onChange={set('H')} />
        <Slider label={t('Elevasi pipa masuk', 'Pipe inlet elevation')} symbol="zi" unit="m" value={p.zi} {...RANGES.zi} onChange={set('zi')} />
        <Slider label={t('Elevasi puncak pipa', 'Pipe crest elevation')} symbol="zh" unit="m" value={p.zh} {...RANGES.zh} onChange={set('zh')} hint={t('Di atas muka reservoir = sifon; puncak tertinggi dibatasi H + 9 m', 'Above the reservoir level = siphon; the highest crest is limited to H + 9 m')} />
        <Slider label={t('Posisi puncak (× L)', 'Crest position (× L)')} symbol="xh" unit="" value={p.xh} {...RANGES.xh} onChange={set('xh')} />
        <div className="btn-row" style={{ marginTop: 0 }}>
          <button className="btn ghost sm" onClick={() => setMany({ zh: Math.round((p.H + 4) * 10) / 10 })}>
            {t('Sifon (puncak di atas muka air)', 'Siphon (crest above water level)')}
          </button>
          <button className="btn ghost sm" onClick={() => setMany({ zh: 0, zi: Math.min(p.zi, 0) })}>
            {t('Pipa turun', 'Downward pipe')}
          </button>
        </div>
      </div>
      <div className="card">
        <h3>{t('Pipa & fluida', 'Pipe & fluid')}</h3>
        <Slider label={t('Panjang', 'Length')} symbol="L" unit="m" value={p.L} {...RANGES.L} onChange={set('L')} />
        <Slider label={t('Diameter', 'Diameter')} symbol="D" unit="mm" value={p.D} {...RANGES.D} onChange={set('D')} />
        <Slider label={t('Kekasaran', 'Roughness')} symbol="ε" unit="mm" value={p.e} {...RANGES.e} onChange={set('e')} hint={t('PVC ≈ 0,0015 · baja ≈ 0,045 · besi cor ≈ 0,26 · beton ≈ 1', 'PVC ≈ 0.0015 · steel ≈ 0.045 · cast iron ≈ 0.26 · concrete ≈ 1')} />
        <Slider label={t('Koefisien masuk', 'Entrance coefficient')} symbol="Kin" unit="" value={p.kin} {...RANGES.kin} onChange={set('kin')} hint={t('Tajam 0,5 · membulat ≈ 0,05', 'Sharp 0.5 · rounded ≈ 0.05')} />
        <Slider label={t('Koefisien katup (di 0,6 L)', 'Valve coefficient (at 0.6 L)')} symbol="Kv" unit="" value={p.kv} {...RANGES.kv} onChange={set('kv')} />
        <FluidSelect value={p.nu} onChange={set('nu')} />
        <Slider label={t('Viskositas kinematik', 'Kinematic viscosity')} symbol="ν" unit="×10⁻⁶ m²/s" value={p.nu} {...RANGES.nu} onChange={set('nu')} />
      </div>
    </>
  )
}

function VenPanel({ p, set }: { p: Params; set: SetFn }) {
  return (
    <div className="card">
      <h3>{t('Venturimeter', 'Venturi meter')}</h3>
      <Slider label={t('Debit', 'Discharge')} symbol="Q" unit="L/s" value={p.vQ} {...RANGES.vQ} onChange={set('vQ')} />
      <Slider label={t('Diameter pipa', 'Pipe diameter')} symbol="D₁" unit="mm" value={p.vD1} {...RANGES.vD1} onChange={set('vD1')} />
      <Slider label={t('Diameter leher', 'Throat diameter')} symbol="D₂" unit="mm" value={p.vD2} {...RANGES.vD2} onChange={set('vD2')} hint={t('Dibatasi ≤ 0,9 D₁', 'Limited to ≤ 0.9 D₁')} />
      <Slider label={t('Koefisien debit', 'Discharge coefficient')} symbol="Cd" unit="" value={p.vCd} {...RANGES.vCd} onChange={set('vCd')} hint={t('Cd = 1: fluida ideal tanpa kehilangan', 'Cd = 1: ideal fluid without losses')} />
      <Slider label={t('Tinggi piezometrik di hulu', 'Piezometric head upstream')} symbol="h₁" unit="m" value={p.vh} {...RANGES.vh} onChange={set('vh')} hint={t('Tinggi tekan gauge di penampang 1', 'Gauge pressure head at section 1')} />
    </div>
  )
}

function ParPanel({ p, set, setMany }: { p: Params; set: SetFn; setMany: (o: Partial<Params>) => void }) {
  return (
    <>
      <div className="card">
        <h3>{t('Debit & fluida', 'Discharge & fluid')}</h3>
        <Slider label={t('Debit total', 'Total discharge')} symbol="Qt" unit="L/s" value={p.qT} {...RANGES.qT} onChange={set('qT')} />
        <Slider label={t('Kekasaran (kedua pipa)', 'Roughness (both pipes)')} symbol="ε" unit="mm" value={p.e} {...RANGES.e} onChange={set('e')} />
        <FluidSelect value={p.nu} onChange={set('nu')} />
      </div>
      <div className="card">
        <h3>{t('Pipa 1', 'Pipe 1')}</h3>
        <Slider label={t('Diameter', 'Diameter')} symbol="D₁" unit="mm" value={p.d1} {...RANGES.d1} onChange={set('d1')} />
        <Slider label={t('Panjang', 'Length')} symbol="L₁" unit="m" value={p.l1} {...RANGES.l1} onChange={set('l1')} />
      </div>
      <div className="card">
        <h3>{t('Pipa 2', 'Pipe 2')}</h3>
        <Slider label={t('Diameter', 'Diameter')} symbol="D₂" unit="mm" value={p.d2} {...RANGES.d2} onChange={set('d2')} />
        <Slider label={t('Panjang', 'Length')} symbol="L₂" unit="m" value={p.l2} {...RANGES.l2} onChange={set('l2')} />
        <Slider label={t('Koefisien katup', 'Valve coefficient')} symbol="K₂" unit="" value={p.k2} {...RANGES.k2} onChange={set('k2')} />
        <div className="btn-row" style={{ marginTop: 0 }}>
          <button className="btn ghost sm" onClick={() => setMany({ d2: p.d1, l2: p.l1, k2: 0 })}>
            {t('Pipa 2 = pipa 1', 'Pipe 2 = pipe 1')}
          </button>
        </div>
      </div>
    </>
  )
}

// ---------- tabel ----------

const kPa = 9.81

function ResTable({ p, sol, sj, prof }: { p: Params; sol: ResSol; sj: ResSol; prof: Prof }) {
  const cav = prof.pmin < CAV_LIMIT
  const xh = p.xh * p.L
  const pTop = p.H - p.kin * sol.hv - sol.Sf * xh - (xh > 0.6 * p.L ? p.kv * sol.hv : 0) - sol.hv - p.zh
  const rows: Row[] = [
    [t('Debit Q', 'Discharge Q'), sol.Q * 1000, sj.Q * 1000, 'L/s', 2],
    [t('Kecepatan V', 'Velocity V'), sol.V, sj.V, 'm/s', 3],
    [t('Bilangan Reynolds Re', 'Reynolds number Re'), sol.Re, sj.Re, '', 0],
    [t('Faktor gesek f', 'Friction factor f'), sol.f, sj.f, '', 4],
    [t('Tinggi kecepatan V²/2g', 'Velocity head V²/2g'), sol.hv, sj.hv, 'm', 3],
    [t('Kehilangan gesekan hf = f·L/D·V²/2g', 'Friction loss hf = f·L/D·V²/2g'), sol.hf, sj.hf, 'm', 3],
    [t('Kehilangan minor (masuk + katup)', 'Minor losses (entrance + valve)'), sol.hin + sol.hvalve, sj.hin + sj.hvalve, 'm', 3],
    [t('Kemiringan garis energi Sf', 'Energy grade slope Sf'), sol.Sf, sj.Sf, '', 5],
    [t('Tinggi tekan di puncak p/γ', 'Pressure head at crest p/γ'), pTop, null, 'm', 2],
    [t('Tekanan di puncak', 'Pressure at crest'), pTop * kPa, null, 'kPa', 1],
    [t('Tinggi tekan terendah di pipa', 'Lowest pressure head in pipe'), prof.pmin, null, 'm', 2],
  ]
  const regime = sol.Re < 2000 ? t('laminar', 'laminar') : sol.Re < 4000 ? t('peralihan', 'transitional') : t('turbulen', 'turbulent')
  return (
    <>
      <Readout rows={rows} first="Colebrook" second="Swamee–Jain" />
      <p style={{ fontSize: 13, margin: '8px 0 0' }}>
        {t('Aliran', 'Flow is')} <b>{regime}</b>.{' '}
        {cav ? (
          <b style={{ color: 'var(--red, #b5452f)' }}>
            {t('Tekanan puncak mencapai tekanan uap: kolom air putus, hasil hitung tidak berlaku — turunkan puncak atau kurangi debit (perbesar K katup).', 'Crest pressure reaches vapour pressure: the water column separates and the computed result is invalid — lower the crest or reduce the discharge (increase valve K).')}
          </b>
        ) : (
          <>
            {t('Neraca energi:', 'Energy balance:')} <code>H = (1 + Kin + Kv + f·L/D)·V²/2g</code> = {fmt(p.H, 2)} m.
          </>
        )}
      </p>
      <small className="slider-hint" style={{ marginTop: 6 }}>
        {t('V dicari dengan bagi-dua sampai H cocok. f dari Colebrook–White (kolom kiri) dan pendekatan eksplisit Swamee–Jain (kanan); laminar 64/Re, peralihan Re 2000–4000 diinterpolasi. Ujung keluar bebas: tekanan 0, energi sisa = V²/2g.', 'V is found by bisection until H matches. f is from Colebrook–White (left column) and the explicit Swamee–Jain approximation (right); laminar 64/Re, transition Re 2000–4000 interpolated. Free outlet: pressure 0, remaining energy = V²/2g.')}
      </small>
    </>
  )
}

function VenTable({ p }: { p: Params }) {
  const v = venturiOf(p)
  const s = venturi(v)
  const Qm = venturiQ(v.D1, v.D2, v.Cd, s.dhMeas)
  const cav = s.p2abs < 0.24
  const rows: Row[] = [
    [t('Kecepatan hulu V₁', 'Upstream velocity V₁'), s.V1, null, 'm/s', 3],
    [t('Kecepatan leher V₂ = V₁·(D₁/D₂)²', 'Throat velocity V₂ = V₁·(D₁/D₂)²'), s.V2, null, 'm/s', 3],
    [t('Beda piezometrik ideal (V₂²−V₁²)/2g', 'Ideal piezometric difference (V₂²−V₁²)/2g'), s.dhIdeal, null, 'm', 3],
    [t('Beda piezometrik terukur ÷ Cd²', 'Measured piezometric difference ÷ Cd²'), s.dhMeas, null, 'm', 3],
    [t('Simpangan raksa Δh', 'Mercury deflection Δh'), s.hg * 1000, null, 'mm', 1],
    [t('Debit dari manometer', 'Discharge from manometer'), Qm * 1000, p.vQ, 'L/s', 2],
    [t('Beda tekan p₁ − p₂', 'Pressure difference p₁ − p₂'), s.dhMeas * kPa, null, 'kPa', 2],
    [t('Kehilangan energi 1→2', 'Energy loss 1→2'), s.loss12, null, 'm', 4],
    [t('Kehilangan difusor 2→3', 'Diffuser loss 2→3'), s.loss23, null, 'm', 4],
    [t('Tekanan absolut di leher', 'Absolute pressure at throat'), s.p2abs, null, t('m air', 'm water'), 2],
  ]
  return (
    <>
      <Readout rows={rows} first={t('Hitung', 'Computed')} second={t('Masukan', 'Input')} />
      <p style={{ fontSize: 13, margin: '8px 0 0' }}>
        {cav ? (
          <b style={{ color: 'var(--red, #b5452f)' }}>{t('Kavitasi di leher: tekanan absolut turun ke tekanan uap air (0,24 m). Naikkan h₁ atau perlebar leher.', 'Cavitation at the throat: absolute pressure drops to the vapour pressure of water (0.24 m). Raise h₁ or widen the throat.')}</b>
        ) : (
          <>
            {t('Bernoulli 1→2:', 'Bernoulli 1→2:')} <code>h₁ + V₁²/2g = h₂ + V₂²/2g + {t('kehilangan', 'loss')}</code>; {t('debit dibaca dari', 'discharge is obtained from')} <code>Q = Cd·A₂·√(2gΔh/(1−β⁴))</code>.
          </>
        )}
      </p>
    </>
  )
}

function ParTable({ sol, sj, p1D, p2D }: { sol: ReturnType<typeof solveParallel>; sj: ReturnType<typeof solveParallel>; p1D: number; p2D: number }) {
  const rows: Row[] = [
    [t('Kehilangan tinggi A–B hf', 'Head loss A–B hf'), sol.h, sj.h, 'm', 3],
    [t('Debit pipa 1', 'Discharge pipe 1'), sol.Q1 * 1000, sj.Q1 * 1000, 'L/s', 2],
    [t('Debit pipa 2', 'Discharge pipe 2'), sol.Q2 * 1000, sj.Q2 * 1000, 'L/s', 2],
    [t('Kecepatan pipa 1', 'Velocity pipe 1'), sol.V1, sj.V1, 'm/s', 3],
    [t('Kecepatan pipa 2', 'Velocity pipe 2'), sol.V2, sj.V2, 'm/s', 3],
    [t('Re pipa 1', 'Re pipe 1'), sol.Re1, sj.Re1, '', 0],
    [t('Re pipa 2', 'Re pipe 2'), sol.Re2, sj.Re2, '', 0],
    [t('f pipa 1', 'f pipe 1'), sol.f1, sj.f1, '', 4],
    [t('f pipa 2', 'f pipe 2'), sol.f2, sj.f2, '', 4],
    [t('Rasio luas A₁/A₂', 'Area ratio A₁/A₂'), area(p1D) / area(p2D), null, '', 2],
    [t('Rasio debit Q₁/Q₂', 'Discharge ratio Q₁/Q₂'), sol.Q1 / sol.Q2, sj.Q1 / sj.Q2, '', 3],
  ]
  return (
    <>
      <Readout rows={rows} first="Colebrook" second="Swamee–Jain" />
      <small className="slider-hint" style={{ marginTop: 6 }}>
        {t('Syarat paralel: hf pipa 1 = hf pipa 2 = hf A–B dan Q₁ + Q₂ = Qt. hf dicari dengan bagi-dua; tiap Q dihitung dari hf (kebalikan Darcy–Weisbach).', 'Parallel condition: hf pipe 1 = hf pipe 2 = hf A–B and Q₁ + Q₂ = Qt. hf is found by bisection; each Q is computed from hf (inverse of Darcy–Weisbach).')}
      </small>
    </>
  )
}

// ---------- catatan ----------

function Notes({ setup }: { setup: Setup }) {
  if (setup === 'reservoir') {
    return (
      <NotesCards
        concept={[
          <>
            <b>{t('Bernoulli dengan kehilangan:', 'Bernoulli with losses:')}</b> <code>z₁ + p₁/γ + V₁²/2g = z₂ + p₂/γ + V₂²/2g + hL</code>.{' '}
            {t('Garis energi (EGL) turun akibat gesekan (landai) dan komponen (patah); garis hidrolis (HGL) selalu V²/2g di bawahnya.', 'The energy grade line (EGL) drops due to friction (gradual) and fittings (abrupt); the hydraulic grade line (HGL) is always V²/2g below it.')}
          </>,
          <>
            <b>Darcy–Weisbach:</b> <code>hf = f·(L/D)·V²/2g</code>. {t('Faktor gesek dari Colebrook; laminar', 'Friction factor from Colebrook; laminar')} <code>f = 64/Re</code> {t('tidak bergantung kekasaran.', 'is independent of roughness.')}
          </>,
          <>
            <b>{t('Tekanan = HGL − z.', 'Pressure = HGL − z.')}</b>{' '}
            {t('Di mana pipa naik di atas HGL tekanan gauge negatif; bila p/γ ≈ −(Patm − Pv) ≈ −10 m air berubah menjadi uap (kavitasi), kolom putus dan debit hitungan tidak lagi berlaku.', 'Where the pipe rises above the HGL the gauge pressure is negative; when p/γ ≈ −(Patm − Pv) ≈ −10 m the water turns to vapour (cavitation), the column separates and the computed discharge no longer applies.')}
          </>,
        ]}
        tryThis={[
          t('Naikkan puncak zh sampai kira-kira H + 4 (sifon): amati HGL memotong pipa dan tekanan puncak menjadi negatif.', 'Raise the crest zh to about H + 4 (siphon): watch the HGL cut across the pipe and the crest pressure become negative.'),
          t('Naikkan terus zh atau debit (perkecil Kv): bagi kavitasi muncul — peringatan merah di atas panggung.', 'Keep raising zh or the discharge (reduce Kv): cavitation appears — a red warning above the stage.'),
          t('Pasang katup Kv = 20: EGL jatuh tiba-tiba di 0,6 L dan debit turun; bandingkan dengan menambah panjang pipa.', 'Add a valve Kv = 20: the EGL drops abruptly at 0.6 L and the discharge decreases; compare with lengthening the pipe.'),
          t('Pilih "Minyak berat": Re < 2000, f = 64/Re, kekasaran tak berpengaruh dan Colebrook = Swamee–Jain.', 'Choose "Heavy oil": Re < 2000, f = 64/Re, roughness has no effect and Colebrook = Swamee–Jain.'),
          t('Diameter 2× lebih besar: hf turun ≈ 2⁵ = 32× pada debit sama (hf ∝ Q²/D⁵).', 'Double the diameter: hf drops ≈ 2⁵ = 32× at the same discharge (hf ∝ Q²/D⁵).'),
        ]}
      />
    )
  }
  if (setup === 'venturi') {
    return (
      <NotesCards
        concept={[
          <>
            <b>{t('Kontinuitas:', 'Continuity:')}</b> <code>V₁A₁ = V₂A₂</code>, {t('jadi di leher kecepatan naik dan tinggi tekan turun:', 'so at the throat the velocity rises and the pressure head drops:')} <code>h₁ − h₂ = (V₂² − V₁²)/2g</code>.
          </>,
          <>
            <b>{t('Pembacaan debit:', 'Discharge reading:')}</b> <code>Q = Cd·A₂·√(2gΔh / (1 − β⁴))</code>, β = D₂/D₁. Cd &lt; 1 {t('memperhitungkan kehilangan 1→2; manometer raksa membaca', 'accounts for the 1→2 loss; the mercury manometer reads')} <code>Δh·(γ/(γHg − γ))</code>.
          </>,
          <>
            <b>{t('Difusor', 'The diffuser')}</b> {t('memulihkan sebagian tekanan; kehilangan permanen kecil dibanding pipa dengan orifis. Terlalu sempit → tekanan leher mencapai tekanan uap.', 'recovers part of the pressure; the permanent loss is small compared with a pipe with an orifice. Too narrow → throat pressure reaches vapour pressure.')}
          </>,
        ]}
        tryThis={[
          t('Gandakan Q: simpangan manometer naik 4× (∝ Q²).', 'Double Q: the manometer deflection rises 4× (∝ Q²).'),
          t('Kecilkan D₂ ke 50 mm dengan h₁ rendah: tekanan absolut leher turun ke batas uap (kavitasi).', 'Reduce D₂ to 50 mm with low h₁: the absolute throat pressure drops to the vapour limit (cavitation).'),
          t('Cd = 1: EGL datar dari 1 ke 2; turunkan Cd dan lihat EGL jatuh di antara 1 dan 2.', 'Cd = 1: the EGL is flat from 1 to 2; lower Cd and see the EGL drop between 1 and 2.'),
          t('Bandingkan "Debit dari manometer" dengan masukan Q — harus kembali ke nilai yang sama.', 'Compare "Discharge from manometer" with the input Q — it must return the same value.'),
        ]}
      />
    )
  }
  return (
    <NotesCards
      concept={[
        <>
          <b>{t('Pipa paralel:', 'Parallel pipes:')}</b> {t('kedua pipa berawal dan berakhir di titik yang sama, sehingga kehilangan tinggi A–B sama:', 'both pipes start and end at the same points, so the A–B head loss is the same:')} <code>hf₁ = hf₂</code>; {t('debit dijumlahkan:', 'the flows add up:')}{' '}
          <code>Q = Q₁ + Q₂</code>.
        </>,
        <>
          {t('Pada aliran turbulen penuh hf ∝ Q²/D⁵, sehingga', 'In fully turbulent flow hf ∝ Q²/D⁵, so')} <code>Q₁/Q₂ ≈ (D₁/D₂)^{t('2,5', '2.5')}·√(L₂/L₁)</code>; {t('pipa besar membawa porsi jauh lebih banyak.', 'the larger pipe carries a much greater share.')}
        </>,
        <>{t('Katup menambah K pada pipa itu saja — debitnya turun dan pipa lain mengambil alih sisanya.', 'A valve adds K to that pipe only — its flow decreases and the other pipe takes over the rest.')}</>,
      ]}
      tryThis={[
        t('Pipa 2 = pipa 1: debit terbagi sama rata.', 'Pipe 2 = pipe 1: the flow splits equally.'),
        t('D₂ = 150 mm vs D₁ = 300 mm: dengan panjang sama pipa 1 membawa ≈ 85% (rumus (D₁/D₂)^2,5).', 'D₂ = 150 mm vs D₁ = 300 mm: with equal lengths pipe 1 carries ≈ 85% (formula (D₁/D₂)^2.5).'),
        t('Tutup sebagian katup di pipa 2 (K₂ naik): lihat pangsa pipa 1 naik dan hf total naik.', 'Partly close the valve in pipe 2 (K₂ up): see the share of pipe 1 rise and total hf rise.'),
        t('Pilih minyak berat dan debit kecil: kedua pipa laminar, Q ∝ D⁴/L (Hagen–Poiseuille).', 'Choose heavy oil and a small discharge: both pipes are laminar, Q ∝ D⁴/L (Hagen–Poiseuille).'),
      ]}
    />
  )
}
