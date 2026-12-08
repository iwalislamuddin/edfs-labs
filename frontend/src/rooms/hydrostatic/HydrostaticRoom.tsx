import { useEffect, useMemo, useRef, useState } from 'react'
import { t } from '../../i18n'
import { fmt } from '../../lab/chart'
import { fitCanvas } from '../../lab/draw'
import { Segmented, Slider } from '../../ui/controls'
import { drawChart, type CurvedCurves, type GateCurves, type ProbeDot } from './charts'
import {
  arcPoint,
  columnIntegral,
  curvedForce,
  curvedStrips,
  gateCentroid,
  gateSolve,
  openingLevel,
  planeStrips,
  pressure,
  rhoAt,
  surfaceS,
  vesselWeight,
  vesselWidth,
} from './hydro'
import {
  arcOf,
  clampParams,
  CURVES,
  curveDefaults,
  DEFAULTS,
  FLUIDS,
  gammaOf,
  GATE_SHAPES,
  gateOf,
  gateSystem,
  HINGES,
  layers,
  parseQuery,
  RANGES,
  SETUPS,
  toQuery,
  VB,
  VESSELS,
  VH,
  type Curve,
  type Params,
  type Setup,
} from './model'
import { drawStage, toWorld, type Handle, type Layout } from './stage'

const r2 = (v: number, step: number) => Math.round(v / step) * step

export default function HydrostaticRoom({ query, onQuery }: { query: string; onQuery: (q: string) => void }) {
  const init = useMemo(() => parseQuery(query), []) // eslint-disable-line react-hooks/exhaustive-deps
  const [setup, setSetup] = useState<Setup>(init.setup)
  const [p, setP] = useState<Params>(init.params)
  const [dots, setDots] = useState<ProbeDot[]>([])
  const [grabbing, setGrabbing] = useState(false)

  useEffect(() => onQuery(toQuery(setup, p)), [setup, p]) // eslint-disable-line react-hooks/exhaustive-deps

  // ---- kurva pintu (terhadap muka air hulu) ----
  const gateKey = [p.gs, p.L, p.b, p.al, p.hd, p.hinge, p.piv, p.W, p.rho, p.g].join(',')
  const gateBase = useMemo(() => {
    if (setup !== 'pintu') return null
    const sys = gateSystem(p)
    const top = p.L * Math.sin((p.al * Math.PI) / 180)
    const hMax = Math.min(15, Math.max(6, 2.4 * top, p.hd + 2))
    const h: number[] = []
    const F: number[] = []
    const P: number[] = []
    const sp: number[] = []
    for (let i = 0; i <= 150; i++) {
      const x = (hMax * i) / 150
      const r = gateSolve({ ...sys, h1: x })
      h.push(x)
      F.push(r.up.F)
      P.push(r.P) // poros: P < 0 berarti pintu membuka (garis memotong nol)
      sp.push(r.up.sp)
    }
    const hOpen = p.hinge === 'poros' ? openingLevel(sys, 1e-3, hMax) : null
    const sc = gateCentroid(gateOf(p)).s
    return { h, F, P, sp, hOpen, sc, L: p.L }
  }, [setup, gateKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const gateCurves: GateCurves | null = useMemo(() => {
    if (!gateBase) return null
    const sys = gateSystem(p)
    const g = gateOf(p)
    const u = planeStrips(g, sys.gamma, surfaceS(g, p.hu))
    const d = planeStrips(g, sys.gamma, surfaceS(g, p.hd))
    const r = gateSolve(sys)
    const M = (u.sp - r.sh) * u.F - (d.sp - r.sh) * d.F + r.Mw
    return { ...gateBase, meas: { F: u.F, P: M / (r.sP - r.sh), sp: u.sp } }
  }, [gateBase, p.hu]) // eslint-disable-line react-hooks/exhaustive-deps

  // ---- kurva permukaan lengkung (terhadap muka air) ----
  const curveKey = [p.kind, p.R, p.bw, p.zp, p.hg, p.rho, p.g].join(',')
  const curvedBase = useMemo(() => {
    if (setup !== 'lengkung') return null
    const { arc } = arcOf(p)
    const gamma = gammaOf(p)
    const top = arcPoint(arc, arc.p1)[1]
    const Hmax = p.kind === 'radial' ? top : Math.min(18, Math.max(8, 2.5 * p.R))
    const [ox, oz] = arcPoint(arc, arc.p0)
    const H: number[] = []
    const FH: number[] = []
    const FV: number[] = []
    const R: number[] = []
    const Mc: number[] = []
    const Mo: number[] = []
    for (let i = 0; i <= 80; i++) {
      const x = (Hmax * i) / 80
      const f = curvedForce(arc, gamma, p.bw, x)
      const s = curvedStrips(arc, gamma, p.bw, x, 300, ox, oz)
      H.push(x)
      FH.push(f ? Math.abs(f.Fx) : 0)
      FV.push(f ? Math.abs(f.Fz) : 0)
      R.push(f ? Math.hypot(f.Fx, f.Fz) : 0)
      Mc.push(s.Mc)
      Mo.push(s.Mo)
    }
    return { H, FH, FV, R, Mc, Mo, ox, oz }
  }, [setup, curveKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const curvedCurves: CurvedCurves | null = useMemo(() => {
    if (!curvedBase) return null
    const { arc } = arcOf(p)
    const s = curvedStrips(arc, gammaOf(p), p.bw, p.H, 3000, curvedBase.ox, curvedBase.oz)
    return { ...curvedBase, meas: { FH: Math.abs(s.Fx), FV: Math.abs(s.Fz), Mc: s.Mc, Mo: s.Mo } }
  }, [curvedBase, p.H]) // eslint-disable-line react-hooks/exhaustive-deps

  const live = useRef({ setup, p, dots, gateCurves, curvedCurves })
  live.current = { setup, p, dots, gateCurves, curvedCurves }
  const stageRef = useRef<HTMLCanvasElement>(null)
  const plotRef = useRef<HTMLCanvasElement>(null)
  const layout = useRef<Layout | null>(null)
  const drag = useRef<Handle['id'] | null>(null)

  useEffect(() => {
    let raf = 0
    const t0 = performance.now()
    const frame = () => {
      const L = live.current
      const c = stageRef.current
      if (c) {
        const { w, h, ctx } = fitCanvas(c)
        layout.current = drawStage(ctx, w, h, { setup: L.setup, p: L.p, t: (performance.now() - t0) / 1e3 })
      }
      const pc = plotRef.current
      if (pc) {
        const { w, h, ctx } = fitCanvas(pc)
        drawChart(ctx, w, h, { setup: L.setup, p: L.p, dots: L.dots, gate: L.gateCurves, curved: L.curvedCurves })
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [])

  const set = (key: keyof Params) => (val: number) => setP((old) => clampParams({ ...old, [key]: val }))
  const setMany = (o: Partial<Params>) => setP((old) => clampParams({ ...old, ...o }))
  const changeSetup = (s: Setup) => {
    setSetup(s)
    setDots([])
  }

  const record = (q: Params) => {
    const Ls = layers(q)
    const pm = columnIntegral(q.p0 * 1e3, Ls, q.g, q.pd)
    setDots((old) => {
      if (old.some((d) => Math.abs(d.d - q.pd) < (q.h1 + q.h2) / 60)) return old
      return [...old.slice(-39), { d: q.pd, p: pm }]
    })
  }

  // ---- pointer ----
  const local = (e: React.PointerEvent) => {
    const r = (e.target as HTMLCanvasElement).getBoundingClientRect()
    return [e.clientX - r.left, e.clientY - r.top] as const
  }
  const pick = (x: number, y: number): Handle['id'] | null => {
    const l = layout.current
    if (!l) return null
    let best: Handle | null = null
    let bd = 18
    for (const hd of l.handles) {
      const d = Math.hypot(hd.x - x, hd.y - y)
      if (d < bd) {
        bd = d
        best = hd
      }
    }
    if (best) return best.id
    if (live.current.setup === 'tekanan') {
      const [wx, wz] = toWorld(l.view, x, y)
      const q = live.current.p
      if (wz >= 0 && wz <= q.h1 + q.h2 && Math.abs(wx) <= vesselWidth(q.ves, VB, VH, wz) / 2) return 'probe'
    }
    return null
  }
  const apply = (id: Handle['id'], x: number, y: number) => {
    const l = layout.current
    if (!l) return
    const [wx, wz] = toWorld(l.view, x, y)
    const q = live.current.p
    const Ht = q.h1 + q.h2
    switch (id) {
      case 'probe': {
        const z = Math.min(Ht, Math.max(0, wz))
        const hw = (vesselWidth(q.ves, VB, VH, z) / 2) * 0.82
        const next = clampParams({ ...q, pd: r2(Ht - z, 0.01), px: r2(Math.max(-1, Math.min(1, wx / hw)), 0.01) })
        setP(next)
        record(next)
        break
      }
      case 'surf':
        if (q.h1 > 1e-9) setMany({ h1: r2(Math.max(0, wz - q.h2), 0.05) })
        else setMany({ h2: r2(wz, 0.05) })
        break
      case 'iface': {
        const h2 = r2(Math.min(Ht - 0.05, Math.max(0.2, wz)), 0.05)
        setMany({ h2, h1: Ht - h2 })
        break
      }
      case 'hu':
        setMany({ hu: r2(Math.max(0, wz), 0.05) })
        break
      case 'hd':
        setMany({ hd: r2(Math.max(0, wz), 0.05) })
        break
      case 'piv': {
        const a = (q.al * Math.PI) / 180
        const s = q.L - (wx * Math.cos(a) + wz * Math.sin(a))
        setMany({ piv: r2(s / q.L, 0.01) })
        break
      }
      case 'H':
        setMany({ H: r2(Math.max(0.05, wz), 0.05) })
        break
    }
  }
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const [x, y] = local(e)
    const id = pick(x, y)
    if (!id) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = id
    setGrabbing(true)
    apply(id, x, y)
  }
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const [x, y] = local(e)
    if (!drag.current) {
      const id = pick(x, y)
      e.currentTarget.style.cursor = id ? (id === 'probe' ? 'grab' : 'ns-resize') : 'default'
      return
    }
    apply(drag.current, x, y)
  }
  const onUp = () => {
    drag.current = null
    setGrabbing(false)
  }

  const tip =
    setup === 'tekanan'
      ? t('Tarik titik oranye (probe) di dalam fluida — titik hijau tercatat di grafik. Tarik pegangan biru/kuning untuk mengubah muka & antarmuka.', 'Drag the orange point (probe) inside the fluid — the green points are recorded on the chart. Drag the blue/yellow handles to change the surface & interface.')
      : setup === 'pintu'
        ? t(`Tarik pegangan untuk mengubah muka air hulu (kiri) dan hilir (kanan)${p.hinge === 'poros' ? ', atau geser poros di pintu' : ''}.`, `Drag the handles to change the upstream (left) and downstream (right) water levels${p.hinge === 'poros' ? ', or move the pivot on the gate' : ''}.`)
        : t('Tarik pegangan biru untuk menaikkan/menurunkan muka air. Arsir oranye = badan tekanan (FV).', 'Drag the blue handle to raise/lower the water level. Orange hatching = pressure body (FV).')

  return (
    <div className="room">
      <div className="room-bar">
        <a href="#/" className="crumb">
          ← Lobby
        </a>
        <span className="crumb-path">
          Zone {t('Fluida', 'Fluids')} › <b>Room Hydrostatic</b>
        </span>
        <Segmented value={setup} options={SETUPS.map((x) => ({ id: x.id, label: x.label, title: x.hint }))} onChange={changeSetup} />
        <button
          className="btn ghost sm"
          onClick={() => navigator.clipboard?.writeText(location.href)}
          title={t('Salin tautan eksperimen ini (parameter tersimpan di URL)', 'Copy the link to this experiment (parameters are stored in the URL)')}
        >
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
              <b>
                {setup === 'tekanan'
                  ? t('Tekanan terhadap ketinggian', 'Pressure vs height')
                  : setup === 'pintu'
                    ? t('Gaya pada pintu dan letak pusat tekanan terhadap muka air hulu', 'Gate force and centre-of-pressure position vs upstream water level')
                    : t('Komponen gaya dan momen air terhadap muka air', 'Water force components and moments vs water level')}
              </b>
              <span style={{ color: 'var(--mute)', fontSize: 13 }}>
                {setup === 'tekanan' ? (
                  <>
                    {t('garis = rumus · hijau = probe (integrasi kolom)', 'line = formula · green = probe (column integration)')}{' '}
                    {dots.length > 0 && (
                      <button className="btn ghost sm" style={{ padding: '2px 8px', marginLeft: 6 }} onClick={() => setDots([])}>
                        {t('Hapus titik', 'Clear points')}
                      </button>
                    )}
                  </>
                ) : (
                  t('garis = rumus · hijau = integrasi pias saat ini', 'line = formula · green = current strip integration')
                )}
              </span>
            </div>
            <canvas ref={plotRef} className="plot" />
          </div>
        </section>

        <aside className="side-col">
          {setup === 'tekanan' && <PressurePanel p={p} set={set} setMany={setMany} onRecord={() => record(p)} />}
          {setup === 'pintu' && <GatePanel p={p} set={set} setMany={setMany} hOpen={gateCurves?.hOpen ?? null} />}
          {setup === 'lengkung' && <CurvedPanel p={p} set={set} setP={setP} />}
          <div className="card">
            <h3>{setup === 'tekanan' ? t('Tekanan & gaya', 'Pressure & force') : setup === 'pintu' ? t('Rumus vs integrasi pias', 'Formula vs strip integration') : t('Rumus vs integrasi p·n·ds', 'Formula vs p·n·ds integration')}</h3>
            {setup === 'tekanan' && <PressureTable p={p} />}
            {setup === 'pintu' && <GateTable p={p} meas={gateCurves?.meas ?? null} />}
            {setup === 'lengkung' && <CurvedTable p={p} meas={curvedCurves?.meas ?? null} />}
          </div>
        </aside>
      </div>

      <Notes setup={setup} p={p} />
    </div>
  )
}

// ---------- panel kontrol ----------

type SetFn = (key: keyof Params) => (v: number) => void

function FluidSelect({ value, onChange, label }: { value: number; onChange: (v: number) => void; label: string }) {
  const match = FLUIDS.find((f) => f.rho === value)
  return (
    <label className="check" style={{ marginBottom: 10, display: 'flex', justifyContent: 'space-between' }}>
      <span>{label}</span>
      <select className="speed" value={match ? String(match.rho) : ''} onChange={(e) => e.target.value && onChange(Number(e.target.value))}>
        {!match && <option value="">ρ = {fmt(value, 0)}</option>}
        {FLUIDS.map((f) => (
          <option key={f.label} value={f.rho}>
            {f.label} ({f.rho})
          </option>
        ))}
      </select>
    </label>
  )
}

function PressurePanel({ p, set, setMany, onRecord }: { p: Params; set: SetFn; setMany: (o: Partial<Params>) => void; onRecord: () => void }) {
  return (
    <>
      <div className="card">
        <h3>{t('Fluida & bejana', 'Fluid & vessel')}</h3>
        <FluidSelect label={t('Fluida bawah', 'Lower fluid')} value={p.rho} onChange={set('rho')} />
        <Slider label={t('Rapat massa bawah', 'Lower density')} symbol="ρ₂" unit="kg/m³" value={p.rho} {...RANGES.rho} onChange={set('rho')} />
        <Slider label={t('Tebal fluida bawah', 'Lower fluid thickness')} symbol="h₂" unit="m" value={p.h2} {...RANGES.h2} onChange={set('h2')} />
        <FluidSelect label={t('Fluida atas', 'Upper fluid')} value={p.rho1} onChange={set('rho1')} />
        <Slider label={t('Rapat massa atas', 'Upper density')} symbol="ρ₁" unit="kg/m³" value={p.rho1} {...RANGES.rho1} onChange={set('rho1')} />
        <Slider label={t('Tebal fluida atas (0 = satu fluida)', 'Upper fluid thickness (0 = single fluid)')} symbol="h₁" unit="m" value={p.h1} {...RANGES.h1} onChange={set('h1')} />
        <div style={{ marginBottom: 12 }}>
          <Segmented value={p.ves} options={VESSELS} onChange={(v) => setMany({ ves: v })} />
        </div>
        <Slider label={t('Tekanan di atas muka (relatif)', 'Pressure above surface (gauge)')} symbol="p₀" unit="kPa" value={p.p0} {...RANGES.p0} onChange={set('p0')} />
        <div className="btn-row" style={{ marginTop: 0, marginBottom: 12 }}>
          <button className="btn ghost sm" onClick={() => setMany({ p0: 0 })}>
            {t('Terbuka', 'Open')}
          </button>
          <button className="btn ghost sm" onClick={() => setMany({ p0: 50 })}>
            {t('Tertutup 50 kPa', 'Closed 50 kPa')}
          </button>
          <button className="btn ghost sm" onClick={() => setMany({ p0: -20 })}>
            {t('Vakum −20 kPa', 'Vacuum −20 kPa')}
          </button>
        </div>
        <Slider label={t('Gravitasi', 'Gravity')} symbol="g" unit="m/s²" value={p.g} {...RANGES.g} onChange={set('g')} hint={t('Bumi 9,81 · Bulan 1,62 · Mars 3,71', 'Earth 9.81 · Moon 1.62 · Mars 3.71')} />
      </div>
      <div className="card">
        <h3>Probe</h3>
        <Slider label={t('Kedalaman dari muka teratas', 'Depth below top surface')} symbol="d" unit="m" value={p.pd} min={0} max={Math.round((p.h1 + p.h2) * 100) / 100} step={0.01} onChange={set('pd')} />
        <div className="btn-row" style={{ marginTop: 0 }}>
          <button className="btn ghost sm" onClick={onRecord}>
            {t('Catat titik', 'Record point')}
          </button>
          <button className="btn ghost sm" onClick={() => setMany({ pd: p.h1 + p.h2 })}>
            {t('Ke dasar', 'To bottom')}
          </button>
          {p.h1 > 0 && (
            <button className="btn ghost sm" onClick={() => setMany({ pd: p.h1 })}>
              {t('Ke antarmuka', 'To interface')}
            </button>
          )}
        </div>
      </div>
    </>
  )
}

function GatePanel({ p, set, setMany, hOpen }: { p: Params; set: SetFn; setMany: (o: Partial<Params>) => void; hOpen: number | null }) {
  return (
    <>
      <div className="card">
        <h3>{t('Pintu', 'Gate')}</h3>
        <div style={{ marginBottom: 12 }}>
          <Segmented value={p.gs} options={GATE_SHAPES} onChange={(v) => setMany({ gs: v })} />
        </div>
        <Slider label={p.gs === 'lingkaran' ? t('Diameter', 'Diameter') : t('Panjang (sepanjang kemiringan)', 'Length (along the slope)')} symbol={p.gs === 'lingkaran' ? 'D' : 'L'} unit="m" value={p.L} {...RANGES.L} onChange={set('L')} />
        {p.gs !== 'lingkaran' && (
          <Slider label={p.gs === 'segitiga' ? t('Lebar alas (puncak di atas)', 'Base width (apex at top)') : t('Lebar', 'Width')} symbol="b" unit="m" value={p.b} {...RANGES.b} onChange={set('b')} />
        )}
        <Slider label={t('Kemiringan terhadap horizontal', 'Inclination from horizontal')} symbol="α" unit="°" value={p.al} {...RANGES.al} onChange={set('al')} />
        <div className="btn-row" style={{ marginTop: 0 }}>
          <button className="btn ghost sm" onClick={() => setMany({ al: 90 })}>
            {t('Tegak', 'Vertical')}
          </button>
          <button className="btn ghost sm" onClick={() => setMany({ gs: DEFAULTS.gs, L: DEFAULTS.L, b: DEFAULTS.b, al: DEFAULTS.al, hu: DEFAULTS.hu, hd: 0, W: 0 })}>
            {t('Bawaan', 'Default')}
          </button>
        </div>
      </div>
      <div className="card">
        <h3>{t('Air', 'Water')}</h3>
        <Slider label={t('Muka air hulu di atas ambang', 'Upstream water level above sill')} symbol="h₁" unit="m" value={p.hu} {...RANGES.hu} onChange={set('hu')} />
        <Slider label={t('Muka air hilir di atas ambang', 'Downstream water level above sill')} symbol="h₂" unit="m" value={p.hd} {...RANGES.hd} onChange={set('hd')} />
        <FluidSelect label={t('Fluida', 'Fluid')} value={p.rho} onChange={set('rho')} />
      </div>
      <div className="card">
        <h3>{t('Tumpuan', 'Support')}</h3>
        <div style={{ marginBottom: 12 }}>
          <Segmented value={p.hinge} options={HINGES} onChange={(v) => setMany({ hinge: v })} />
        </div>
        {p.hinge === 'poros' && (
          <>
            <Slider label={t('Letak poros dari tepi atas (× L)', 'Pivot position from top edge (× L)')} symbol="sₚ/L" unit="" value={p.piv} {...RANGES.piv} onChange={set('piv')} />
            <div className="btn-row" style={{ marginTop: 0, marginBottom: 12 }}>
              <button className="btn ghost sm" disabled={hOpen === null} onClick={() => hOpen !== null && setMany({ hu: Math.round(hOpen * 100) / 100 })}>
                {hOpen === null ? t('Tidak pernah membuka', 'Never opens') : t(`Ke muka air buka (${fmt(hOpen, 2)} m)`, `To opening water level (${fmt(hOpen, 2)} m)`)}
              </button>
            </div>
          </>
        )}
        <Slider label={t('Berat sendiri pintu', 'Gate self-weight')} symbol="W" unit="kN" value={p.W} {...RANGES.W} onChange={set('W')} />
      </div>
    </>
  )
}

function CurvedPanel({ p, set, setP }: { p: Params; set: SetFn; setP: (f: (o: Params) => Params) => void }) {
  return (
    <div className="card">
      <h3>{t('Permukaan lengkung', 'Curved surface')}</h3>
      <div style={{ marginBottom: 12 }}>
        <Segmented
          value={p.kind}
          options={CURVES.map((c) => ({ id: c.id, label: c.label, title: c.title }))}
          onChange={(k: Curve) => setP((o) => clampParams(curveDefaults(k, o)))}
        />
      </div>
      <Slider label={t('Jari-jari busur', 'Arc radius')} symbol="R" unit="m" value={p.R} {...RANGES.R} onChange={set('R')} />
      {p.kind === 'radial' && (
        <>
          <Slider label={t('Tinggi poros di atas ambang', 'Pivot height above sill')} symbol="zₒ" unit="m" value={p.zp} {...RANGES.zp} onChange={set('zp')} />
          <Slider label={t('Tinggi pintu', 'Gate height')} symbol="hg" unit="m" value={p.hg} {...RANGES.hg} onChange={set('hg')} />
        </>
      )}
      <Slider label={t('Lebar (tegak lurus gambar)', 'Width (perpendicular to drawing)')} symbol="b" unit="m" value={p.bw} {...RANGES.bw} onChange={set('bw')} />
      <Slider
        label={t('Muka air di atas lantai', 'Water level above floor')}
        symbol="H"
        unit="m"
        value={p.H}
        min={RANGES.H.min}
        max={p.kind === 'radial' ? Math.round(p.hg * 100) / 100 : RANGES.H.max}
        step={RANGES.H.step}
        onChange={set('H')}
      />
      <FluidSelect label={t('Fluida', 'Fluid')} value={p.rho} onChange={set('rho')} />
    </div>
  )
}

// ---------- tabel ----------

type Row = [string, number | null, number | null, string, number?]

function Readout({ rows, first, second }: { rows: Row[]; first: string; second: string }) {
  return (
    <table className="readout">
      <thead>
        <tr>
          <th />
          <th>{first}</th>
          <th>{second}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([lab, a, b, u, d = 2]) => (
          <tr key={lab}>
            <th>{lab}</th>
            <td>
              {a === null ? '—' : fmt(a, d)} <small>{u}</small>
            </td>
            <td>{b === null ? '—' : fmt(b, d)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function PressureTable({ p }: { p: Params }) {
  const Ls = layers(p)
  const Ht = p.h1 + p.h2
  const p0 = p.p0 * 1e3
  const pp = pressure(p0, Ls, p.g, p.pd)
  const pm = columnIntegral(p0, Ls, p.g, p.pd)
  const rho = rhoAt(Ls, p.pd)
  const pb = pressure(p0, Ls, p.g, Ht)
  const W = useMemo(() => vesselWeight(p.ves, VB, VH, Ls, p.g), [p.ves, p.h1, p.h2, p.rho, p.rho1, p.g]) // eslint-disable-line react-hooks/exhaustive-deps
  const Fb = pb * VB
  const z = Ht - p.pd
  const rows: Row[] = [
    [t('p di probe', 'p at probe'), pp / 1e3, pm / 1e3, 'kPa'],
    [t('p absolut (+101,3 kPa)', 'p absolute (+101.3 kPa)'), pp / 1e3 + 101.325, null, 'kPa'],
    [t('Tinggi tekanan p/(ρg)', 'Pressure head p/(ρg)'), pp / (rho * p.g), null, 'm'],
    [t('Tinggi piezometrik z + p/(ρg)', 'Piezometric head z + p/(ρg)'), z + pp / (rho * p.g), null, 'm'],
    [t('Setara kolom air p/γw', 'Water column equivalent p/γw'), pp / (1000 * p.g), null, t('m air', 'm of water')],
  ]
  if (p.h1 > 1e-9) rows.push([t('p di antarmuka', 'p at interface'), pressure(p0, Ls, p.g, p.h1) / 1e3, columnIntegral(p0, Ls, p.g, p.h1) / 1e3, 'kPa'])
  rows.push([t('p di dasar', 'p at bottom'), pb / 1e3, columnIntegral(p0, Ls, p.g, Ht) / 1e3, 'kPa'])
  rows.push([t('Gaya di dasar F = p·A', 'Force on bottom F = p·A'), Fb / 1e3, null, 'kN/m', 1])
  rows.push([t('Berat fluida W (+ p₀ tutup)', 'Fluid weight W (+ p₀ on lid)'), null, (W + p0 * vesselWidth(p.ves, VB, VH, Ht)) / 1e3, 'kN/m', 1])
  rows.push([t('F / (W + p₀·A muka)', 'F / (W + p₀·A surface)'), Fb / (W + p0 * vesselWidth(p.ves, VB, VH, Ht)), null, '', 3])
  return (
    <>
      <Readout rows={rows} first={t('Rumus', 'Formula')} second={t('Integrasi', 'Integration')} />
      <small className="slider-hint" style={{ marginTop: 6 }}>
        {t('Kolom kanan: berat kolom fluida di atas titik dijumlahkan per pias tipis (2000 pias) dan berat isi bejana per pias horizontal.', 'Right column: the weight of the fluid column above the point is summed over thin strips (2000 strips), and the weight of the vessel contents over horizontal strips.')}{' '}
        {t(`Lebar dasar bejana ${fmt(VB, 1)} m, per 1 m tegak lurus gambar.`, `Vessel base width ${fmt(VB, 1)} m, per 1 m perpendicular to the drawing.`)}
      </small>
    </>
  )
}

function GateTable({ p, meas }: { p: Params; meas: { F: number; P: number; sp: number } | null }) {
  const sys = gateSystem(p)
  const g = gateOf(p)
  const r = gateSolve(sys)
  const u = r.up
  const sa = Math.sin((p.al * Math.PI) / 180)
  const ca = Math.cos((p.al * Math.PI) / 180)
  const d2 = planeStrips(g, sys.gamma, surfaceS(g, p.hd))
  const rows: Row[] = [
    [t('Luas basah A', 'Wetted area A'), u.A, null, 'm²', 3],
    [t('Jarak miring muka → G, yc', 'Slant distance surface → G, yc'), u.yc, null, 'm', 3],
    [t('Kedalaman G, hc = yc·sin α', 'Depth of G, hc = yc·sin α'), u.hc, null, 'm', 3],
    [t('Ic luas basah', 'Ic of wetted area'), u.Ic, null, 'm⁴', 4],
    ['F = γ·hc·A', u.F / 1e3, meas ? meas.F / 1e3 : null, 'kN'],
    ['yp = yc + Ic/(yc·A)', u.yp, meas && u.F > 0 ? meas.sp - surfaceS(g, p.hu) : null, 'm', 3],
    [t('CP di bawah G: Ic/(yc·A)', 'CP below G: Ic/(yc·A)'), u.yp - u.yc, null, 'm', 3],
    [t('Kedalaman CP hp', 'Depth of CP hp'), u.hp, null, 'm', 3],
    ['FH = F·sin α', (u.F * sa) / 1e3, null, 'kN'],
    [t('FV = F·cos α (berat air di atas)', 'FV = F·cos α (weight of water above)'), (u.F * ca) / 1e3, null, 'kN'],
  ]
  if (p.hd > 0) rows.push([t('F₂ hilir', 'F₂ downstream'), r.down.F / 1e3, d2.F / 1e3, 'kN'])
  rows.push([t('M terhadap engsel/poros', 'M about hinge/pivot'), r.M / 1e3, null, 'kN·m'])
  rows.push([r.open ? t('P (pintu membuka)', 'P (gate opening)') : t('P penahan', 'P restraining'), r.P / 1e3, meas ? meas.P / 1e3 : null, 'kN'])
  rows.push([t('Reaksi engsel ⊥ pintu', 'Hinge reaction ⊥ gate'), r.Rn / 1e3, null, 'kN'])
  return (
    <>
      <Readout rows={rows} first={t('Rumus', 'Formula')} second={t('Pias', 'Strips')} />
      <p style={{ fontSize: 13, margin: '8px 0 0' }}>
        {p.hinge === 'poros' ? (
          r.open ? (
            <>
              <b style={{ color: 'var(--orange)' }}>{t('Pintu terbuka:', 'Gate open:')}</b>{' '}
              {t('pusat tekanan sudah di atas poros, momen air membalik dan stop di tepi bawah tidak bisa menarik.', 'the centre of pressure is above the pivot, the water moment reverses and the stop at the bottom edge cannot pull.')}
            </>
          ) : (
            <>
              {t(`Pintu tertutup: pusat tekanan masih di bawah poros (${fmt(u.sp - p.piv * p.L, 3)} m), stop di tepi bawah menahan P.`, `Gate closed: the centre of pressure is still below the pivot (${fmt(u.sp - p.piv * p.L, 3)} m), the stop at the bottom edge resists P.`)}
            </>
          )
        ) : r.P < 0 ? (
          <>{t('P negatif: air hilir lebih menentukan — tumpuan harus ada di sisi hulu.', 'P negative: the downstream water governs — the support must be on the upstream side.')}</>
        ) : (
          <>{t(`P = momen terhadap engsel ÷ jarak engsel–tumpuan (${fmt(Math.abs(r.sP - r.sh), 2)} m).`, `P = moment about the hinge ÷ hinge-to-support distance (${fmt(Math.abs(r.sP - r.sh), 2)} m).`)}</>
        )}
      </p>
      <small className="slider-hint" style={{ marginTop: 6 }}>
        {t('Kolom kanan: pintu dibagi 800 pias sejajar muka air, Σ γ·h·b·Δs dan momennya. Jarak miring diukur sepanjang pintu dari garis muka air (diperpanjang).', 'Right column: the gate is divided into 800 strips parallel to the water surface, Σ γ·h·b·Δs and its moment. Slant distance is measured along the gate from the (extended) water surface line.')}
      </small>
    </>
  )
}

function CurvedTable({ p, meas }: { p: Params; meas: { FH: number; FV: number; Mc: number; Mo: number } | null }) {
  const { arc } = arcOf(p)
  const gamma = gammaOf(p)
  const f = curvedForce(arc, gamma, p.bw, p.H)
  if (!f) return <p style={{ fontSize: 13 }}>{t('Muka air di bawah permukaan lengkung — tidak ada gaya.', 'Water level below the curved surface — no force.')}</p>
  const R = Math.hypot(f.Fx, f.Fz)
  const th = (Math.atan2(Math.abs(f.Fz), Math.abs(f.Fx)) * 180) / Math.PI
  const rows: Row[] = [
    [t('Proyeksi tegak Aproj = b·Δz', 'Vertical projection Aproj = b·Δz'), f.Aproj, null, 'm²', 3],
    [t('hc proyeksi', 'hc of projection'), f.hcProj, null, 'm', 3],
    ['FH = γ·hc·Aproj', Math.abs(f.Fx) / 1e3, meas ? meas.FH / 1e3 : null, 'kN'],
    [t('Kedalaman garis kerja FH', 'Depth of line of action of FH'), f.hFH, null, 'm', 3],
    [t('Luas badan tekanan', 'Pressure body area'), f.Abody, null, 'm²', 3],
    [t('Volume V = luas·b', 'Volume V = area·b'), f.Abody * p.bw, null, 'm³', 3],
    [t(`FV = γ·V ${f.Fz > 0 ? '(↑)' : '(↓)'}`, `FV = γ·V ${f.Fz > 0 ? '(↑)' : '(↓)'}`), Math.abs(f.Fz) / 1e3, meas ? meas.FV / 1e3 : null, 'kN'],
    [t('x garis kerja FV (dari O)', 'x of line of action of FV (from O)'), f.xFV - arc.cx, null, 'm', 3],
    ['R = √(FH² + FV²)', R / 1e3, meas ? Math.hypot(meas.FH, meas.FV) / 1e3 : null, 'kN'],
    [t('Sudut R thd horizontal', 'Angle of R to horizontal'), th, null, '°', 1],
    [t('M air thd pusat O', 'Water M about centre O'), 0, meas ? meas.Mc / 1e3 : null, 'kN·m', 3],
    [t('M air thd ambang', 'Water M about sill'), null, meas ? meas.Mo / 1e3 : null, 'kN·m', 1],
  ]
  return (
    <>
      <Readout rows={rows} first={t('Rumus', 'Formula')} second={t('Integrasi', 'Integration')} />
      <small className="slider-hint" style={{ marginTop: 6 }}>
        {t('Kolom kanan: busur basah dibagi 3000 segmen, Σ p·n·ds. Setiap gaya tekanan tegak lurus busur lingkaran sehingga melewati pusat O — momen terhadap O nol, resultan pun lewat O.', 'Right column: the wetted arc is divided into 3000 segments, Σ p·n·ds. Every pressure force is normal to the circular arc and therefore passes through the centre O — the moment about O is zero, and so the resultant also passes through O.')}
      </small>
    </>
  )
}

// ---------- catatan ----------

function Notes({ setup, p }: { setup: Setup; p: Params }) {
  const concept: React.ReactNode[] = []
  const tryThis: React.ReactNode[] = []
  if (setup === 'tekanan') {
    concept.push(
      <>
        <b>{t('Hukum hidrostatis', 'Hydrostatic law')}</b> {t('dp/dz = −ρg: tekanan naik linear terhadap kedalaman,', 'dp/dz = −ρg: pressure increases linearly with depth,')} <code>p = p₀ + ρ·g·h</code>,{' '}
        {t('sama ke segala arah dan hanya bergantung pada kedalaman — bukan bentuk bejana.', 'equal in all directions and dependent only on depth — not on the shape of the vessel.')}
      </>,
      <>
        <b>{t('Fluida berlapis:', 'Layered fluids:')}</b>{' '}
        {t('kemiringan diagram p berubah di antarmuka (ρ berbeda), tetapi p tetap kontinu. p = p₀ + Σρᵢ·g·hᵢ.', 'the slope of the p diagram changes at the interface (different ρ), but p remains continuous. p = p₀ + Σρᵢ·g·hᵢ.')}
      </>,
      <>
        <b>Piezometer</b>{' '}
        {t('naik setinggi p/(ρg) di atas titik sadap. Di fluida yang sama, puncak semua piezometer sejajar (tinggi piezometrik z + p/ρg konstan); di lapisan bawah yang lebih berat puncaknya lebih rendah dari muka bebas.', 'rises to a height p/(ρg) above the tapping point. In the same fluid, the tops of all piezometers are level (piezometric head z + p/ρg is constant); in a heavier lower layer the top lies below the free surface.')}
      </>,
      <>
        <b>{t('Paradoks hidrostatis:', 'Hydrostatic paradox:')}</b>{' '}
        {t('gaya di dasar F = p·A bisa jauh lebih besar atau lebih kecil dari berat fluida. Selisihnya dipikul dinding miring bejana (komponen tegak gaya tekanan di dinding).', 'the force on the bottom F = p·A can be much larger or smaller than the weight of the fluid. The difference is carried by the inclined walls of the vessel (vertical component of the wall pressure force).')}
      </>,
    )
    tryThis.push(t('Set h₁ = 0 lalu tarik probe naik-turun: titik hijau membentuk garis lurus dengan kemiringan 1/(ρg).', 'Set h₁ = 0 then drag the probe up and down: the green points form a straight line with slope 1/(ρg).'))
    tryThis.push(t('Pilih Raksa untuk fluida bawah: 1 m raksa ≈ 13,6 m air — garis tekanan menjadi jauh lebih landai.', 'Choose Mercury for the lower fluid: 1 m of mercury ≈ 13.6 m of water — the pressure line becomes much flatter.'))
    tryThis.push(t('Ganti bejana Tegak → Melebar → Leher sempit: p dasar dan F dasar tidak berubah, berat W berubah besar.', 'Change the vessel Straight → Widening → Narrow neck: the bottom p and bottom F do not change, while the weight W changes greatly.'))
    tryThis.push(t('Tekan "Tertutup 50 kPa": seluruh diagram bergeser 50 kPa dan piezometer naik ≈ 5,1 m lebih tinggi.', 'Press "Closed 50 kPa": the whole diagram shifts by 50 kPa and the piezometer rises ≈ 5.1 m higher.'))
    tryThis.push(t('Pilih "Vakum −20 kPa": tekanan di dekat muka negatif (piezometer tidak naik), nol di kedalaman ≈ 2 m.', 'Choose "Vacuum −20 kPa": the pressure near the surface is negative (the piezometer does not rise), zero at a depth of ≈ 2 m.'))
  } else if (setup === 'pintu') {
    concept.push(
      <>
        <b>{t('Gaya resultan', 'Resultant force')}</b> {t('pada bidang terendam', 'on a submerged plane')} <code>F = γ·hc·A</code>:{' '}
        {t('tekanan di titik berat dikali luas, apa pun bentuk dan kemiringannya.', 'the pressure at the centroid times the area, regardless of shape and inclination.')}
      </>,
      <>
        <b>{t('Pusat tekanan', 'Centre of pressure')}</b> {t('selalu di bawah titik berat:', 'is always below the centroid:')} <code>yp = yc + Ic/(yc·A)</code>{' '}
        {t('(jarak miring dari garis muka). Makin dalam pintu, Ic/(yc·A) makin kecil dan CP mendekati G.', '(slant distance from the surface line). The deeper the gate, the smaller Ic/(yc·A) and the closer CP is to G.')}
      </>,
      <>
        <b>{t('Terendam sebagian:', 'Partially submerged:')}</b>{' '}
        {t('hanya luas basah yang dihitung; pintu persegi tegak dengan air sampai ambang memberi F = γ·b·h²/2 di h/3 dari bawah (prisma tekanan segitiga).', 'only the wetted area counts; a vertical rectangular gate with water up to the sill gives F = γ·b·h²/2 at h/3 from the bottom (triangular pressure prism).')}
      </>,
      <>
        <b>{t('Pintu otomatis:', 'Self-opening gate:')}</b>{' '}
        {t('bila poros di bawah titik berat pintu, CP yang naik ke arah G suatu saat melewati poros — momen air membalik dan pintu membuka sendiri pada muka air tertentu.', 'if the pivot is below the gate centroid, the CP rising toward G eventually passes the pivot — the water moment reverses and the gate opens by itself at a certain water level.')}
      </>,
    )
    tryThis.push(t('Pintu tegak, engsel atas, naikkan h₁ dari 0: P naik dengan kubik saat terendam sebagian, lalu linear setelah terendam penuh.', 'Vertical gate, top hinge, raise h₁ from 0: P rises cubically while partially submerged, then linearly once fully submerged.'))
    tryThis.push(t('Bandingkan Persegi, Lingkaran, Segitiga dengan L sama: Ic/A berbeda → jarak CP–G berbeda (lihat tampak depan).', 'Compare Rectangle, Circle, Triangle with the same L: Ic/A differs → the CP–G distance differs (see the front view).'))
    tryThis.push(t('Kecilkan α ke 30°: komponen FV = berat air di atas pintu membesar, F tetap γ·hc·A.', 'Reduce α to 30°: the component FV = weight of water above the gate increases, F remains γ·hc·A.'))
    tryThis.push(t('Beri air hilir h₂ = h₁: kedua prisma sama, gaya bersih nol — P → 0 (selain akibat berat pintu).', 'Set downstream water h₂ = h₁: both prisms are equal, the net force is zero — P → 0 (apart from the gate weight).'))
    tryThis.push(t('Pilih Poros (otomatis), poros 0,6·L, tekan "Ke muka air buka" lalu naikkan h₁ sedikit: pintu terbuka.', 'Choose Pivot (automatic), pivot at 0.6·L, press "To opening water level" then raise h₁ slightly: the gate opens.'))
    if (p.hinge === 'poros' && p.piv <= 0.5) tryThis.push(t('Poros di atas titik berat (sₚ/L ≤ 0,5 untuk persegi): CP tidak pernah melewatinya — pintu tidak pernah membuka.', 'Pivot above the centroid (sₚ/L ≤ 0.5 for a rectangle): the CP never passes it — the gate never opens.'))
  } else {
    concept.push(
      <>
        <b>{t('Komponen horizontal', 'Horizontal component')}</b> {t('FH = gaya pada proyeksi tegak permukaan:', 'FH = force on the vertical projection of the surface:')} <code>FH = γ·hc·Aproj</code>,{' '}
        {t('garis kerjanya di pusat tekanan proyeksi.', 'its line of action passes through the centre of pressure of the projection.')}
      </>,
      <>
        <b>{t('Komponen vertikal', 'Vertical component')}</b> {t('FV = berat fluida (nyata atau khayal) di antara permukaan dan muka bebas:', 'FV = weight of fluid (real or imaginary) between the surface and the free surface:')} <code>FV = γ·V</code>,{' '}
        {t('lewat titik berat badan tekanan.', 'passing through the centroid of the pressure body.')}
      </>,
      <>
        <b>{t('Badan tekanan khayal:', 'Imaginary pressure body:')}</b>{' '}
        {t('bila air berada di bawah permukaan (permukaan menghadap ke bawah), FV mengarah ke atas dan besarnya sama dengan berat air yang', 'if the water is below the surface (the surface faces downward), FV acts upward and equals the weight of the water that')}{' '}
        <i>{t('seandainya', 'would')}</i> {t('mengisi ruang di atas permukaan sampai muka air.', 'fill the space above the surface up to the water level.')}
      </>,
      <>
        <b>{t('Busur lingkaran:', 'Circular arc:')}</b>{' '}
        {t('setiap gaya tekanan tegak lurus busur → lewat pusat O. Pintu radial memanfaatkannya: momen air terhadap poros nol, sehingga pengangkat hanya melawan berat pintu dan gesekan poros.', 'every pressure force is normal to the arc → passes through the centre O. A radial gate exploits this: the water moment about the pivot is zero, so the hoist only has to overcome the gate weight and pivot friction.')}
      </>,
    )
    tryThis.push(t('Pintu radial: naikkan H — momen thd ambang membesar cepat, momen thd pusat O tetap ≈ 0 (grafik kanan).', 'Radial gate: raise H — the moment about the sill grows quickly, while the moment about centre O stays ≈ 0 (right chart).'))
    tryThis.push(t('Kuadran cekung vs cembung dengan R dan H sama: FH sama persis, FV berbeda sebesar luas (R² − πR²/4 vs πR²/4)·b·γ.', 'Concave vs convex quadrant with the same R and H: FH is exactly the same, FV differs by the area (R² − πR²/4 vs πR²/4)·b·γ.'))
    tryThis.push(t('Kuadran menggantung: FV ke atas — badan tekanan khayal di atas permukaan.', 'Overhanging quadrant: FV acts upward — an imaginary pressure body above the surface.'))
    tryThis.push(t('Turunkan H di bawah puncak busur: hanya bagian basah yang dihitung, proyeksi tegak memendek.', 'Lower H below the top of the arc: only the wetted part counts, and the vertical projection becomes shorter.'))
  }
  return (
    <div className="notes">
      <div className="card">
        <h3>{t('Catatan konsep', 'Concept notes')}</h3>
        <ul>
          {concept.map((c, i) => (
            <li key={i}>{c}</li>
          ))}
        </ul>
      </div>
      <div className="card">
        <h3>{t('Coba ini', 'Try this')}</h3>
        <ol>
          {tryThis.map((c, i) => (
            <li key={i}>{c}</li>
          ))}
        </ol>
      </div>
    </div>
  )
}
