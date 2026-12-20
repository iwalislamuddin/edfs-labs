import { useEffect, useMemo, useRef, useState } from 'react'
import { fitCanvas } from '../../lab/draw'
import { drawPlot, PlotScale, type Sample } from '../../lab/plot'
import { C } from '../../lab/theme'
import { Segmented, Slider } from '../../ui/controls'
import { defaults, FNDS, foundationOf, machineOf, parseQuery, RANGES, RPM_MAX, SCALES, SETUPS, severity, snapScale, toQuery, type FndKind, type Params, type Setup } from './model'
import { forceHarmonics, rpmToW, wToRpm } from './physics'
import { drawResponse, rpmAt, type RespLayout } from './response'
import { bearing, machineForces, modes3, step3, steady3, steadyState3, type Mode3, type State3 } from './rocking'
import { drawStage, targetScale } from './stage'
import { lang, t } from '../../i18n'

const H = 1 / 4000
const V_LIM = 6.3e-3 // m/s, batas indikatif "dapat diterima"
const ORBIT_N = 96

/** Warna pita per jenis mode: [isi grafik, busur takometer]. */
const MODE_COLOR: Record<Mode3['kind'], { fill: string; arc: string; line: string }> = {
  vertikal: { fill: 'rgba(181,69,47,0.08)', arc: 'rgba(181,69,47,0.75)', line: '#b5452f' },
  'geser–rocking 1': { fill: 'rgba(102,20,101,0.08)', arc: 'rgba(102,20,101,0.7)', line: '#661465' },
  'geser–rocking 2': { fill: 'rgba(31,111,139,0.08)', arc: 'rgba(31,111,139,0.7)', line: '#1f6f8b' },
}

interface Readout {
  rpm: number
  t: number
  hx: number | null
  hz: number | null
}

interface Trace {
  hx: { rpm: number; amp: number }[]
  hz: { rpm: number; amp: number }[]
}

export default function MachineRoom({ query, onQuery }: { query: string; onQuery: (q: string) => void }) {
  const init = useMemo(() => parseQuery(query), []) // eslint-disable-line react-hooks/exhaustive-deps
  const [setup, setSetup] = useState<Setup>(init.setup)
  const [p, setP] = useState<Params>(init.params)
  const [motorOn, setMotorOn] = useState(false)
  const [running, setRunning] = useState(true)
  const [speed, setSpeed] = useState(0.1)
  const [read, setRead] = useState<Readout>({ rpm: 0, t: 0, hx: null, hz: null })

  const tanah = p.fd === 'tanah'
  /** Nama mode: pada pondasi meja gerak lateral disebut sway. */
  const mName = (k: Mode3['kind']) => (k === 'vertikal' ? t('vertikal', 'vertical') : tanah ? t(k, k.replace('geser', 'shear')) : k.replace('geser', 'sway'))
  const mach = useMemo(() => machineOf(setup, p), [setup, p])
  const sys = useMemo(() => foundationOf(p), [p])
  const modes = useMemo<Mode3[]>(() => modes3(sys), [sys])
  const rpmMax = RPM_MAX[setup]
  const target = motorOn ? p.rpm : 0
  const bands = modes.map((m) => ({ rpm: wToRpm(m.w), color: MODE_COLOR[m.kind].fill, arc: MODE_COLOR[m.kind].arc, label: `${mName(m.kind)} ${Math.round(wToRpm(m.w))} rpm` }))
  // harmonik kedua mesin torak hanya vertikal → memicu mode vertikal, dan rocking bila poros tidak di tengah
  const bands2 =
    setup === 'torak'
      ? modes
          .filter((m) => m.kind === 'vertikal' || Math.abs(p.ex) > 1e-9)
          .map((m) => ({ rpm: wToRpm(m.w) / 2, color: 'rgba(237,141,59,0.10)', arc: 'rgba(237,141,59,0.6)', label: t(`2ω = ω ${mName(m.kind)}`, `2ω = ω ${mName(m.kind)}`) }))
      : []

  // kurva teori di-cache: 400 titik rpm, dihitung ulang hanya bila parameter berubah
  const table = useMemo(() => {
    const n = 400
    const hx: number[] = []
    const hz: number[] = []
    for (let i = 0; i <= n; i++) {
      const st = steady3(sys, mach, rpmToW((i / n) * rpmMax))
      hx.push(st.hx)
      hz.push(st.hz)
    }
    const look = (arr: number[]) => (rpm: number) => {
      const x = Math.min(n, Math.max(0, (rpm / rpmMax) * n))
      const i = Math.min(n - 1, Math.floor(x))
      return arr[i] + (arr[i + 1] - arr[i]) * (x - i)
    }
    return { hx: look(hx), hz: look(hz) }
  }, [sys, mach, rpmMax])

  const live = useRef({ setup, p, mach, sys, target, running, speed, rpmMax, bands, bands2, tanah, table })
  live.current = { setup, p, mach, sys, target, running, speed, rpmMax, bands, bands2, tanah, table }

  const stageRef = useRef<HTMLCanvasElement>(null)
  const plotRef = useRef<HTMLCanvasElement>(null)
  const respRef = useRef<HTMLCanvasElement>(null)
  const sim = useRef<State3 & { t: number }>({ q: [0, 0, 0], v: [0, 0, 0], th: 0, w: 0, t: 0 })
  const hist = useRef<Sample[]>([])
  const histX = useRef<Sample[]>([])
  const histF = useRef<Sample[]>([])
  const trace = useRef<Trace>({ hx: [], hz: [] })
  const rev = useRef({ hx: 0, hz: 0, last: 0 })
  const orbit = useRef<[number, number][]>([])
  const orbitTh = useRef(0)
  const view = useRef(0)
  const plotScale = useRef(new PlotScale())
  const respLayout = useRef<RespLayout | null>(null)

  useEffect(() => onQuery(toQuery(setup, p)), [setup, p]) // eslint-disable-line react-hooks/exhaustive-deps
  // jenis pondasi berganti → keadaan lama tidak berlaku
  useEffect(() => {
    sim.current = { ...sim.current, q: [0, 0, 0], v: [0, 0, 0] }
    trace.current = { hx: [], hz: [] }
    orbit.current = []
    view.current = 0
  }, [p.fd])

  const clearTrace = () => {
    trace.current = { hx: [], hz: [] }
    orbit.current = []
  }

  const changeSetup = (s: Setup) => {
    setSetup(s)
    setP({ ...defaults(s), fd: p.fd, sk: p.sk })
    setMotorOn(false)
    sim.current = { q: [0, 0, 0], v: [0, 0, 0], th: 0, w: 0, t: 0 }
    clearTrace()
    hist.current = []
    histX.current = []
    histF.current = []
    view.current = 0
  }

  const start = () => {
    clearTrace()
    setMotorOn(true)
    setRunning(true)
  }
  const stop = () => {
    clearTrace()
    setMotorOn(false)
    setRunning(true)
  }
  /** Langsung pada putaran kerja dalam keadaan tunak (superposisi harmonik 1 dan 2). */
  const jump = () => {
    const w = rpmToW(p.rpm)
    const th = sim.current.th
    const st = steadyState3(sys, mach, w, th)
    sim.current = { ...sim.current, q: st.q, v: st.v, w }
    clearTrace()
    setMotorOn(true)
    setRunning(true)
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
      const wT = rpmToW(L.target)
      const rateW = rpmToW(L.p.rate)
      const winSim = Math.min(3, Math.max(0.08, (6 * 60) / Math.max(wToRpm(s.w), 60)))
      if (L.running) {
        let rem = dtReal * L.speed
        while (rem > 1e-12) {
          const h = Math.min(H, rem)
          const dw = wT - s.w
          const a = Math.abs(dw) > rateW * h ? Math.sign(dw) * rateW : 0
          const n = step3(L.sys, L.mach, s, a, h)
          const thPrev = s.th
          s.q = n.q
          s.v = n.v
          s.th = n.th
          s.w = a === 0 ? wT : Math.max(0, n.w)
          s.t += h
          rem -= h
          const [bx, bz] = bearing(L.sys, s.q)
          if (s.t - lastSample >= winSim / 400 || lastSample < 0) {
            hist.current.push({ t: s.t, u: bz })
            histX.current.push({ t: s.t, u: bx })
            histF.current.push({ t: s.t, u: machineForces(L.mach, s.th, s.w, 0)[1] / L.sys.kz })
            lastSample = s.t
            if (hist.current.length > 4000) {
              const cut = s.t - winSim * 1.3
              hist.current = hist.current.filter((x) => x.t >= cut)
              histX.current = histX.current.filter((x) => x.t >= cut)
              histF.current = histF.current.filter((x) => x.t >= cut)
            }
          }
          // orbit bantalan: satu putaran terakhir
          if (Math.abs(s.th - orbitTh.current) >= (2 * Math.PI) / ORBIT_N || orbit.current.length === 0) {
            orbitTh.current = s.th
            orbit.current.push([bx, bz])
            if (orbit.current.length > ORBIT_N + 1) orbit.current.shift()
          }
          // jejak amplitudo per putaran
          const r = rev.current
          r.hx = Math.max(r.hx, Math.abs(bx))
          r.hz = Math.max(r.hz, Math.abs(bz))
          if (Math.floor(s.th / (2 * Math.PI)) !== Math.floor(thPrev / (2 * Math.PI)) || s.t - r.last > 0.5) {
            const rpm = wToRpm(s.w)
            for (const [key, amp] of [
              ['hx', r.hx],
              ['hz', r.hz],
            ] as const) {
              const tr = trace.current[key]
              const prev = tr[tr.length - 1]
              if (prev && Math.abs(prev.rpm - rpm) <= L.rpmMax / 600) tr[tr.length - 1] = { rpm, amp }
              else tr.push({ rpm, amp })
              if (tr.length > 3000) tr.shift()
            }
            r.hx = 0
            r.hz = 0
            r.last = s.t
          }
        }
      }

      const rpmNow = wToRpm(s.w)
      const stNow = steady3(L.sys, L.mach, s.w)
      const stTgt = steady3(L.sys, L.mach, rpmToW(Math.max(L.p.rpm, 1)))
      const [F1t, F2t] = forceHarmonics(L.mach, Math.max(s.w, rpmToW(L.p.rpm)))
      const fRot = L.mach.kind === 'rotasi' ? F1t : L.mach.mRot * L.mach.r * Math.max(s.w, rpmToW(L.p.rpm)) ** 2
      const [bx, bz] = bearing(L.sys, s.q)
      // panggung
      const sc = stageRef.current
      if (sc) {
        const { w: cw, h: ch, ctx } = fitCanvas(sc)
        const amp = Math.max(stNow.hx, stNow.hz, stTgt.hx, stTgt.hz, Math.abs(bx), Math.abs(bz), 1e-7)
        const tg = targetScale(amp)
        if (L.p.sk > 0) view.current = L.p.sk * 1e6
        else view.current = view.current === 0 || tg < view.current ? tg : view.current + (tg - view.current) * 0.02
        const [Fx, Fz] = machineForces(L.mach, s.th, s.w, 0)
        drawStage(ctx, cw, ch, {
          setup: L.setup,
          fd: L.p.fd,
          x: s.q[0],
          z: s.q[1],
          psi: s.q[2],
          th: s.th,
          rpm: rpmNow,
          rpmTarget: L.p.rpm,
          rpmMax: L.rpmMax,
          bands: L.bands.map((b) => ({ rpm: b.rpm, color: b.arc })),
          bands2: L.bands2.map((b) => ({ rpm: b.rpm, color: b.arc })),
          fRel: [fRot > 0 ? Fx / (F1t + F2t) : 0, F1t + F2t > 0 ? Fz / (F1t + F2t) : 0],
          r: L.mach.r,
          l: L.mach.l,
          L: L.p.L,
          Hb: L.p.Hb,
          hs: L.p.hs,
          ex: L.p.ex,
          zc: L.sys.zc,
          hc: L.p.hc,
          bc: L.p.bc,
          scale: view.current,
          fixed: L.p.sk > 0,
          // simpangan terbesar yang digambar: bantalan, atau sudut blok akibat rocking
          ampMax: Math.max(stNow.hx, stNow.hz, Math.abs(bx), Math.abs(bz), stNow.psi * Math.max(L.p.L / 2, L.p.Hb + L.p.hs, L.p.fd === 'meja' ? L.p.hc : 0)),
          orbit: orbit.current,
          level: Math.min(1, stNow.v / 0.01),
        })
      }
      // grafik waktu
      const pc = plotRef.current
      if (pc) {
        const { w: cw, h: ch, ctx } = fitCanvas(pc)
        const extra = [{ samples: histF.current, color: C.red, dash: [5, 4], label: 'Fz(t)/kz' }]
        extra.unshift({ samples: histX.current, color: '#661465', dash: [], label: t('horizontal', 'horizontal') })
        drawPlot(
          ctx,
          cw,
          ch,
          hist.current,
          {
            window: winSim,
            tNow: s.t,
            factor: 1e6,
            unit: 'µm',
            name: 'u',
            mainLabel: t('vertikal', 'vertical'),
            peaks: [],
            showAmplitude: false,
            showPeriod: false,
            envelope: null,
            extra,
          },
          plotScale.current,
        )
      }
      // respons vs rpm
      const rc = respRef.current
      if (rc) {
        const { w: cw, h: ch, ctx } = fitCanvas(rc)
        const curves = [{ fn: L.table.hz, color: C.navy, label: t('vertikal di bantalan', 'vertical at bearing'), trace: trace.current.hz }]
        curves.push({ fn: L.table.hx, color: '#661465', label: t('horizontal di bantalan', 'horizontal at bearing'), trace: trace.current.hx })
        respLayout.current = drawResponse(ctx, cw, ch, {
          curves,
          bands: L.bands,
          bands2: L.bands2,
          rpmMax: L.rpmMax,
          rpm: rpmNow,
          target: L.p.rpm,
          vLim: V_LIM,
        })
      }

      if (now - lastRead > 120) {
        lastRead = now
        const tx = trace.current.hx
        const tz = trace.current.hz
        setRead({ rpm: rpmNow, t: s.t, hx: tx.length ? tx[tx.length - 1].amp : null, hz: tz.length ? tz[tz.length - 1].amp : null })
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [])

  const respDrag = useRef(false)
  const setRpmFromPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const l = respLayout.current
    if (!l) return
    const r = e.currentTarget.getBoundingClientRect()
    const rpm = Math.round(rpmAt(l, e.clientX - r.left) / 10) * 10
    setP((old) => (old.rpm === rpm ? old : { ...old, rpm }))
  }

  const set = (key: Exclude<keyof Params, 'fd'>) => (v: number) => setP((old) => ({ ...old, [key]: v }))
  const wOp = rpmToW(p.rpm)
  const op = steady3(sys, mach, wOp)
  const [F1, F2] = forceHarmonics(mach, wOp)
  const sev = severity(op.v * 1000)
  const warns: string[] = []
  for (const m of modes) {
    const b = wOp / m.w
    if (b >= 0.8 && b <= 1.25) warns.push(t(`Putaran kerja di zona resonansi mode ${mName(m.kind)} (±20%)!`, `Operating speed is in the resonance zone of mode ${mName(m.kind)} (±20%)!`))
    if (setup === 'torak' && m.kind === 'vertikal' && 2 * b >= 0.8 && 2 * b <= 1.25) warns.push(t('Harmonik kedua (2ω) di zona resonansi vertikal!', 'Second harmonic (2ω) is in the vertical resonance zone!'))
  }
  const atOp = Math.abs(read.rpm - p.rpm) < 5
  const um = (v: number) => `${(v * 1e6).toFixed(v * 1e6 < 10 ? 2 : 1)} µm`
  const kN = (v: number) => `${(v / 1000).toFixed(v < 1e4 ? 2 : 1)} kN`

  return (
    <div className="room">
      <div className="room-bar">
        <a href="#/" className="crumb">
          ← Lobby
        </a>
        <span className="crumb-path">
          Zone Vibration &amp; Dynamics › <b>Room Machine Foundation</b>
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
            <canvas ref={stageRef} className="stage" style={{ height: 400 }} />
            <div className="stage-scale">
              <Segmented
                value={p.sk > 0 ? 'tetap' : 'auto'}
                options={[
                  { id: 'auto', label: t('Skala auto', 'Auto scale'), title: t('Skala gambar mengikuti amplitudo saat ini', 'Drawing scale follows the current amplitude') },
                  { id: 'tetap', label: t('Tetap', 'Fixed'), title: t('Kunci skala agar simpangan bisa dibandingkan langsung saat parameter diubah', 'Lock the scale so displacements can be compared directly when parameters change') },
                ]}
                onChange={(m) => setP((old) => ({ ...old, sk: m === 'auto' ? 0 : snapScale(view.current / 1e6) }))}
              />
              {p.sk > 0 && (
                <select className="speed" value={p.sk} onChange={(e) => setP((old) => ({ ...old, sk: Number(e.target.value) }))} aria-label={t('Skala simpangan', 'Displacement scale')}>
                  {SCALES.map((v) => (
                    <option key={v} value={v}>
                      1 µm = {t(String(v).replace('.', ','), String(v))} px
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div className="stage-tip wide-only">{t(`Gerak lambat ${speed}× — putaran & getaran digambar pada waktu simulasi.`, `Slow motion ${speed}× — rotation & vibration are drawn in simulation time.`)}</div>
          </div>
          <div className="card plot-card">
            <div className="plot-head">
              <b>{t('Simpangan di bantalan terhadap waktu', 'Bearing displacement versus time')}</b>
              <small style={{ color: 'var(--mute)' }}>t = {read.t.toFixed(3)} s {t('(waktu simulasi)', '(simulation time)')}</small>
            </div>
            <canvas ref={plotRef} className="plot" />
          </div>
          <div className="card plot-card">
            <div className="plot-head">
              <b>{t('Amplitudo di bantalan terhadap putaran — klik Start untuk merekam jejak run-up', 'Bearing amplitude versus speed — click Start to record the run-up trace')}</b>
              <small style={{ color: 'var(--mute)' }}>{t('geser untuk memilih putaran kerja', 'drag to choose the operating speed')}</small>
            </div>
            <canvas
              ref={respRef}
              className="plot"
              style={{ height: 320, cursor: 'ew-resize', touchAction: 'none' }}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId)
                respDrag.current = true
                setRpmFromPointer(e)
              }}
              onPointerMove={(e) => respDrag.current && setRpmFromPointer(e)}
              onPointerUp={() => (respDrag.current = false)}
              onPointerCancel={() => (respDrag.current = false)}
            />
          </div>
        </section>

        <aside className="side-col">
          <div className="card">
            <h3>{t('Operasi', 'Operation')}</h3>
            <div className="btn-row">
              <button className="btn primary sm" onClick={motorOn ? stop : start}>
                {motorOn ? t('■ Stop (coast-down)', '■ Stop (coast-down)') : t('▶ Start (run-up)', '▶ Start (run-up)')}
              </button>
              <button className="btn ghost sm" onClick={jump} title={t('Langsung pada putaran kerja, keadaan tunak', 'Jump straight to the operating speed, steady state')}>
                {t('Langsung tunak', 'Steady state now')}
              </button>
              <button className="btn ghost sm" onClick={() => setRunning(!running)}>
                {running ? t('❚❚ Jeda', '❚❚ Pause') : t('▶ Lanjut', '▶ Resume')}
              </button>
              <select className="speed" value={speed} onChange={(e) => setSpeed(Number(e.target.value))} aria-label={t('Kecepatan', 'Speed')}>
                <option value={1}>1×</option>
                <option value={0.25}>{t('0,25×', '0.25×')}</option>
                <option value={0.1}>{t('0,1×', '0.1×')}</option>
                <option value={0.05}>{t('0,05×', '0.05×')}</option>
                <option value={0.01}>{t('0,01×', '0.01×')}</option>
              </select>
            </div>
            <Slider label={t('Putaran kerja', 'Operating speed')} symbol="n" unit="rpm" value={p.rpm} {...RANGES.rpm} max={rpmMax} onChange={set('rpm')} hint={`f = ${(p.rpm / 60).toFixed(2)} Hz`} />
            <Slider label={t('Laju start/stop', 'Start/stop rate')} symbol="ṅ" unit="rpm/s" value={p.rate} {...RANGES.rate} onChange={set('rate')} />
          </div>

          <div className="card">
            <h3>{t('Mesin', 'Machine')}</h3>
            <Slider label={t('Massa mesin', 'Machine mass')} symbol="m_mesin" unit="ton" value={p.Mm} {...RANGES.Mm} onChange={set('Mm')} />
            {setup === 'rotasi' ? (
              <Slider label={t('Ketidakseimbangan', 'Unbalance')} symbol="m·e" unit="kg·mm" value={p.me} {...RANGES.me} onChange={set('me')} hint={t('mis. rotor 2 t dengan e = 0,15 mm → 300 kg·mm', 'e.g. 2 t rotor with e = 0.15 mm → 300 kg·mm')} />
            ) : (
              <>
                <Slider label={t('Massa bolak-balik', 'Reciprocating mass')} symbol="m_rec" unit="kg" value={p.mRec} {...RANGES.mRec} onChange={set('mRec')} hint={t('torak + ⅓ batang penghubung', 'piston + ⅓ connecting rod')} />
                <Slider label={t('Massa berputar', 'Rotating mass')} symbol="m_rot" unit="kg" value={p.mRot} {...RANGES.mRot} onChange={set('mRot')} hint={t('engkol tak seimbang + ⅔ batang — juga memberi gaya horizontal', 'unbalanced crank + ⅔ rod — also gives a horizontal force')} />
                <Slider label={t('Jari-jari engkol', 'Crank radius')} symbol="r" unit="cm" value={p.r} {...RANGES.r} onChange={set('r')} />
                <Slider label={t('Rasio batang', 'Rod ratio')} symbol="l/r" unit="" value={p.lr} {...RANGES.lr} onChange={set('lr')} />
              </>
            )}
              <Slider label={tanah ? t('Tinggi poros di atas blok', 'Shaft height above block') : t('Tinggi poros di atas pelat', 'Shaft height above slab')} symbol="h_s" unit="m" value={p.hs} {...RANGES.hs} onChange={set('hs')} hint={t('lengan momen gaya horizontal → rocking', 'moment arm of the horizontal force → rocking')} />
              <Slider label={tanah ? t('Offset poros dari pusat blok', 'Shaft offset from block centre') : t('Offset poros dari pusat pelat', 'Shaft offset from slab centre')} symbol="e_x" unit="m" value={p.ex} {...RANGES.ex} onChange={set('ex')} hint={t('gaya vertikal eksentris → rocking', 'eccentric vertical force → rocking')} />
          </div>

          <div className="card">
            <h3>{t('Pondasi', 'Foundation')}</h3>
            <div style={{ marginBottom: 8 }}>
              <Segmented value={p.fd} options={FNDS.map((f) => ({ id: f.id, label: f.label, title: f.hint }))} onChange={(v: FndKind) => setP({ ...p, fd: v })} />
            </div>
            <Slider label={tanah ? t('Panjang blok ⊥ poros', 'Block length ⊥ shaft') : t('Panjang pelat ⊥ poros', 'Slab length ⊥ shaft')} symbol="L" unit="m" value={p.L} {...RANGES.L} onChange={set('L')} hint={tanah ? t('menentukan kekakuan rocking (∝ L³)', 'governs rocking stiffness (∝ L³)') : t('jarak kolom → kekakuan rocking aksial ΣEA/h·a²', 'column spacing → axial rocking stiffness ΣEA/h·a²')} />
            <Slider label={tanah ? t('Lebar blok ∥ poros', 'Block width ∥ shaft') : t('Lebar pelat ∥ poros', 'Slab width ∥ shaft')} symbol="B" unit="m" value={p.B} {...RANGES.B} onChange={set('B')} />
            <Slider label={tanah ? t('Tebal blok', 'Block thickness') : t('Tebal pelat', 'Slab thickness')} symbol="H" unit="m" value={p.Hb} {...RANGES.Hb} onChange={set('Hb')} hint={t(`massa ${tanah ? 'blok' : 'pelat'} ${(sys.Mb / 1000).toFixed(1)} ton (beton 2,4 t/m³)`, `${tanah ? 'block' : 'slab'} mass ${(sys.Mb / 1000).toFixed(1)} t (concrete 2.4 t/m³)`)} />
            {tanah ? (
              <>
                <Slider label={t('Modulus geser tanah', 'Soil shear modulus')} symbol="G" unit="MPa" value={p.G} {...RANGES.G} onChange={set('G')} hint={t('lempung lunak ≈ 10–20 · pasir padat ≈ 50–100', 'soft clay ≈ 10–20 · dense sand ≈ 50–100')} />
                <Slider label={t('Rasio Poisson', "Poisson’s ratio")} symbol="ν" unit="" value={p.nu} {...RANGES.nu} onChange={set('nu')} />
              </>
            ) : (
              <>
                <Slider label={t('Tinggi kolom', 'Column height')} symbol="h_c" unit="m" value={p.hc} {...RANGES.hc} onChange={set('hc')} hint={t('kekakuan sway ∝ 1/h³, vertikal ∝ 1/h', 'sway stiffness ∝ 1/h³, vertical ∝ 1/h')} />
                <Slider
                  label={t('Sisi kolom (4 kolom persegi)', 'Column side (4 square columns)')}
                  symbol="b_c"
                  unit="m"
                  value={p.bc}
                  {...RANGES.bc}
                  onChange={set('bc')}
                  hint={`kx = Σ12EI/h³ = ${(sys.kx / 1e6).toFixed(0)} MN/m · kz = ΣEA/h = ${(sys.kz / 1e6).toFixed(0)} MN/m (E = 30 GPa)`}
                />
                <Slider label={t('Rasio redaman', 'Damping ratio')} symbol="ζ" unit="" value={p.z} {...RANGES.z} onChange={set('z')} />
              </>
            )}
          </div>

          <div className="card">
            <h3>{t('Mode getar pondasi', 'Foundation vibration modes')}</h3>
            <table className="readout">
              <tbody>
                <tr>
                  <th>{t('Mode', 'Mode')}</th>
                  <th>f (Hz)</th>
                  <th>rpm</th>
                  <th>ζ</th>
                </tr>
                {modes.map((m) => (
                  <tr key={m.kind}>
                    <th style={{ color: MODE_COLOR[m.kind].line }}>{mName(m.kind)}</th>
                    <td>{(m.w / (2 * Math.PI)).toFixed(2)}</td>
                    <td>{Math.round(wToRpm(m.w))}</td>
                    <td>{m.zeta.toFixed(3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!tanah && (
              <p className="slider-hint" style={{ marginTop: 6 }}>
                {t(
                  `CG ${sys.zc.toFixed(2)} m di atas bawah pelat · kolom di ±${sys.r0.toFixed(2)} m · kψ aksial = ${(sys.kp / 1e6).toFixed(0)} MN·m/rad. Sway dan rocking terkopel lewat lentur kolom (ujung atas ikut berotasi bersama pelat) dan tinggi CG. Redaman modal ζ sama untuk semua mode.`,
                  `CG ${sys.zc.toFixed(2)} m above the slab soffit · columns at ±${sys.r0.toFixed(2)} m · axial kψ = ${(sys.kp / 1e6).toFixed(0)} MN·m/rad. Sway and rocking are coupled through column bending (column tops rotate with the slab) and the CG height. The modal damping ratio ζ is the same for all modes.`,
                )}
              </p>
            )}
            {tanah && (
              <p className="slider-hint" style={{ marginTop: 6 }}>
                {t(
                  `CG ${sys.zc.toFixed(2)} m di atas dasar · r₀ = ${sys.r0.toFixed(2)} m · r₀ψ = ${sys.r0p.toFixed(2)} m · Bz = ${sys.Bz.toFixed(2)} · Bψ = ${sys.Bp.toFixed(2)}. Mode geser–rocking terkopel karena CG berada di atas dasar.`,
                  `CG ${sys.zc.toFixed(2)} m above the base · r₀ = ${sys.r0.toFixed(2)} m · r₀ψ = ${sys.r0p.toFixed(2)} m · Bz = ${sys.Bz.toFixed(2)} · Bψ = ${sys.Bp.toFixed(2)}. The shear–rocking modes are coupled because the CG lies above the base.`,
                )}
              </p>
            )}
          </div>

          <div className="card">
            <h3>{t('Hasil pada putaran kerja', 'Results at operating speed')}</h3>
            {warns.map((w) => (
              <p key={w} style={{ color: '#b5452f', fontWeight: 600, margin: '0 0 6px', fontSize: 13 }}>
                ⚠ {w}
              </p>
            ))}
            <table className="readout">
              <tbody>
                <tr>
                  <th>{t('Gaya F₁ (ω)', 'Force F₁ (ω)')}</th>
                  <td>{kN(F1)}</td>
                  <th>F₂ (2ω)</th>
                  <td>{setup === 'torak' ? kN(F2) : '—'}</td>
                </tr>
                <tr>
                  <th>{t('Vertikal bantalan', 'Bearing vertical')}</th>
                  <td>{um(op.hz)}</td>
                  <th>{t('terukur', 'measured')}</th>
                  <td>{atOp && read.hz !== null ? um(read.hz) : '—'}</td>
                </tr>
                <tr>
                  <th>{t('Horizontal bantalan', 'Bearing horizontal')}</th>
                  <td>{um(op.hx)}</td>
                  <th>{t('terukur', 'measured')}</th>
                  <td>{atOp && read.hx !== null ? um(read.hx) : '—'}</td>
                </tr>
                <tr>
                  <th>Rocking ψ</th>
                  <td>{(op.psi * 1e6).toFixed(1)} µrad</td>
                  <th>{tanah ? t('Geser dasar', 'Base sliding') : t('Sway pelat', 'Slab sway')}</th>
                  <td>{um(op.xb)}</td>
                </tr>
                <tr>
                  <th>{t('Kecepatan puncak', 'Peak velocity')}</th>
                  <td>{(op.v * 1000).toFixed(2)} mm/s</td>
                  <th>{t('Kategori', 'Category')}</th>
                  <td style={{ color: sev.color }}>{sev.label}</td>
                </tr>
                <tr>
                  <th>{t(`Gaya vertikal ke ${tanah ? 'tanah' : 'kolom'}`, `Vertical force to ${tanah ? 'soil' : 'columns'}`)}</th>
                  <td>{kN(op.V)}</td>
                  <th>{tanah ? t('Geser ke tanah', 'Shear to soil') : t('Geser kolom', 'Column shear')}</th>
                  <td>{kN(op.H)}</td>
                </tr>
                <tr>
                  <th>{tanah ? t('Momen guling ke tanah', 'Overturning moment to soil') : t('Momen guling di kaki kolom', 'Overturning moment at column base')}</th>
                  <td colSpan={3}>{(op.Mo / 1000).toFixed(2)} kN·m</td>
                </tr>
              </tbody>
            </table>
            <p className="slider-hint" style={{ marginTop: 6 }}>
              {tanah
                ? t('Blok kaku 3 DOF (geser, vertikal, rocking), konstanta tanah Lysmer/Hall tak bergantung frekuensi, tanpa penanaman. ', 'Rigid 3-DOF block (sliding, vertical, rocking), frequency-independent Lysmer/Hall soil constants, no embedment. ')
                : t('Pelat kaku di atas 4 kolom beton jepit–jepit (sway, vertikal, rocking), massa kolom & lentur pelat diabaikan. ', 'Rigid slab on 4 fixed–fixed concrete columns (sway, vertical, rocking); column mass & slab flexure neglected. ')}
              {t('Kategori dari kecepatan puncak bersifat indikatif — desain nyata memakai kriteria pabrikan / ISO 10816 / ACI 351.3R.', 'The category from peak velocity is indicative only — real design uses manufacturer criteria / ISO 10816 / ACI 351.3R.')}
            </p>
          </div>
        </aside>
      </div>

      <Notes setup={setup} tanah={tanah} />
    </div>
  )
}

function Notes({ setup, tanah }: { setup: Setup; tanah: boolean }) {
  const en = lang === 'en'
  return (
    <div className="notes">
      <div className="card">
        <h3>{t('Catatan konsep', 'Concept notes')}</h3>
        <ul>
          {setup === 'rotasi' ? (
            <li>
              {en ? (
                <>
                  <b>Rotating machine:</b> the unbalanced mass m·e rotates → rotating force m·e·ω²: vertical component cos ωt and horizontal
                  sin ωt. The force grows with the square of the speed.
                </>
              ) : (
                <>
                  <b>Mesin rotasi:</b> massa tak seimbang m·e berputar → gaya berputar m·e·ω²: komponen vertikal cos ωt dan horizontal sin ωt. Gaya naik
                  dengan kuadrat putaran.
                </>
              )}
            </li>
          ) : (
            <li>
              {en ? (
                <>
                  <b>Reciprocating machine:</b> vertical force ≈ (m_rec + m_rot)·r·ω²·cos ωt + m_rec·r·ω²·(r/l)·cos 2ωt, plus a horizontal force
                  m_rot·r·ω²·sin ωt from the unbalanced crank.
                </>
              ) : (
                <>
                  <b>Mesin torak:</b> gaya vertikal ≈ (m_rec + m_rot)·r·ω²·cos ωt + m_rec·r·ω²·(r/l)·cos 2ωt, ditambah gaya horizontal m_rot·r·ω²·sin ωt
                  dari engkol yang tak seimbang.
                </>
              )}
            </li>
          )}
          {tanah ? (
            <>
              <li>
                {en ? (
                  <>
                    <b>Rocking:</b> the horizontal force acts at shaft height, far above the base → overturning moment. Together with the
                    eccentric vertical force, this moment rocks the block. Sliding and rocking are <b>coupled</b> because the centre of gravity
                    is above the base plane, giving two “shear–rocking” modes.
                  </>
                ) : (
                  <>
                    <b>Rocking:</b> gaya horizontal bekerja setinggi poros, jauh di atas dasar → momen guling. Bersama gaya vertikal yang eksentris, momen
                    ini menggoyang blok. Geser dan rocking <b>terkopel</b> karena titik berat berada di atas bidang dasar, menghasilkan dua mode
                    “geser–rocking”.
                  </>
                )}
              </li>
              <li>
                {en ? (
                  <>
                    <b>Soil:</b> kz = 4Gr₀/(1−ν), kx = 32(1−ν)Gr₀/(7−8ν), kψ = 8Gr₀ψ³/(3(1−ν)). The radiation damping in rocking (Hall analog)
                    is much smaller than in the vertical mode, so the rocking resonance is sharper and often governs.
                  </>
                ) : (
                  <>
                    <b>Tanah:</b> kz = 4Gr₀/(1−ν), kx = 32(1−ν)Gr₀/(7−8ν), kψ = 8Gr₀ψ³/(3(1−ν)). Redaman radiasi rocking (analog Hall) jauh lebih kecil
                    daripada vertikal, sehingga resonansi rocking lebih tajam dan sering menentukan.
                  </>
                )}
              </li>
              <li>
                {en ? (
                  <>
                    What is assessed is the vibration at the <b>bearing</b>: horizontal = x − h·ψ (relative to the CG), vertical = z + e·ψ. The orange
                    orbit on the stage shows the bearing path over one revolution.
                  </>
                ) : (
                  <>
                    Yang dinilai adalah getaran di <b>bantalan</b>: horizontal = x − h·ψ (terhadap CG), vertikal = z + e·ψ. Orbit oranye di panggung
                    menunjukkan lintasan bantalan selama satu putaran.
                  </>
                )}
              </li>
            </>
          ) : (
            <>
              <li>
                {en ? (
                  <>
                    <b>Table-top foundation:</b> the columns are very stiff axially (kz = ΣEA/h) but flexible laterally (kx = Σ12EI/h³ =
                    kz·(b/h)²). Hence the <b>sway</b> mode is much lower than the vertical one: a table “tuned high” vertically is often “tuned low”
                    horizontally, so run-up always passes through the sway resonance.
                  </>
                ) : (
                  <>
                    <b>Pondasi meja (table-top):</b> kolom sangat kaku secara aksial (kz = ΣEA/h) tetapi lentur secara lateral (kx = Σ12EI/h³ = kz·(b/h)²).
                    Karena itu mode <b>sway</b> jauh lebih rendah daripada vertikal: meja yang “tuned tinggi” arah vertikal sering “tuned rendah” arah
                    horizontal, sehingga run-up pasti melewati resonansi sway.
                  </>
                )}
              </li>
              <li>
                {t(
                  'Ujung atas kolom ikut berotasi bersama pelat → sway dan rocking terkopel. Redaman struktur beton hanya ≈ 2%, sehingga resonansi sangat tajam.',
                  'The column tops rotate with the slab → sway and rocking are coupled. Damping of a concrete structure is only ≈ 2%, so resonance is very sharp.',
                )}
              </li>
            </>
          )}
          <li>
            {en ? (
              <>
                <b>Start & stop:</b> a machine that operates above resonance must pass through resonance during run-up and coast-down. A fast
                start rate makes the passage peak smaller than the steady-state resonance amplitude.
              </>
            ) : (
              <>
                <b>Start & stop:</b> mesin yang bekerja di atas resonansi pasti melewati resonansi saat run-up dan coast-down. Laju start yang cepat membuat
                puncak lewat lebih kecil daripada amplitudo tunak resonansi.
              </>
            )}
          </li>
        </ul>
      </div>
      <div className="card">
        <h3>{t('Coba ini', 'Try this')}</h3>
        <ol>
          <li>{t('Klik Start: jejak run-up melewati beberapa puncak — satu untuk tiap mode yang terlewati.', 'Click Start: the run-up trace passes several peaks — one for each mode crossed.')}</li>
          {tanah && <li>{t('Naikkan tinggi poros h_s: amplitudo horizontal naik dan mode geser–rocking 1 turun (lengan momen & inersia membesar).', 'Raise the shaft height h_s: horizontal amplitude rises and the shear–rocking 1 mode drops (moment arm & inertia increase).')}</li>}
          {tanah && <li>{t('Perpanjang blok L (⊥ poros): kekakuan rocking naik ∝ L³ — cara paling efektif menjinakkan rocking.', 'Lengthen the block L (⊥ shaft): rocking stiffness rises ∝ L³ — the most effective way to tame rocking.')}</li>}
          {!tanah && <li>{t('Perbesar sisi kolom b_c atau perpendek h_c: mode sway naik paling cepat (∝ b²/h^1.5) — bandingkan dengan skala tetap.', 'Enlarge the column side b_c or shorten h_c: the sway mode rises fastest (∝ b²/h^1.5) — compare using the fixed scale.')}</li>}
          {tanah && <li>{t('Geser offset e_x: gaya vertikal kini juga memicu rocking, orbit bantalan memiring.', 'Shift the offset e_x: the vertical force now also excites rocking and the bearing orbit tilts.')}</li>}
          <li>{t('Geser putaran kerja ke salah satu pita berwarna: muncul peringatan resonansi untuk mode tersebut.', 'Drag the operating speed into one of the coloured bands: a resonance warning appears for that mode.')}</li>
          {setup === 'torak' && <li>{t('Cari putaran saat 2ω = ωn vertikal (pita oranye): pondasi bergetar dua kali per putaran engkol.', 'Find the speed where 2ω = vertical ωn (orange band): the foundation vibrates twice per crank revolution.')}</li>}
        </ol>
      </div>
    </div>
  )
}
