import { useEffect, useMemo, useRef, useState } from 'react'
import { fitCanvas } from '../../lab/draw'
import { rk4Vec, type Deriv } from '../../lab/ode'
import { drawPlot, PlotScale, type Sample } from '../../lab/plot'
import { C } from '../../lab/theme'
import { Check, Segmented, Slider } from '../../ui/controls'
import {
  DEG,
  defaults,
  initialState,
  is1dof,
  parseQuery,
  ranges,
  SETUPS,
  toPend1,
  toPend2,
  toQuery,
  type Params,
  type Setup,
} from './model'
import {
  pend1Deriv,
  pend1Energy,
  pend1Modal,
  pend2Deriv,
  pend2Energy,
  pend2Modes,
  periodLarge,
  rodInertia,
  rodLeq,
} from './physics'
import { angleFrom, drawStage, hitTest, targetView, type Layout, type View } from './stage'
import { t } from '../../i18n'

const WINDOW = 10 // detik pada grafik
const H = 1 / 2000 // langkah integrasi (s)
const SAMPLE_DT = 1 / 120
const TRAIL_S = 2.5 // detik jejak bandul ganda
const TWIN = 0.01 * DEG // gangguan awal bandul kembar

interface Readout {
  T: number | null
  A: number | null
  cycles: number
  ek: number
  ep: number
  ed: number
  e0: number
  y: number[]
  t: number
  sep: number // ganda: selisih θ₂ terhadap kembar (rad)
}

const EMPTY: Readout = { T: null, A: null, cycles: 0, ek: 0, ep: 0, ed: 0, e0: 0, y: [0, 0, 0, 0], t: 0, sep: 0 }

const f = (v: number, d = 3) => (Number.isFinite(v) ? v.toFixed(d) : '∞')
const fd = (rad: number, d = 1) => `${(rad / DEG).toFixed(d)}°`
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const round1 = (v: number) => Math.round(v * 10) / 10

interface System {
  main: Deriv
  ghost: Deriv
  energy: (y: number[]) => { ek: number; ep: number }
  iv: number // indeks kecepatan koordinat pertama
}

function makeSystem(setup: Setup, p: Params): System {
  if (is1dof(setup)) {
    const s = toPend1(setup, p)
    return { main: pend1Deriv(s), ghost: pend1Deriv({ ...s, linear: true }), energy: (y) => pend1Energy(s, y), iv: 1 }
  }
  const s = toPend2(p)
  const d = pend2Deriv(s)
  return { main: d, ghost: d, energy: (y) => pend2Energy(s, y), iv: 2 }
}

const ghostOf = (setup: Setup, y: number[]) => (setup === 'ganda' ? [y[0], y[1] + TWIN, y[2], y[3]] : [...y])

export default function PendulumRoom({ query, onQuery }: { query: string; onQuery: (q: string) => void }) {
  const init = useMemo(() => parseQuery(query), []) // eslint-disable-line react-hooks/exhaustive-deps
  const [setup, setSetup] = useState<Setup>(init.setup)
  const [p, setP] = useState<Params>(init.params)
  const [running, setRunning] = useState(true)
  const [speed, setSpeed] = useState(1)
  const [show, setShow] = useState({ linear: false, twin: true, amp: true, period: true, env: true, angles: true, trail: true })
  const [read, setRead] = useState<Readout>(EMPTY)
  const [grabbing, setGrabbing] = useState(false)

  const one = is1dof(setup)
  const sys = useMemo(() => makeSystem(setup, p), [setup, p])
  const m1 = useMemo(() => (one ? pend1Modal(toPend1(setup, p)) : null), [one, setup, p])
  const modes = useMemo(() => (one ? null : pend2Modes(toPend2(p))), [one, p])
  const rg = ranges(setup, p)

  const live = useRef({ setup, p, sys, running, speed, show, m1 })
  live.current = { setup, p, sys, running, speed, show, m1 }

  const stageRef = useRef<HTMLCanvasElement>(null)
  const plotRef = useRef<HTMLCanvasElement>(null)
  const sim = useRef({ y: initialState(init.setup, init.params), t: 0 })
  const ghost = useRef<number[]>(ghostOf(init.setup, sim.current.y))
  const hist = useRef<Sample[]>([])
  const hist2 = useRef<Sample[]>([])
  const histG = useRef<Sample[]>([])
  const trail = useRef<{ x: number; y: number }[]>([])
  const peaks = useRef<Sample[]>([])
  const env = useRef({ t0: 0, a0: Math.abs(sim.current.y[0]), e0: 0 })
  const drag = useRef<{ idx: number; off: number } | null>(null)
  const layout = useRef<Layout | null>(null)
  const view = useRef<View | null>(null)
  const plotScale = useRef(new PlotScale())

  // ---- aksi ----
  const markRelease = () => {
    const L = live.current
    const s = sim.current
    const e = L.sys.energy(s.y)
    let a0 = Math.abs(s.y[0])
    if (L.m1 && L.m1.zeta < 1) {
      const wd = L.m1.w0 * Math.sqrt(1 - L.m1.zeta ** 2)
      a0 = Math.hypot(s.y[0], (s.y[1] + L.m1.zeta * L.m1.w0 * s.y[0]) / wd)
    }
    env.current = { t0: s.t, a0, e0: e.ek + e.ep }
    peaks.current = []
    ghost.current = ghostOf(L.setup, s.y)
  }

  const clearPlot = () => {
    hist.current = []
    hist2.current = []
    histG.current = []
    trail.current = []
    peaks.current = []
    plotScale.current = new PlotScale()
  }

  const reset = (s: Setup = live.current.setup, np: Params = live.current.p) => {
    sim.current = { y: initialState(s, np), t: 0 }
    clearPlot()
    live.current = { ...live.current, setup: s, p: np, sys: makeSystem(s, np), m1: is1dof(s) ? pend1Modal(toPend1(s, np)) : null }
    markRelease()
  }

  const changeSetup = (s: Setup) => {
    const np = defaults(s)
    setSetup(s)
    setP(np)
    view.current = null
    reset(s, np)
    setRunning(true)
  }

  // parameter berubah saat berjalan: sudut awal berubah → bandul dipindah ke sudut itu dan dilepas;
  // parameter lain → keadaan (θ, ω) tetap, sistem berganti seketika.
  const prev = useRef({ setup, p })
  useEffect(() => {
    onQuery(toQuery(setup, p))
    const old = prev.current
    prev.current = { setup, p }
    if (old.setup !== setup || old.p === p) return
    if (old.p.a !== p.a || old.p.a2 !== p.a2) {
      sim.current.y = initialState(setup, p)
      setRunning(true)
    }
    markRelease()
  }, [setup, p]) // eslint-disable-line react-hooks/exhaustive-deps

  // ---- loop animasi ----
  useEffect(() => {
    let raf = 0
    let last = performance.now()
    let lastRead = 0
    let lastSample = -1
    const frame = (now: number) => {
      const L = live.current
      const dtReal = Math.max(0, Math.min((now - last) / 1000, 0.05))
      last = now
      const s = sim.current
      const ganda = L.setup === 'ganda'
      const iv = L.sys.iv
      if (L.running || drag.current) {
        let rem = dtReal * L.speed
        if (drag.current) {
          s.t += rem
          for (let i = s.y.length / 2; i < s.y.length; i++) s.y[i] = 0
          ghost.current = ghostOf(L.setup, s.y)
        } else {
          while (rem > 1e-12) {
            const h = Math.min(H, rem)
            const prevV = s.y[iv]
            s.y = rk4Vec(L.sys.main, s.y, h)
            ghost.current = rk4Vec(L.sys.ghost, ghost.current, h)
            s.t += h
            rem -= h
            if (prevV > 0 && s.y[iv] <= 0 && s.y[0] > 1e-4) peaks.current.push({ t: s.t, u: s.y[0] })
          }
        }
        if (s.t - lastSample >= SAMPLE_DT || lastSample < 0 || s.t < lastSample) {
          lastSample = s.t
          hist.current.push({ t: s.t, u: s.y[0] })
          histG.current.push({ t: s.t, u: ganda ? ghost.current[1] : ghost.current[0] })
          if (ganda) {
            hist2.current.push({ t: s.t, u: s.y[1] })
            const P = L.p
            trail.current.push({ x: P.L * Math.sin(s.y[0]) + P.L2 * Math.sin(s.y[1]), y: P.L * Math.cos(s.y[0]) + P.L2 * Math.cos(s.y[1]) })
            const maxTrail = Math.round(TRAIL_S / SAMPLE_DT)
            if (trail.current.length > maxTrail) trail.current.splice(0, trail.current.length - maxTrail)
          }
          const cut = s.t - WINDOW - 1
          if (hist.current.length > 3000 || (hist.current[0] && hist.current[0].t < cut)) {
            hist.current = hist.current.filter((x) => x.t >= cut)
            hist2.current = hist2.current.filter((x) => x.t >= cut)
            histG.current = histG.current.filter((x) => x.t >= cut)
            peaks.current = peaks.current.filter((x) => x.t >= cut - WINDOW)
          }
        }
      }

      // panggung
      const sc = stageRef.current
      if (sc) {
        const { w, h, ctx } = fitCanvas(sc)
        const tv = targetView(L.setup, w, h, L.p, s.y)
        const v = view.current
        view.current = v ? { s: v.s + (tv.s - v.s) * 0.12, py: v.py + (tv.py - v.py) * 0.12 } : tv
        layout.current = drawStage(ctx, w, h, L.setup, L.p, s.y, view.current, {
          ghost: (ganda ? L.show.twin : L.show.linear) ? ghost.current : null,
          trail: ganda && L.show.trail ? trail.current : [],
          showAngles: L.show.angles,
        })
      }
      // grafik
      const pc = plotRef.current
      if (pc) {
        const { w, h, ctx } = fitCanvas(pc)
        const m = L.m1
        const extra = ganda
          ? [
              { samples: hist2.current, color: C.green, label: 'θ₂' },
              ...(L.show.twin ? [{ samples: histG.current, color: C.orange, dash: [5, 4], label: t('θ₂ kembar', 'θ₂ twin') }] : []),
            ]
          : L.show.linear
            ? [{ samples: histG.current, color: C.orange, dash: [6, 4], label: t('model linear (sin θ ≈ θ)', 'linear model (sin θ ≈ θ)') }]
            : []
        drawPlot(
          ctx,
          w,
          h,
          hist.current,
          {
            window: WINDOW,
            tNow: s.t,
            factor: 1 / DEG,
            unit: '°',
            name: ganda ? 'θ₁, θ₂' : 'θ',
            mainLabel: ganda ? 'θ₁' : t('non-linear (sebenarnya)', 'non-linear (actual)'),
            extra,
            peaks: peaks.current,
            showAmplitude: L.show.amp,
            showPeriod: L.show.period,
            envelope:
              L.show.env && m && m.zeta > 0 && m.zeta < 1 ? { t0: env.current.t0, a0: env.current.a0, decay: m.zeta * m.w0 } : null,
          },
          plotScale.current,
        )
      }

      if (now - lastRead > 100) {
        lastRead = now
        const pk = peaks.current
        const e = L.sys.energy(s.y)
        setRead({
          T: pk.length >= 2 ? pk[pk.length - 1].t - pk[pk.length - 2].t : null,
          A: pk.length ? pk[pk.length - 1].u : null,
          cycles: Math.max(0, pk.length - 1),
          ek: e.ek,
          ep: e.ep,
          ed: Math.max(0, env.current.e0 - e.ek - e.ep),
          e0: Math.max(env.current.e0, e.ek + e.ep),
          y: [...s.y],
          t: s.t,
          sep: ganda ? Math.abs(wrap(s.y[1] - ghost.current[1])) : 0,
        })
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [])

  // ---- pointer ----
  const local = (e: React.PointerEvent) => {
    const r = (e.target as HTMLCanvasElement).getBoundingClientRect()
    return [e.clientX - r.left, e.clientY - r.top] as const
  }
  /** Titik putar untuk benda idx (ganda idx 1 berputar di massa 1). */
  const origin = (l: Layout, idx: number) => (l.setup === 'ganda' && idx === 1 ? [l.bobs[0].x, l.bobs[0].y] : [l.px, l.py])
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const l = layout.current
    if (!l) return
    const [x, y] = local(e)
    const idx = hitTest(l, x, y)
    if (idx < 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const [ox, oy] = origin(l, idx)
    drag.current = { idx, off: wrap(angleFrom(ox, oy, x, y) - sim.current.y[idx]) }
    setGrabbing(true)
  }
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const l = layout.current
    if (!l) return
    const [x, y] = local(e)
    const d = drag.current
    if (!d) {
      e.currentTarget.style.cursor = hitTest(l, x, y) >= 0 ? 'grab' : 'default'
      return
    }
    const [ox, oy] = origin(l, d.idx)
    const cur = sim.current.y[d.idx]
    const target = angleFrom(ox, oy, x, y) - d.off
    sim.current.y[d.idx] = cur + wrap(target - cur)
  }
  const onUp = () => {
    if (!drag.current) return
    drag.current = null
    setGrabbing(false)
    // sudut lepas menjadi sudut awal baru (slider ikut, Reset kembali ke sini)
    const y = sim.current.y
    const ang = (v: number) => Math.max(-179, Math.min(179, round1(wrap(v) / DEG)))
    setP((old) => (live.current.setup === 'ganda' ? { ...old, a: ang(y[0]), a2: ang(y[1]) } : { ...old, a: ang(y[0]) }))
    setRunning(true)
  }

  const set = (key: keyof Params) => (v: number) =>
    setP((old) => {
      const n = { ...old, [key]: v }
      if (key === 'L' && n.d > n.L / 2) n.d = Math.round((n.L / 2) * 1000) / 1000
      return n
    })
  const kick = () => {
    sim.current.y[one ? 1 : 2] += 1.5
    markRelease()
    setRunning(true)
  }
  const eMax = Math.max(read.e0, read.ek + read.ep + read.ed, 1e-12)

  return (
    <div className="room">
      <div className="room-bar">
        <a href="#/" className="crumb">
          ← Lobby
        </a>
        <span className="crumb-path">
          {t('Zone Getaran & Dinamika', 'Zone Vibration & Dynamics')} › <b>Room Pendulum</b>
        </span>
        <Segmented value={setup} options={SETUPS.map((s) => ({ id: s.id, label: s.label, title: s.hint }))} onChange={changeSetup} />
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
            <div className="stage-tip">
              {setup === 'ganda'
                ? t('Tarik salah satu massa ke posisi awal, lalu lepaskan.', 'Drag one of the masses to its starting position, then release.')
                : setup === 'fisik'
                  ? t('Putar batang dengan mouse/jari, lalu lepaskan.', 'Rotate the rod with the mouse/finger, then release.')
                  : t('Tarik massa ke sudut awal, lalu lepaskan.', 'Drag the mass to the initial angle, then release.')}
            </div>
            <div className="stage-live">
              <span>t = {read.t.toFixed(2)} s</span>
              {one ? (
                <>
                  <span>θ = {fd(read.y[0])}</span>
                  <span>ω = {read.y[1].toFixed(3)} rad/s</span>
                </>
              ) : (
                <>
                  <span>θ₁ = {fd(read.y[0])}</span>
                  <span>θ₂ = {fd(read.y[1])}</span>
                </>
              )}
            </div>
          </div>
          <div className="card plot-card">
            <div className="plot-head">
              <b>{t('Grafik sudut terhadap waktu', 'Angle vs time graph')}</b>
              <div className="plot-opts">
                {one ? (
                  <Check label={t('Model linear', 'Linear model')} checked={show.linear} onChange={(v) => setShow({ ...show, linear: v })} />
                ) : (
                  <Check label={t('Bandul kembar', 'Twin pendulum')} checked={show.twin} onChange={(v) => setShow({ ...show, twin: v })} />
                )}
                <Check label={t('Amplitudo', 'Amplitude')} checked={show.amp} onChange={(v) => setShow({ ...show, amp: v })} />
                <Check label={t('Periode', 'Period')} checked={show.period} onChange={(v) => setShow({ ...show, period: v })} />
                {one && <Check label={t('Selubung redaman', 'Damping envelope')} checked={show.env} onChange={(v) => setShow({ ...show, env: v })} />}
              </div>
            </div>
            <canvas ref={plotRef} className="plot" />
          </div>
        </section>

        <aside className="side-col">
          <div className="card">
            <h3>{t('Parameter', 'Parameters')}</h3>
            {setup === 'sederhana' && (
              <>
                <Slider label={t('Panjang tali', 'String length')} symbol="L" unit="m" value={p.L} {...rg.L} onChange={set('L')} />
                <Slider label={t('Massa', 'Mass')} symbol="m" unit="kg" value={p.m} {...rg.m} onChange={set('m')} />
              </>
            )}
            {setup === 'fisik' && (
              <>
                <Slider label={t('Panjang batang', 'Rod length')} symbol="L" unit="m" value={p.L} {...rg.L} onChange={set('L')} />
                <Slider
                  label={t('Jarak sendi ke titik berat', 'Pivot to centre of mass distance')}
                  symbol="d"
                  unit="m"
                  value={p.d}
                  {...rg.d}
                  onChange={set('d')}
                  hint={t(`periode minimum di d = L/√12 = ${(p.L / Math.sqrt(12)).toFixed(3)} m`, `minimum period at d = L/√12 = ${(p.L / Math.sqrt(12)).toFixed(3)} m`)}
                />
                <Slider label={t('Massa batang', 'Rod mass')} symbol="m" unit="kg" value={p.m} {...rg.m} onChange={set('m')} />
              </>
            )}
            {setup === 'ganda' && (
              <>
                <Slider label={t('Panjang tali 1', 'String length 1')} symbol="L₁" unit="m" value={p.L} {...rg.L} onChange={set('L')} />
                <Slider label={t('Panjang tali 2', 'String length 2')} symbol="L₂" unit="m" value={p.L2} {...rg.L2} onChange={set('L2')} />
                <Slider label={t('Massa 1', 'Mass 1')} symbol="m₁" unit="kg" value={p.m} {...rg.m} onChange={set('m')} />
                <Slider label={t('Massa 2', 'Mass 2')} symbol="m₂" unit="kg" value={p.m2} {...rg.m2} onChange={set('m2')} />
              </>
            )}
            <Slider
              label={t('Redaman sendi', 'Joint damping')}
              symbol="c"
              unit="N·m·s/rad"
              value={p.c}
              {...rg.c}
              onChange={set('c')}
              hint={m1 ? t(`c kritis (sudut kecil) = ${m1.cCrit.toFixed(2)} N·m·s/rad`, `critical c (small angle) = ${m1.cCrit.toFixed(2)} N·m·s/rad`) : t('peredam rotasi di sendi atas dan sendi tengah', 'rotational damper at the top and middle joints')}
            />
            <Slider label={one ? t('Sudut awal', 'Initial angle') : t('Sudut awal 1', 'Initial angle 1')} symbol={one ? 'θ₀' : 'θ₁₀'} unit="°" value={p.a} {...rg.a} onChange={set('a')} />
            {!one && <Slider label={t('Sudut awal 2', 'Initial angle 2')} symbol="θ₂₀" unit="°" value={p.a2} {...rg.a2} onChange={set('a2')} />}
            <Slider label={t('Gravitasi', 'Gravity')} symbol="g" unit="m/s²" value={p.g} {...rg.g} onChange={set('g')} hint={t('Bumi 9,81 · Bulan 1,62 · Mars 3,71', 'Earth 9.81 · Moon 1.62 · Mars 3.71')} />
            <div className="btn-row">
              {m1 && (
                <button className="btn ghost sm" onClick={() => setP({ ...p, c: Number(m1.cCrit.toFixed(3)) })}>
                  {t('c = kritis', 'c = critical')}
                </button>
              )}
              <button className="btn ghost sm" onClick={() => setP({ ...p, c: 0 })}>
                c = 0
              </button>
              <button className="btn ghost sm" onClick={() => setP(defaults(setup))}>
                {t('Bawaan', 'Default')}
              </button>
            </div>
          </div>

          <div className="card">
            <h3>{t('Kontrol', 'Controls')}</h3>
            <div className="btn-row">
              <button className="btn primary sm" onClick={() => setRunning(!running)}>
                {running ? t('❚❚ Jeda', '❚❚ Pause') : t('▶ Jalan', '▶ Run')}
              </button>
              <button className="btn ghost sm" onClick={() => reset()} title={t('Kembali ke sudut awal, grafik dikosongkan', 'Return to the initial angle and clear the graph')}>
                ⟲ Reset
              </button>
              <select className="speed" value={speed} onChange={(e) => setSpeed(Number(e.target.value))} aria-label={t('Kecepatan', 'Speed')}>
                <option value={1}>1×</option>
                <option value={0.5}>{t('0,5×', '0.5×')}</option>
                <option value={0.25}>{t('0,25×', '0.25×')}</option>
                <option value={0.1}>{t('0,1×', '0.1×')}</option>
              </select>
            </div>
            <div className="btn-row">
              {one ? (
                [5, 30, 90, 170].map((a) => (
                  <button key={a} className="btn ghost sm" onClick={() => setP({ ...p, a })} title={t(`Lepas dari ${a}°`, `Release from ${a}°`)}>
                    θ₀ = {a}°
                  </button>
                ))
              ) : (
                <>
                  {modes && (
                    <>
                      <ModeButton label={t('Mode 1', 'Mode 1')} ratio={modes.shape[0]} onSet={(a, a2) => setP({ ...p, a, a2 })} />
                      <ModeButton label={t('Mode 2', 'Mode 2')} ratio={modes.shape[1]} onSet={(a, a2) => setP({ ...p, a, a2 })} />
                    </>
                  )}
                  <button className="btn ghost sm" onClick={() => setP({ ...p, a: 110, a2: 150 })}>
                    {t('Kacau (110°, 150°)', 'Chaos (110°, 150°)')}
                  </button>
                </>
              )}
              <button className="btn ghost sm" onClick={kick} title={t('Beri kecepatan sudut awal (impuls)', 'Give an initial angular velocity (impulse)')}>
                {t('Ketuk', 'Tap')}
              </button>
            </div>
            <div className="btn-row">
              <Check label={t('Busur sudut', 'Angle arcs')} checked={show.angles} onChange={(v) => setShow({ ...show, angles: v })} />
              {one && (
                <Check
                  label={t('Tampilkan model linear (sin θ ≈ θ)', 'Show linear model (sin θ ≈ θ)')}
                  checked={show.linear}
                  onChange={(v) => setShow({ ...show, linear: v })}
                />
              )}
              {!one && <Check label={t('Jejak massa 2', 'Mass 2 trail')} checked={show.trail} onChange={(v) => setShow({ ...show, trail: v })} />}
            </div>
          </div>

          <div className="card">
            <h3>{t('Teori vs terukur', 'Theory vs measured')}</h3>
            {m1 ? <Table1 setup={setup} p={p} m1={m1} read={read} /> : modes && <Table2 modes={modes} read={read} />}
          </div>

          <div className="card">
            <h3>{t('Energi', 'Energy')}</h3>
            <Bar label={t('Kinetik', 'Kinetic')} value={read.ek} max={eMax} color="var(--navy)" />
            <Bar label={t('Potensial gravitasi (terhadap posisi terendah)', 'Gravitational potential (relative to lowest position)')} value={read.ep} max={eMax} color="var(--green)" />
            <Bar label={p.c > 0 ? t('Diserap peredam', 'Absorbed by damper') : t('Galat numerik (harus ≈ 0)', 'Numerical error (should be ≈ 0)')} value={read.ed} max={eMax} color="var(--orange)" />
          </div>
        </aside>
      </div>

      <Notes setup={setup} p={p} />
    </div>
  )
}

function ModeButton({ label, ratio, onSet }: { label: string; ratio: number; onSet: (a: number, a2: number) => void }) {
  // amplitudo kecil (≤ 10°) agar tetap linear
  const a = Math.abs(ratio) > 1 ? 10 / Math.abs(ratio) : 10
  return (
    <button
      className="btn ghost sm"
      onClick={() => onSet(round1(a), round1(a * ratio))}
      title={t(`Lepas pada bentuk mode: θ₂/θ₁ = ${ratio.toFixed(3)}`, `Release in the mode shape: θ₂/θ₁ = ${ratio.toFixed(3)}`)}
    >
      {label}
    </button>
  )
}

function Table1({ setup, p, m1, read }: { setup: Setup; p: Params; m1: ReturnType<typeof pend1Modal>; read: Readout }) {
  const amp = read.A ?? Math.abs(p.a * DEG)
  const TL = periodLarge(m1.T0, amp)
  const dev = read.T ? (read.T / m1.T0 - 1) * 100 : null
  const d = Math.min(p.d, p.L / 2)
  return (
    <table className="readout">
      <tbody>
        <tr>
          <th>{t('T₀ sudut kecil', 'T₀ small angle')}</th>
          <td>{f(m1.T0)} s</td>
          <th>{t('T terukur', 'T measured')}</th>
          <td>{read.T ? `${f(read.T)} s` : '—'}</td>
        </tr>
        <tr>
          <th>{t('T eksak di A', 'T exact at A')}</th>
          <td>{f(TL)} s</td>
          <th>{t('Selisih thd T₀', 'Diff. vs T₀')}</th>
          <td>{dev !== null ? `${dev >= 0 ? '+' : ''}${dev.toFixed(2)} %` : '—'}</td>
        </tr>
        <tr>
          <th>{t('Frekuensi f₀', 'Frequency f₀')}</th>
          <td>{f(m1.f0)} Hz</td>
          <th>{t('Amplitudo A', 'Amplitude A')}</th>
          <td>{read.A ? fd(read.A) : '—'}</td>
        </tr>
        <tr>
          <th>{t('Rasio redaman ζ', 'Damping ratio ζ')}</th>
          <td>{f(m1.zeta, 3)}</td>
          <th>{t('Siklus terhitung', 'Cycles counted')}</th>
          <td>{read.cycles}</td>
        </tr>
        {setup === 'fisik' && (
          <tr>
            <th>{t('Inersia sendi I', 'Pivot inertia I')}</th>
            <td>{f(rodInertia(p.m, p.L, d), 4)} kg·m²</td>
            <th>Leq = I/(m·d)</th>
            <td>{f(rodLeq(p.L, d))} m</td>
          </tr>
        )}
      </tbody>
    </table>
  )
}

function Table2({ modes, read }: { modes: ReturnType<typeof pend2Modes>; read: Readout }) {
  return (
    <table className="readout">
      <tbody>
        <tr>
          <th>{t('Mode 1 T₁', 'Mode 1 T₁')}</th>
          <td>{f(modes.T[0])} s</td>
          <th>{t('T terukur θ₁', 'T measured θ₁')}</th>
          <td>{read.T ? `${f(read.T)} s` : '—'}</td>
        </tr>
        <tr>
          <th>{t('Mode 2 T₂', 'Mode 2 T₂')}</th>
          <td>{f(modes.T[1])} s</td>
          <th>{t('Amplitudo θ₁', 'Amplitude θ₁')}</th>
          <td>{read.A ? fd(read.A) : '—'}</td>
        </tr>
        <tr>
          <th>{t('Bentuk θ₂/θ₁', 'Shape θ₂/θ₁')}</th>
          <td>
            {modes.shape[0].toFixed(3)} · {modes.shape[1].toFixed(3)}
          </td>
          <th>{t('Selisih kembar', 'Twin difference')}</th>
          <td>{fd(read.sep, read.sep < 1 * DEG ? 3 : 1)}</td>
        </tr>
        <tr>
          <th>{t('Energi total', 'Total energy')}</th>
          <td>{f(read.ek + read.ep)} J</td>
          <th>{t('Siklus terhitung', 'Cycles counted')}</th>
          <td>{read.cycles}</td>
        </tr>
      </tbody>
    </table>
  )
}

function Bar({ label, value, max, color }: { label: string; value: number; max: number; color: string }) {
  return (
    <div className="ebar">
      <div className="ebar-head">
        <span>{label}</span>
        <span>{value.toFixed(3)} J</span>
      </div>
      <div className="ebar-track">
        <div style={{ width: `${Math.min(100, (value / max) * 100)}%`, background: color }} />
      </div>
    </div>
  )
}

function Notes({ setup, p }: { setup: Setup; p: Params }) {
  if (setup === 'ganda') {
    const md = pend2Modes(toPend2(p))
    return (
      <div className="notes">
        <div className="card">
          <h3>{t('Catatan konsep', 'Concept notes')}</h3>
          <ul>
            <li>
              <b>{t('Dua derajat kebebasan:', 'Two degrees of freedom:')}</b>{' '}
              {t('keadaan bandul ditentukan dua sudut θ₁ dan θ₂. Persamaan geraknya (Lagrange) saling terkopel dan non-linear — tidak ada rumus periode tunggal.', 'the pendulum state is set by two angles θ₁ and θ₂. Its equations of motion (Lagrange) are coupled and non-linear — there is no single period formula.')}
            </li>
            <li>
              <b>{t('Mode normal (sudut kecil):', 'Normal modes (small angle):')}</b> {t('persamaan dilinearkan menjadi', 'the equations linearise to')} <code>M·θ̈ + K·θ = 0</code>
              {t(', sama seperti struktur MDOF. Dari det(K − ω²M) = 0 diperoleh T₁ =', ', just like an MDOF structure. From det(K − ω²M) = 0 we get T₁ =')} <b>{md.T[0].toFixed(3)} s</b>{' '}
              {t(`(θ₂/θ₁ = ${md.shape[0].toFixed(3)}, sefase) dan T₂ =`, `(θ₂/θ₁ = ${md.shape[0].toFixed(3)}, in phase) and T₂ =`)} <b>{md.T[1].toFixed(3)} s</b>{' '}
              {t(`(θ₂/θ₁ = ${md.shape[1].toFixed(3)}, berlawanan fase).`, `(θ₂/θ₁ = ${md.shape[1].toFixed(3)}, out of phase).`)}
            </li>
            <li>
              <b>Chaos:</b>{' '}
              {t('pada sudut besar gerak sangat peka terhadap kondisi awal. Bandul kembar (oranye) dimulai hanya 0,01° berbeda pada θ₂, namun setelah beberapa detik geraknya sama sekali lain — walau energi total tetap kekal.', 'at large angles the motion is extremely sensitive to initial conditions. The twin pendulum (orange) starts only 0.01° different in θ₂, yet after a few seconds its motion is completely different — even though total energy is conserved.')}
            </li>
            <li>
              {t('Jembatan ke dinamika struktur: portal geser 2 lantai juga punya 2 mode, dengan periode dan bentuk mode yang dicari dengan cara yang sama (lihat Room Shear Building, menyusul).', 'A bridge to structural dynamics: a 2-storey shear frame also has 2 modes, with period and mode shape found the same way (see Room Shear Building).')}
            </li>
          </ul>
        </div>
        <div className="card">
          <h3>{t('Coba ini', 'Try this')}</h3>
          <ol>
            <li>{t('Klik “Mode 1”: kedua massa berayun searah dengan satu periode T₁. Bandingkan T terukur dengan T₁.', 'Click “Mode 1”: both masses swing in the same direction with a single period T₁. Compare the measured T with T₁.')}</li>
            <li>{t('Klik “Mode 2”: massa berayun berlawanan arah, lebih cepat (T₂).', 'Click “Mode 2”: the masses swing in opposite directions, faster (T₂).')}</li>
            <li>{t('Lepas dengan θ₁₀ = 10°, θ₂₀ = 0°: gerak adalah campuran dua mode, grafik θ₂ terlihat “berdenyut”.', 'Release with θ₁₀ = 10°, θ₂₀ = 0°: the motion is a mix of two modes, and the θ₂ graph appears to “beat”.')}</li>
            <li>{t('Klik “Kacau”, perhatikan kapan bandul kembar mulai berpisah. Kecilkan m₂ — apa yang terjadi?', 'Click “Chaos”, watch when the twin pendulum starts to diverge. Reduce m₂ — what happens?')}</li>
            <li>{t('Beri redaman kecil (c = 0,05): energi hilang, gerak kacau berangsur menjadi ayunan mode 1.', 'Add small damping (c = 0.05): energy is lost, and the chaotic motion gradually becomes a mode 1 swing.')}</li>
          </ol>
        </div>
      </div>
    )
  }

  const fisik = setup === 'fisik'
  const sys = toPend1(setup, p)
  const md = pend1Modal(sys)
  const d = Math.min(p.d, p.L / 2)
  return (
    <div className="notes">
      <div className="card">
        <h3>{t('Catatan konsep', 'Concept notes')}</h3>
        <ul>
          <li>
            <b>{t('Persamaan gerak:', 'Equation of motion:')}</b> <code>I·θ̈ + c·θ̇ + m·g·d·sin θ = 0</code>{t('. Karena ada sin θ, persamaan ini', '. Because of the sin θ term, this equation is')} <b>non-linear</b>.
          </li>
          {fisik ? (
            <li>
              <b>{t('Bandul fisik:', 'Physical pendulum:')}</b>{' '}
              {t(`inersia terhadap sendi I = m·(L²/12 + d²) (teorema sumbu sejajar) = ${sys.I.toFixed(4)} kg·m². Untuk sudut kecil T₀ = 2π·√(I/(m·g·d)) =`, `moment of inertia about the pivot I = m·(L²/12 + d²) (parallel-axis theorem) = ${sys.I.toFixed(4)} kg·m². For small angles T₀ = 2π·√(I/(m·g·d)) =`)} <b>{md.T0.toFixed(3)} s</b>
              {t(', sama dengan bandul sederhana sepanjang Leq = I/(m·d) =', ', equal to a simple pendulum of length Leq = I/(m·d) =')} {rodLeq(p.L, d).toFixed(3)} m {t('(titik oranye = pusat osilasi).', '(orange dot = centre of oscillation).')}
            </li>
          ) : (
            <li>
              <b>{t('Sudut kecil', 'Small angle')}</b> (sin θ ≈ θ): T₀ = 2π·√(L/g) = 2π·√({p.L} / {p.g}) = <b>{md.T0.toFixed(3)} s</b>.{' '}
              {t('Massa tidak berpengaruh — massa muncul di gaya pemulih dan di inersia, lalu saling menghapus.', 'Mass has no effect — it appears in both the restoring force and the inertia, and cancels out.')}
            </li>
          )}
          <li>
            <b>{t('Sudut besar:', 'Large angle:')}</b>{' '}
            {t('periode eksak T = T₀ / AGM(1, cos(θ₀/2)) (integral eliptik lengkap), selalu lebih panjang dari T₀: +0,05% di 5°, +1,7% di 30°, +18% di 90°. Kira-kira T ≈ T₀·(1 + θ₀²/16).', 'exact period T = T₀ / AGM(1, cos(θ₀/2)) (complete elliptic integral), always longer than T₀: +0.05% at 5°, +1.7% at 30°, +18% at 90°. Roughly T ≈ T₀·(1 + θ₀²/16).')}
          </li>
          <li>
            <b>{t('Model linear', 'Linear model')}</b>{' '}
            {t('(oranye, aktifkan lewat “Tampilkan model linear”) memakai θ sebagai pengganti sin θ. Di sudut kecil keduanya berimpit; di sudut besar model linear “mendahului” karena periodenya selalu T₀.', '(orange, enable via “Show linear model”) uses θ in place of sin θ. At small angles the two coincide; at large angles the linear model “runs ahead” because its period is always T₀.')}
          </li>
          <li>
            <b>{t('Redaman sendi:', 'Joint damping:')}</b> ζ = c / (2·√(m·g·d·I)) = {md.zeta.toFixed(3)}.
          </li>
        </ul>
      </div>
      <div className="card">
        <h3>{t('Coba ini', 'Try this')}</h3>
        <ol>
          {fisik ? (
            <>
              <li>{t('Geser d dari kecil ke L/2. Periode turun lalu naik lagi — minimum di d = L/√12 ≈ 0,289·L.', 'Slide d from small to L/2. The period drops then rises again — minimum at d = L/√12 ≈ 0.289·L.')}</li>
              <li>{t('Sendi di ujung batang (d = L/2): Leq = 2L/3, jadi batang 1 m berayun seperti bandul sederhana 0,667 m.', 'Pivot at the rod end (d = L/2): Leq = 2L/3, so a 1 m rod swings like a 0.667 m simple pendulum.')}</li>
              <li>{t('Pindahkan sendi ke pusat osilasi (d baru = Leq − d): periodenya sama! (titik sendi dan pusat osilasi bisa ditukar).', 'Move the pivot to the centre of oscillation (new d = Leq − d): the period is the same! (the pivot and the centre of oscillation can be interchanged).')}</li>
            </>
          ) : (
            <>
              <li>{t('Ubah massa dari 0,1 sampai 10 kg: periode tidak berubah.', 'Change the mass from 0.1 to 10 kg: the period does not change.')}</li>
              <li>{t('Jadikan L empat kali: periode menjadi dua kali.', 'Make L four times larger: the period doubles.')}</li>
            </>
          )}
          <li>{t('Klik θ₀ = 5°, 30°, 90°, 170° bergantian dan catat “Selisih thd T₀”. Kapan anggapan sudut kecil masih wajar (< 1%)?', 'Click θ₀ = 5°, 30°, 90°, 170° in turn and note “Diff. vs T₀”. When is the small-angle assumption still reasonable (< 1%)?')}</li>
          <li>{t('Di θ₀ = 170° bandul hampir terbalik: periode lebih dari dua kali T₀ dan bentuk grafik tidak lagi sinus.', 'At θ₀ = 170° the pendulum is almost inverted: the period is more than twice T₀ and the graph is no longer sinusoidal.')}</li>
          <li>{t('Beri redaman kecil: amplitudo mengecil, dan T terukur makin mendekati T₀.', 'Add small damping: the amplitude shrinks, and the measured T gets closer to T₀.')}</li>
        </ol>
      </div>
    </div>
  )
}
