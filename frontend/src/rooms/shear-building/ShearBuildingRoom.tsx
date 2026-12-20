import { useEffect, useMemo, useRef, useState } from 'react'
import { fitCanvas } from '../../lab/draw'
import type { FState } from '../../lab/forced'
import { fromModal, measureRoof, pushShape, shapeRoof, steadyModal, steadyRel, stepModal, toModal, type Modes } from '../../lab/mdof'
import { drawPlot, PlotScale, type Sample } from '../../lab/plot'
import { C } from '../../lab/theme'
import { t } from '../../i18n'
import { Check, Segmented, Slider } from '../../ui/controls'
import { drawFreq, rAt, type FreqLayout, type Point } from './freq'
import { defaults, masses, modesOf, parseQuery, RANGES, SETUPS, stiffnesses, STORY_H, toQuery, type Params, type Setup } from './model'
import { drawModes, modeAt } from './modes'
import { drawStage, geometry, hitFloor, targetScale, type Layout } from './stage'

const WINDOW = 10
const H = 1 / 2000
const SAMPLE_DT = 1 / 120
const STEADY_TOL = 0.003
const FLOOR_COLORS = ['#c3d3d3', '#94b9bb', '#5f9c9f', '#2e7a7e']

interface Readout {
  t: number
  roof: number
  T: number | null
  A: number | null
  steady: boolean
  env: number[]
  drift: number[]
}

const EMPTY: Readout = { t: 0, roof: 0, T: null, A: null, steady: false, env: [], drift: [] }

const sysKey = (p: Params) => `${p.N}|${p.m}|${p.k}|${p.a1}|${p.mr}`

function sweepRatios(md: Modes, rMax: number) {
  const set = new Set<number>()
  for (let i = 1; i <= 40; i++) set.add(Number(((i / 40) * rMax).toFixed(3)))
  for (const wn of md.w) {
    const r = wn / md.w[0]
    for (const d of [-0.06, -0.03, -0.015, 0, 0.015, 0.03, 0.06]) set.add(Number((r * (1 + d)).toFixed(4)))
  }
  return [...set].filter((r) => r > 0.02 && r <= rMax).sort((a, b) => a - b)
}

export default function ShearBuildingRoom({ query, onQuery }: { query: string; onQuery: (q: string) => void }) {
  const init = useMemo(() => parseQuery(query), []) // eslint-disable-line react-hooks/exhaustive-deps
  const [setup, setSetup] = useState<Setup>(init.setup)
  const [p, setP] = useState<Params>(init.params)
  const [running, setRunning] = useState(true)
  const [speed, setSpeed] = useState(1)
  const [show, setShow] = useState({ floors: true, ground: true })
  const [read, setRead] = useState<Readout>(EMPTY)
  const [points, setPoints] = useState<Point[]>([])
  const [sweeping, setSweeping] = useState(false)
  const [activeMode, setActiveMode] = useState(-1)
  const [grabbing, setGrabbing] = useState(false)

  const md = useMemo(() => modesOf(p), [p.N, p.m, p.k, p.a1, p.mr]) // eslint-disable-line react-hooks/exhaustive-deps
  const ground = setup === 'tanah'
  const w = 2 * Math.PI * p.f
  const ug0 = ground ? p.ug : 0
  const r = w / md.w[0]
  const steadyAmp = useMemo(() => (ground ? steadyRel(md, p.z, w, p.ug) : null), [ground, md, p.z, w, p.ug])
  const key = sysKey(p)

  const live = useRef({ setup, p, md, running, speed, show, points, w: ground ? w : 0, ug0, steadyAmp, key, activeMode })
  live.current = { setup, p, md, running, speed, show, points, w: ground ? w : 0, ug0, steadyAmp, key, activeMode }

  const stageRef = useRef<HTMLCanvasElement>(null)
  const modesRef = useRef<HTMLCanvasElement>(null)
  const plotRef = useRef<HTMLCanvasElement>(null)
  const freqRef = useRef<HTMLCanvasElement>(null)
  const initV = init.setup === 'tanah' ? -init.params.ug * 2 * Math.PI * init.params.f : 0
  // keadaan awal: diam mutlak (setup tanah: kecepatan relatif −ug0·ω di semua lantai)
  const sim = useRef({ q: toModal(md, new Array(md.n).fill(initV)).map((v): FState => ({ u: 0, v, psi: 0 })), t: 0 })
  const hist = useRef<Sample[][]>([])
  const histG = useRef<Sample[]>([])
  const det = useRef({ y0: 0, y1: 0, amps: [] as number[], times: [] as number[], recorded: '', env: [] as number[], drift: [] as number[] })
  const view = useRef(0)
  const plotScale = useRef(new PlotScale())
  const layout = useRef<Layout | null>(null)
  const freqLayout = useRef<FreqLayout | null>(null)
  const drag = useRef<{ j: number; off: number } | null>(null)
  const prev = useRef({ md, ug0, w: ground ? w : 0 })
  const sweepToken = useRef(0)
  const animT = useRef(0)

  // ---- aksi ----
  const clearDetector = () => {
    const d = det.current
    d.amps = []
    d.times = []
    d.recorded = ''
    d.env = []
    d.drift = []
  }

  /** Mengatur keadaan fisik (u, v relatif) lalu memproyeksikannya ke koordinat modal. */
  const setPhysical = (u: number[], v: number[], psi = sim.current.q[0]?.psi ?? 0) => {
    const m = live.current.md
    const qu = toModal(m, u)
    const qv = toModal(m, v)
    sim.current.q = qu.map((x, k) => ({ u: x, v: qv[k], psi }))
    clearDetector()
  }

  const restart = (steady: boolean) => {
    const L = live.current
    const n = L.md.n
    sim.current.t = 0
    if (steady && L.setup === 'tanah') {
      sim.current.q = steadyModal(L.md, L.p.z, L.w, L.ug0, 0)
      clearDetector()
    } else {
      // diam mutlak: kecepatan relatif = −u̇g(0) = −ug0·ω
      setPhysical(new Array(n).fill(0), new Array(n).fill(-L.ug0 * L.w), 0)
    }
    hist.current = []
    histG.current = []
    plotScale.current = new PlotScale()
    setRunning(true)
  }

  const exciteMode = (k: number) => {
    const L = live.current
    const amp = (L.md.n * STORY_H) / 300
    const shp = shapeRoof(L.md, k)
    setPhysical(
      shp.map((x) => x * amp),
      new Array(L.md.n).fill(-L.ug0 * L.w * Math.cos(sim.current.q[0]?.psi ?? 0)),
    )
    setActiveMode(k)
    setRunning(true)
  }

  const pushRoof = () => {
    const L = live.current
    const n = L.md.n
    setPhysical(pushShape(stiffnesses(L.p), n - 1, (n * STORY_H) / 300), new Array(n).fill(0))
    setActiveMode(-1)
    setRunning(true)
  }

  const kickGround = () => {
    const L = live.current
    const q = sim.current.q
    const u = fromModal(L.md, q.map((x) => x.u))
    const v = fromModal(L.md, q.map((x) => x.v)).map((x) => x - 0.15)
    setPhysical(u, v)
    setActiveMode(-1)
    setRunning(true)
  }

  // parameter berubah: keadaan fisik (mutlak) kontinu, diproyeksikan ke mode baru
  const first = useRef(true)
  useEffect(() => {
    onQuery(toQuery(setup, p))
    const old = prev.current
    const wNow = ground ? w : 0
    if (!first.current) {
      const q = sim.current.q
      const psi = q[0]?.psi ?? 0
      if (old.md.n !== md.n) {
        sim.current.q = toModal(md, new Array(md.n).fill(-ug0 * wNow)).map((v) => ({ u: 0, v, psi }))
        hist.current = []
      } else {
        let u = fromModal(old.md, q.map((x) => x.u))
        let v = fromModal(old.md, q.map((x) => x.v))
        u = u.map((x) => x + (old.ug0 - ug0) * Math.sin(psi))
        v = v.map((x) => x + (old.ug0 * old.w - ug0 * wNow) * Math.cos(psi))
        const qu = toModal(md, u)
        const qv = toModal(md, v)
        sim.current.q = qu.map((x, k) => ({ u: x, v: qv[k], psi }))
      }
      clearDetector()
    }
    first.current = false
    prev.current = { md, ug0, w: wNow }
  }, [setup, p]) // eslint-disable-line react-hooks/exhaustive-deps

  // setup berganti → mulai dari diam
  const firstSetup = useRef(true)
  useEffect(() => {
    if (firstSetup.current) {
      firstSetup.current = false
      return
    }
    restart(false)
    setPoints([])
    setActiveMode(-1)
    view.current = 0
  }, [setup]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    sweepToken.current++
    setSweeping(false)
  }, [p.z, setup, key])

  const sweep = () => {
    const token = ++sweepToken.current
    const z = p.z
    const mdl = md
    const k = key
    const rMax = freqLayout.current?.rMax ?? 3
    const list = sweepRatios(mdl, rMax)
    setSweeping(true)
    let i = 0
    const next = () => {
      if (token !== sweepToken.current) return
      const t0 = performance.now()
      const batch: Point[] = []
      while (i < list.length && performance.now() - t0 < 25) {
        const a = measureRoof(mdl, z, list[i] * mdl.w[0], 1)
        if (a !== null) batch.push({ r: list[i], ratio: a, zeta: z, key: k })
        i++
      }
      if (batch.length) setPoints((old) => mergePoints(old, batch))
      if (i < list.length) setTimeout(next, 0)
      else setSweeping(false)
    }
    setTimeout(next, 0)
  }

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
      const mdl = L.md
      const n = mdl.n
      const d = det.current
      const roofOf = (q: FState[]) => q.reduce((acc, x, k) => acc + mdl.phi[k][n - 1] * x.u, 0)
      if (L.running && !drag.current) {
        let rem = dtReal * L.speed
        animT.current += rem
        while (rem > 1e-12) {
          const h = Math.min(H, rem)
          const tPrev = s.t
          s.q = stepModal(mdl, L.p.z, s.q, L.w, L.ug0, h)
          s.t += h
          rem -= h
          const y2 = roofOf(s.q)
          if (d.y1 > d.y0 && d.y1 >= y2 && d.y1 > 1e-7) {
            d.amps.push(d.y1)
            d.times.push(tPrev)
            if (d.amps.length > 8) {
              d.amps.shift()
              d.times.shift()
            }
          }
          d.y0 = d.y1
          d.y1 = y2
          // selubung simpangan & drift
          const u = fromModal(mdl, s.q.map((x) => x.u))
          for (let j = 0; j < n; j++) {
            d.env[j] = Math.max(d.env[j] ?? 0, Math.abs(u[j]))
            d.drift[j] = Math.max(d.drift[j] ?? 0, Math.abs(u[j] - (j ? u[j - 1] : 0)))
          }
        }
        if (s.t - lastSample >= SAMPLE_DT || lastSample < 0 || s.t < lastSample) {
          const u = fromModal(mdl, s.q.map((x) => x.u))
          for (let j = 0; j < n; j++) {
            if (!hist.current[j]) hist.current[j] = []
            hist.current[j].push({ t: s.t, u: u[j] })
          }
          hist.current.length = n
          histG.current.push({ t: s.t, u: L.ug0 * Math.sin(s.q[0]?.psi ?? 0) })
          lastSample = s.t
          const cut = s.t - WINDOW - 1
          if (histG.current[0] && histG.current[0].t < cut) {
            hist.current = hist.current.map((a) => a.filter((x) => x.t >= cut))
            histG.current = histG.current.filter((x) => x.t >= cut)
          }
        }
      }

      // status tunak (setup tanah) + catat titik
      const a = d.amps
      const k = a.length
      const steady = k >= 4 && [a[k - 2], a[k - 3], a[k - 4]].every((b) => Math.abs(a[k - 1] - b) <= STEADY_TOL * a[k - 1])
      if (steady && L.setup === 'tanah' && L.ug0 > 0 && L.p.z > 0) {
        const rr = L.w / mdl.w[0]
        const kk = `${rr.toFixed(4)}|${L.p.z}|${L.key}`
        if (d.recorded !== kk) {
          d.recorded = kk
          setPoints((old) => mergePoints(old, [{ r: rr, ratio: a[k - 1] / L.ug0, zeta: L.p.z, key: L.key }]))
        }
      }

      const u = fromModal(mdl, s.q.map((x) => x.u))
      const ugNow = L.ug0 * Math.sin(s.q[0]?.psi ?? 0)
      // panggung
      const sc = stageRef.current
      if (sc) {
        const { w: cw, h: ch, ctx } = fitCanvas(sc)
        const g = geometry(cw, ch, n)
        if (!drag.current) {
          let amp = Math.max(...u.map(Math.abs), ...(d.env.length ? d.env : [0]), L.ug0, (n * STORY_H) / 2000)
          if (L.steadyAmp && L.p.z > 0) amp = Math.max(amp, ...L.steadyAmp.filter(Number.isFinite))
          const target = targetScale(g.bw, amp)
          view.current = view.current === 0 || target < view.current ? target : view.current + (target - view.current) * 0.02
        }
        layout.current = drawStage(ctx, cw, ch, {
          setup: L.setup,
          u,
          ug: ugNow,
          scale: view.current,
          env: u.map((_, j) => d.env[j] ?? 0),
          steady: L.steadyAmp && L.p.z > 0 ? L.steadyAmp : null,
          active: drag.current ? drag.current.j : -1,
        })
      }
      // panel mode
      const mc = modesRef.current
      if (mc) {
        const { w: cw, h: ch, ctx } = fitCanvas(mc)
        drawModes(ctx, cw, ch, mdl, animT.current, L.activeMode)
      }
      // grafik waktu
      const pc = plotRef.current
      if (pc && hist.current[n - 1]) {
        const { w: cw, h: ch, ctx } = fitCanvas(pc)
        const extra: { samples: Sample[]; color: string; dash?: number[]; label: string }[] = []
        if (L.show.floors)
          for (let j = n - 2; j >= 0; j--) extra.push({ samples: hist.current[j] ?? [], color: FLOOR_COLORS[j % 4], label: t(`lt ${j + 1}`, `fl ${j + 1}`) })
        if (L.setup === 'tanah' && L.show.ground) extra.push({ samples: histG.current, color: C.orange, dash: [6, 4], label: 'ug' })
        drawPlot(
          ctx,
          cw,
          ch,
          hist.current[n - 1],
          {
            window: WINDOW,
            tNow: s.t,
            factor: 100,
            unit: 'cm',
            name: 'u',
            mainLabel: t('atap', 'roof'),
            peaks: [],
            showAmplitude: false,
            showPeriod: false,
            envelope: null,
            extra,
          },
          plotScale.current,
        )
      }
      // grafik respons frekuensi
      const fc = freqRef.current
      if (fc && L.setup === 'tanah') {
        const { w: cw, h: ch, ctx } = fitCanvas(fc)
        freqLayout.current = drawFreq(ctx, cw, ch, mdl, L.p.z, L.w / mdl.w[0], L.points, L.key)
      }

      if (now - lastRead > 120) {
        lastRead = now
        setRead({
          t: s.t,
          roof: u[n - 1],
          T: k >= 2 ? d.times[k - 1] - d.times[k - 2] : null,
          A: k ? a[k - 1] : null,
          steady,
          env: u.map((_, j) => d.env[j] ?? 0),
          drift: u.map((_, j) => d.drift[j] ?? 0),
        })
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      sweepToken.current++
    }
  }, [])

  // ---- pointer: tarik lantai ----
  const local = (e: React.PointerEvent) => {
    const rc = (e.target as HTMLCanvasElement).getBoundingClientRect()
    return [e.clientX - rc.left, e.clientY - rc.top] as const
  }
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const l = layout.current
    if (!l) return
    const [x, y] = local(e)
    const j = hitFloor(l, x, y)
    if (j < 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { j, off: x - l.floorX[j] }
    setGrabbing(true)
    setActiveMode(-1)
  }
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const l = layout.current
    if (!l) return
    const [x, y] = local(e)
    const dr = drag.current
    if (!dr) {
      e.currentTarget.style.cursor = hitFloor(l, x, y) >= 0 ? 'grab' : 'default'
      return
    }
    const L = live.current
    const ugNow = L.ug0 * Math.sin(sim.current.q[0]?.psi ?? 0)
    const lim = (L.md.n * STORY_H) / 50
    const dj = Math.max(-lim, Math.min(lim, (x - dr.off - l.cx) / l.scale - ugNow))
    const u = pushShape(stiffnesses(L.p), dr.j, dj)
    setPhysical(u, new Array(L.md.n).fill(0))
  }
  const onUp = () => {
    if (!drag.current) return
    drag.current = null
    setGrabbing(false)
    clearDetector()
    setRunning(true)
  }

  const setFreqFromPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const l = freqLayout.current
    if (!l) return
    const rc = e.currentTarget.getBoundingClientRect()
    const rr = rAt(l, e.clientX - rc.left)
    const fHz = Math.min(RANGES.f.max, Math.max(RANGES.f.min, Math.round(((rr * md.w[0]) / (2 * Math.PI)) * 100) / 100))
    setP((old) => (old.f === fHz ? old : { ...old, f: fHz }))
  }
  const freqDrag = useRef(false)

  const set = (k: keyof Params) => (v: number) => setP((old) => ({ ...old, [k]: v }))
  const mTot = masses(p).reduce((s, x) => s + x, 0)
  const n = md.n
  const k1 = stiffnesses(p)[0]
  const fmtCm = (v: number) => `${(v * 100).toFixed(2)} cm`
  const maxDrift = read.drift.length ? Math.max(...read.drift) : 0
  const maxDriftJ = read.drift.indexOf(maxDrift)
  const setF = (fHz: number) => setP({ ...p, f: Math.min(RANGES.f.max, Math.max(RANGES.f.min, Math.round(fHz * 100) / 100)) })

  return (
    <div className="room">
      <div className="room-bar">
        <a href="#/" className="crumb">
          ← Lobby
        </a>
        <span className="crumb-path">
          {t('Zone Getaran & Dinamika', 'Zone Vibration & Dynamics')} › <b>Room Shear Building</b>
        </span>
        <Segmented value={setup} options={SETUPS.map((s) => ({ id: s.id, label: s.label, title: s.hint }))} onChange={setSetup} />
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
              style={{ height: 440 }}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
            />
            <div className="stage-tip wide-only">{t('Tarik pelat lantai ke samping lalu lepaskan.', 'Drag a floor slab sideways, then release.')}</div>
            <div className="stage-live">
              <span>t = {read.t.toFixed(2)} s</span>
              <span>{t('u atap', 'u roof')} = {fmtCm(read.roof)}</span>
              {ground && <span style={{ color: read.steady ? 'var(--green)' : 'var(--orange)' }}>{read.steady ? t('tunak ✓', 'steady ✓') : t('transien…', 'transient…')}</span>}
            </div>
          </div>
          <div className="card plot-card">
            <div className="plot-head">
              <b>{t('Mode getar — klik untuk menggetarkan satu mode', 'Vibration modes — click to excite one mode')}</b>
              <small style={{ color: 'var(--mute)' }}>{t('animasi diperlambat, rasio frekuensi dipertahankan', 'animation slowed down, frequency ratios preserved')}</small>
            </div>
            <canvas
              ref={modesRef}
              className="plot"
              style={{ height: 190, cursor: 'pointer' }}
              onClick={(e) => {
                const rc = e.currentTarget.getBoundingClientRect()
                exciteMode(modeAt(rc.width, n, e.clientX - rc.left))
              }}
            />
          </div>
          <div className="card plot-card">
            <div className="plot-head">
              <b>{t('Simpangan relatif terhadap waktu', 'Relative displacement vs time')}</b>
              <div className="plot-opts">
                <Check label={t('Lantai bawah', 'Lower floors')} checked={show.floors} onChange={(v) => setShow({ ...show, floors: v })} />
                {ground && <Check label={t('Gerak tanah', 'Ground motion')} checked={show.ground} onChange={(v) => setShow({ ...show, ground: v })} />}
              </div>
            </div>
            <canvas ref={plotRef} className="plot" />
          </div>
          {ground && (
            <div className="card plot-card">
              <div className="plot-head">
                <b>{t('Respons frekuensi — amplitudo tunak u₀/ug₀ tiap lantai', 'Frequency response — steady-state amplitude u₀/ug₀ of each floor')}</b>
                <small style={{ color: 'var(--mute)' }}>{t('geser untuk memilih ω', 'drag to choose ω')}</small>
              </div>
              <canvas
                ref={freqRef}
                className="plot"
                style={{ height: 300, cursor: 'ew-resize', touchAction: 'none' }}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId)
                  freqDrag.current = true
                  setFreqFromPointer(e)
                }}
                onPointerMove={(e) => freqDrag.current && setFreqFromPointer(e)}
                onPointerUp={() => (freqDrag.current = false)}
                onPointerCancel={() => (freqDrag.current = false)}
              />
            </div>
          )}
        </section>

        <aside className="side-col">
          <div className="card">
            <h3>{t('Gedung', 'Building')}</h3>
            <Slider label={t('Jumlah lantai', 'Number of floors')} symbol="N" unit="" value={p.N} {...RANGES.N} onChange={set('N')} />
            <Slider label={t('Massa per lantai', 'Mass per floor')} symbol="m" unit="ton" value={p.m} {...RANGES.m} onChange={set('m')} />
            <Slider label={t('Kekakuan tingkat', 'Storey stiffness')} symbol="k" unit="kN/m" value={p.k} {...RANGES.k} onChange={set('k')} hint={t('k = Σ 12EI/h³ kolom satu tingkat', 'k = Σ 12EI/h³ of the columns in one storey')} />
            <Slider
              label={t('Kekakuan tingkat dasar', 'Ground storey stiffness')}
              symbol="k₁/k"
              unit=""
              value={p.a1}
              {...RANGES.a1}
              onChange={set('a1')}
              hint={p.a1 < 0.7 ? t('lantai lunak (soft story)!', 'soft storey!') : undefined}
            />
            <Slider label={t('Massa atap', 'Roof mass')} symbol="m_atap/m" unit="" value={p.mr} {...RANGES.mr} onChange={set('mr')} />
            <Slider label={t('Rasio redaman', 'Damping ratio')} symbol="ζ" unit="" value={p.z} {...RANGES.z} onChange={set('z')} hint={t('sama untuk semua mode (redaman klasik)', 'same for all modes (classical damping)')} />
            <div className="btn-row">
              <button className="btn ghost sm" onClick={() => setP({ ...p, a1: 0.3 })}>
                {t('Lantai lunak', 'Soft storey')}
              </button>
              <button className="btn ghost sm" onClick={() => setP({ ...defaults(), f: p.f, ug: p.ug })}>
                {t('Bawaan', 'Default')}
              </button>
            </div>
          </div>

          {ground ? (
            <div className="card">
              <h3>{t('Gerak tanah', 'Ground motion')}</h3>
              <Slider label={t('Frekuensi', 'Frequency')} symbol="f" unit="Hz" value={p.f} {...RANGES.f} onChange={set('f')} hint={`ω/ω₁ = ${r.toFixed(3)}`} />
              <Slider
                label={t('Amplitudo tanah', 'Ground amplitude')}
                symbol="ug₀"
                unit="cm"
                value={Number((p.ug * 100).toFixed(1))}
                min={RANGES.ug.min * 100}
                max={RANGES.ug.max * 100}
                step={RANGES.ug.step * 100}
                onChange={(v) => setP({ ...p, ug: v / 100 })}
              />
              <div className="btn-row">
                {md.w.map((wn, k) => (
                  <button key={k} className="btn ghost sm" onClick={() => setF(wn / (2 * Math.PI))} title={t(`Resonansi mode ${k + 1}`, `Resonance of mode ${k + 1}`)}>
                    f = f{k + 1}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="card">
              <h3>{t('Getarkan', 'Excite')}</h3>
              <div className="btn-row">
                {md.w.map((_, k) => (
                  <button key={k} className={`btn sm ${activeMode === k ? 'primary' : 'ghost'}`} onClick={() => exciteMode(k)}>
                    {t('Mode', 'Mode')} {k + 1}
                  </button>
                ))}
              </div>
              <div className="btn-row">
                <button className="btn ghost sm" onClick={pushRoof} title={t('Lendutan statis akibat gaya lateral di atap, lalu dilepas', 'Static deflection from a lateral force at the roof, then released')}>
                  {t('Dorong atap', 'Push roof')}
                </button>
                <button className="btn ghost sm" onClick={kickGround} title={t('Tanah tersentak (impuls kecepatan): semua mode ikut bergetar', 'Ground jerk (velocity impulse): all modes vibrate')}>
                  {t('Sentak tanah', 'Jerk ground')}
                </button>
              </div>
            </div>
          )}

          <div className="card">
            <h3>{t('Kontrol', 'Controls')}</h3>
            <div className="btn-row">
              <button className="btn primary sm" onClick={() => setRunning(!running)}>
                {running ? t('❚❚ Jeda', '❚❚ Pause') : t('▶ Jalan', '▶ Run')}
              </button>
              <button className="btn ghost sm" onClick={() => restart(false)}>
                {t('⟲ Dari diam', '⟲ From rest')}
              </button>
              {ground && (
                <button className="btn ghost sm" onClick={() => restart(true)} title={t('Langsung pada keadaan tunak', 'Start directly in steady state')}>
                  {t('Mulai tunak', 'Start steady')}
                </button>
              )}
              <select className="speed" value={speed} onChange={(e) => setSpeed(Number(e.target.value))} aria-label={t('Kecepatan', 'Speed')}>
                <option value={1}>1×</option>
                <option value={0.5}>{t('0,5×', '0.5×')}</option>
                <option value={0.25}>{t('0,25×', '0.25×')}</option>
                <option value={0.1}>{t('0,1×', '0.1×')}</option>
              </select>
            </div>
            {ground && (
              <div className="btn-row">
                <button className="btn ghost sm" disabled={sweeping || p.z === 0} onClick={sweep} title={t('Simulasikan banyak ω sampai tunak dan plot amplitudo atap', 'Simulate many ω values until steady state and plot the roof amplitude')}>
                  {sweeping ? t('Menyapu…', 'Sweeping…') : t('Sapu frekuensi', 'Sweep frequency')}
                </button>
                <button className="btn ghost sm" onClick={() => setPoints([])} disabled={!points.length}>
                  {t('Hapus titik', 'Clear points')} ({points.length})
                </button>
              </div>
            )}
          </div>

          <div className="card">
            <h3>{t('Mode getar (teori)', 'Vibration modes (theory)')}</h3>
            <table className="readout">
              <tbody>
                <tr>
                  <th>Mode</th>
                  <th>T (s)</th>
                  <th>f (Hz)</th>
                  <th>{t('Γ·φ atap', 'Γ·φ roof')}</th>
                  <th>Mₑ</th>
                </tr>
                {md.w.map((wn, k) => (
                  <tr key={k}>
                    <th>{k + 1}</th>
                    <td>{md.T[k].toFixed(3)}</td>
                    <td>{(wn / (2 * Math.PI)).toFixed(2)}</td>
                    <td>{(md.gamma[k] * md.phi[k][n - 1]).toFixed(3)}</td>
                    <td>{((md.meff[k] / mTot) * 100).toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="slider-hint" style={{ marginTop: 6 }}>
              {t('Bentuk mode (atap = 1):', 'Mode shape (roof = 1):')}{' '}
              {md.w.map((_, k) => (
                <span key={k}>
                  <b>φ{k + 1}</b> = [{shapeRoof(md, k).map((v) => v.toFixed(2)).join(', ')}]{k < n - 1 ? ' · ' : ''}
                </span>
              ))}
            </p>
          </div>

          <div className="card">
            <h3>{t('Terukur', 'Measured')}</h3>
            <table className="readout">
              <tbody>
                <tr>
                  <th>{t('T atap terukur', 'Measured roof T')}</th>
                  <td>{read.T ? `${read.T.toFixed(3)} s` : '—'}</td>
                  <th>{ground ? t('u₀ atap terukur', 'Measured roof u₀') : t('Puncak atap', 'Roof peak')}</th>
                  <td>{read.A !== null ? fmtCm(read.A) : '—'}</td>
                </tr>
                {ground && steadyAmp && (
                  <tr>
                    <th>{t('u₀ atap teori', 'Theoretical roof u₀')}</th>
                    <td>{Number.isFinite(steadyAmp[n - 1]) ? fmtCm(steadyAmp[n - 1]) : '∞'}</td>
                    <th>{t('Rasio u₀/ug₀', 'Ratio u₀/ug₀')}</th>
                    <td>{read.A !== null ? (read.A / p.ug).toFixed(2) : '—'}</td>
                  </tr>
                )}
                <tr>
                  <th>{t('Drift maks', 'Max drift')}</th>
                  <td>
                    {maxDriftJ >= 0 ? `${((maxDrift / STORY_H) * 100).toFixed(2)}%` : '—'} <small>{maxDriftJ >= 0 ? t(t(`tingkat ${maxDriftJ + 1}`, `storey ${maxDriftJ + 1}`), `storey ${maxDriftJ + 1}`) : ''}</small>
                  </td>
                  <th>{t('Geser dasar maks', 'Max base shear')}</th>
                  <td>{read.drift.length ? `${((k1 * read.drift[0]) / 1000).toFixed(1)} kN` : '—'}</td>
                </tr>
              </tbody>
            </table>
            <p className="slider-hint" style={{ marginTop: 6 }}>
              {t('Drift = selisih simpangan dua lantai berurutan / tinggi tingkat', 'Drift = difference in displacement of two consecutive floors / storey height')} ({STORY_H} m). {t('Selubung maks direset setiap parameter berubah.', 'The max envelope resets whenever a parameter changes.')}
            </p>
          </div>
        </aside>
      </div>

      <Notes p={p} md={md} ground={ground} />
    </div>
  )
}

function mergePoints(old: Point[], add: Point[]) {
  const out = old.filter((o) => !add.some((a) => Math.abs(a.r - o.r) < 0.003 && a.zeta === o.zeta && a.key === o.key))
  return [...out, ...add].slice(-500)
}

function Notes({ p, md, ground }: { p: Params; md: Modes; ground: boolean }) {
  const n = md.n
  const mTot = md.ms.reduce((a, b) => a + b, 0)
  const m1 = (md.meff[0] / mTot) * 100
  return (
    <div className="notes">
      <div className="card">
        <h3>{t('Catatan konsep', 'Concept notes')}</h3>
        <ul>
          <li>
            <b>{t('Bangunan geser:', 'Shear building:')}</b>{t(' pelat lantai dianggap kaku dan memusatkan massa; kolom hanya melentur (ujung jepit) sehingga tiap tingkat berperilaku seperti pegas geser k. Persamaan gerak: ', ' floor slabs are assumed rigid and lump the mass; columns only bend (fixed ends) so each storey behaves like a shear spring k. Equation of motion: ')}<code>M·ü + C·u̇ + K·u = −M·1·üg</code>{t(', dengan K tridiagonal.', ', with K tridiagonal.')}
          </li>
          <li>
            <b>{t('Mode getar:', 'Vibration modes:')}</b> {t(`solusi K·φ = ω²·M·φ memberi ${n} frekuensi alami dan bentuk mode. Mode n punya n − 1 titik balik arah (simpul). Gedung yang digetarkan tepat dalam satu bentuk mode bergetar selamanya dalam bentuk itu, pada periode Tn-nya.`, `the solution of K·φ = ω²·M·φ gives ${n} natural frequencies and mode shapes. Mode n has n − 1 sign changes (nodes). A building excited exactly in one mode shape vibrates forever in that shape, at its period Tn.`)}
          </li>
          <li>
            <b>{t('Superposisi modal:', 'Modal superposition:')}</b>{t(' gerakan apa pun = jumlah mode, u = Σ φn·qn(t); tiap qn adalah SDOF tersendiri (Room Spring/Resonance).', ' any motion = a sum of modes, u = Σ φn·qn(t); each qn is its own SDOF system (Room Spring/Resonance).')}
          </li>
          <li>
            <b>{t('Massa efektif', 'Effective mass')}</b> {t(`Mₑ = Γn² menunjukkan porsi massa yang “ikut” di tiap mode akibat gerak tanah. Di sini mode 1 = ${m1.toFixed(1)}%. SNI 1726 meminta jumlah ragam ≥ 90% massa.`, `Mₑ = Γn² shows the portion of mass that “participates” in each mode under ground motion. Here mode 1 = ${m1.toFixed(1)}%. SNI 1726 requires the number of modes to capture ≥ 90% of the mass.`)}
          </li>
          {ground && (
            <li>
              <b>{t('Gerak tanah harmonik:', 'Harmonic ground motion:')}</b>{t(' resonansi terjadi di setiap ωn; puncak pada mode tinggi lebih kecil karena Γn dan Mₑ-nya kecil.', ' resonance occurs at every ωn; peaks at higher modes are smaller because their Γn and Mₑ are small.')}
            </li>
          )}
        </ul>
      </div>
      <div className="card">
        <h3>{t('Coba ini', 'Try this')}</h3>
        <ol>
          <li>{t('Klik Mode 2 di panel mode: lantai atas dan bawah bergerak berlawanan. T terukur di atap = T₂ teori.', 'Click Mode 2 in the mode panel: the upper and lower floors move in opposite directions. The measured roof T = theoretical T₂.')}</li>
          <li>{t('Tarik pelat atap lalu lepas: gerakan didominasi mode 1, dengan “riak” kecil dari mode lain.', 'Drag the roof slab and release: the motion is dominated by mode 1, with small “ripples” from other modes.')}</li>
          <li>{t('Klik “Lantai lunak” (k₁ = 0,3k): mode 1 terpusat di tingkat dasar, drift tingkat 1 melonjak — mekanisme runtuh soft story.', 'Click “Soft storey” (k₁ = 0.3k): mode 1 concentrates in the ground storey and the storey 1 drift jumps — the soft-storey collapse mechanism.')}</li>
          <li>{t('Tambah jumlah lantai: T₁ naik kira-kira sebanding N (rumus praktis T ≈ 0,1·N detik untuk rangka momen).', 'Add floors: T₁ increases roughly in proportion to N (rule of thumb T ≈ 0.1·N seconds for moment frames).')}</li>
          {ground ? (
            <>
              <li>{t('Klik “f = f1”, lalu “f = f2”: bentuk selubung (profil kanan) berubah mengikuti bentuk mode yang beresonansi.', 'Click “f = f1”, then “f = f2”: the envelope shape (right profile) changes to follow the resonating mode shape.')}</li>
              <li>{t(`“Sapu frekuensi”: titik hijau hasil simulasi jatuh di kurva atap, dengan ${n} puncak resonansi.`, `“Sweep frequency”: the green simulation points fall on the roof curve, with ${n} resonance peaks.`)}</li>
            </>
          ) : (
            <li>{t('Atur ζ = 0 dan getarkan Mode 1: energi tidak pernah pindah ke mode lain (ortogonalitas mode).', 'Set ζ = 0 and excite Mode 1: energy never transfers to other modes (mode orthogonality).')}</li>
          )}
          {p.mr < 0.5 && <li>{t('Massa atap kecil (seperti menara/penthouse ringan): perhatikan efek cambuk (whiplash) di mode tinggi.', 'Small roof mass (like a light tower/penthouse): note the whiplash effect in higher modes.')}</li>}
        </ol>
      </div>
    </div>
  )
}
