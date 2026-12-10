import { useEffect, useMemo, useRef, useState } from 'react'
import { fmt } from '../../lab/chart'
import { fitCanvas } from '../../lab/draw'
import { Check, Segmented, Slider } from '../../ui/controls'
import { drawCompareChart, drawConcreteChart, drawSteelChart, type CompareItem, type SteelChart } from './charts'
import {
  Ag,
  analyze,
  chordFromData,
  chordModulus,
  concreteEc,
  concreteEnd,
  eFracture,
  elongation,
  envelope,
  eUpper,
  hasNeck,
  neck,
  noise,
  permanentSet,
  popovics,
  popovicsParams,
  presetById,
  resilience,
  respond,
  ruptureModulus,
  splitFromLoad,
  splitStrength,
  STEELS,
  theoryCurve,
  toughness,
  trueCurve,
  type Measured,
  type Point,
  type Steel,
} from './material'
import { clampParams, fromPreset, GAUGES, parseQuery, RANGES, SETUPS, steelOf, toQuery, type ConcMode, type Params, type Setup } from './model'
import { drawCompareStage, drawConcreteStage, drawSteelStage, steelLayout, type Broken } from './stage'
import { t } from '../../i18n'

type XY = [number, number]
const MAT_COL: Record<string, string> = {
  bj37: '#5f9c9f',
  bj41: '#0f5257',
  bj50: '#0a3a3e',
  bjts420: '#ed8d3b',
  hs: '#0d304b',
  al: '#5b8fb0',
  ci: '#b5452f',
}
const D_CYL = 150
const H_CYL = 300

interface Cycle {
  emax: number
  smax: number
  ep: number
}

/** Keadaan uji baja yang berubah tiap frame (di luar React). */
interface SteelRun {
  e: number
  emax: number
  dir: number // 1 tarik, −1 bongkar, 0 diam
  broken: boolean
  pt: Point
  data: XY[]
  trueData: XY[]
  cycles: Cycle[]
  auto: number // indeks program siklus otomatis (−1 = manual)
  idx: number
}
interface ConcRun {
  e: number // tekan: regangan; belah: waktu (s)
  P: number // kN
  running: boolean
  broken: boolean
  data: XY[]
  idx: number
}

const newSteel = (): SteelRun => ({
  e: 0,
  emax: 0,
  dir: 0,
  broken: false,
  pt: { s: 0, eu: 0, t: null, luders: 0, broken: false },
  data: [[0, 0]],
  trueData: [[0, 0]],
  cycles: [],
  auto: -1,
  idx: 0,
})
const newConc = (): ConcRun => ({ e: 0, P: 0, running: false, broken: false, data: [[0, 0]], idx: 0 })

/** Rentang perbesaran: plateau sampai 1,5εsh, tanpa plateau 3× regangan Rp0,2. */
const zoomOf = (m: Steel, eF: number) => Math.min(eF, m.kind === 'plateau' ? Math.max(1.5 * m.esh, eUpper(m) * 4) : 3 * (m.fy / m.E + 0.002))

/** Target program siklus otomatis (regangan total). */
function program(m: Steel, eF: number) {
  if (m.kind === 'plateau') {
    const a = m.esh
    return [0.6 * a, a + 0.3 * (m.eu - a), a + 0.75 * (m.eu - a), m.eu + 0.45 * (eF - m.eu)].filter((x) => x < eF * 0.98)
  }
  return [0.3 * m.eu, 0.6 * m.eu, 0.9 * m.eu, m.eu + 0.45 * (eF - m.eu)].filter((x) => x < eF * 0.98 && x > m.fy / m.E)
}

export default function TensileRoom({ query, onQuery }: { query: string; onQuery: (q: string) => void }) {
  const init = useMemo(() => parseQuery(query), []) // eslint-disable-line react-hooks/exhaustive-deps
  const [setup, setSetup] = useState<Setup>(init.setup)
  const [mat, setMat] = useState(init.mat)
  const [mode, setMode] = useState<ConcMode>(init.mode)
  const [p, setP] = useState<Params>(init.p)
  const [showTrue, setShowTrue] = useState(false)
  const [, setTick] = useState(0)
  const [grabbing, setGrabbing] = useState(false)

  useEffect(() => onQuery(toQuery({ setup, mat, mode, p })), [setup, mat, mode, p]) // eslint-disable-line react-hooks/exhaustive-deps

  const m = useMemo(() => steelOf(mat, p), [mat, p.E, p.fy, p.fu, p.eu, p.A, p.Z]) // eslint-disable-line react-hooks/exhaustive-deps
  const k = p.k
  const d0 = p.d
  const L0 = k * d0
  const A0 = (Math.PI * d0 * d0) / 4
  const eF = eFracture(m, k)
  const theory = useMemo(() => theoryCurve(m, k), [m, k])
  const trueTheory = useMemo(() => {
    const out: XY[] = []
    for (const [e] of theory) out.push(trueCurve(envelope(m, k, Math.min(e, eF - 1e-9)), e))
    return out
  }, [theory, m, k, eF])
  const nk = hasNeck(m) ? neck(m) : null
  const zoomE = zoomOf(m, eF)

  // beton
  const fc = p.fc
  const eEnd = concreteEnd(fc)
  const PmaxSplit = (splitStrength(fc) * Math.PI * H_CYL * D_CYL) / 2 / 1000

  const run = useRef<SteelRun>(newSteel())
  const crun = useRef<ConcRun>(newConc())
  const resetSteel = () => {
    run.current = newSteel()
    setTick((t) => t + 1)
  }
  const resetConc = () => {
    crun.current = newConc()
    setTick((t) => t + 1)
  }
  // benda uji baru bila material / ukuran berubah
  useEffect(resetSteel, [m, k, d0, setup])
  useEffect(resetConc, [fc, mode, setup])

  const stageRef = useRef<HTMLCanvasElement>(null)
  const plotRef = useRef<HTMLCanvasElement>(null)
  const hits = useRef<[number, number][]>([])
  const live = useRef({ setup, m, k, d0, L0, A0, eF, theory, trueTheory, showTrue, zoomE, v: p.v, fc, eEnd, mode, PmaxSplit, mat })
  live.current = { setup, m, k, d0, L0, A0, eF, theory, trueTheory, showTrue, zoomE, v: p.v, fc, eEnd, mode, PmaxSplit, mat }

  // ---- langkah uji baja: maju ke regangan target dengan sub-langkah, merekam data seperti sel beban ----
  const stepSteel = (target: number) => {
    const L = live.current
    const R = run.current
    const m = L.m
    if (R.broken) return
    const floor = permanentSet(m, L.k, R.emax)
    target = Math.max(target, Math.min(R.e, floor))
    const h = Math.min(m.fy / m.E / 30, 0.0015)
    const n = Math.max(1, Math.ceil(Math.abs(target - R.e) / h))
    const e0 = R.e
    const amp = 0.0015 * m.fu
    let last = R.data[R.data.length - 1]
    for (let i = 1; i <= n; i++) {
      const e = e0 + ((target - e0) * i) / n
      const pt = respond(m, L.k, R.emax, e)
      if (e > R.emax) R.emax = e
      R.e = e
      R.pt = pt
      if (pt.broken) {
        R.broken = true
        R.dir = 0
        R.data.push([e, last[1]], [e, 0])
        R.trueData.push([R.trueData[R.trueData.length - 1][0], 0])
        break
      }
      if (pt.s <= 0 && e < R.emax) {
        // bongkar penuh: benda uji kendur
        if (R.dir < 0) {
          R.cycles.push({ emax: R.emax, smax: envelope(m, L.k, R.emax).s, ep: e })
          R.dir = R.auto >= 0 ? 1 : 0
        }
        R.data.push([e, 0])
        last = [e, 0]
        break
      }
      const dE = Math.abs(e - last[0]) / Math.max(1e-9, 0.004 * L.eF) + Math.abs(e - last[0]) / (0.012 * L.zoomE)
      const dS = Math.abs(pt.s - last[1]) / (0.004 * m.fu)
      if (dE + dS > 1 || i === n) {
        R.idx++
        const sm = pt.s + amp * noise(R.idx)
        last = [e, sm]
        R.data.push(last)
        const [et, stt] = trueCurve(pt, e)
        R.trueData.push([et, stt * (sm / Math.max(1e-9, pt.s))])
      }
    }
  }

  useEffect(() => {
    let raf = 0
    let prev = performance.now()
    let lastUi = 0
    const frame = (now: number) => {
      const dt = Math.max(0, Math.min(0.05, (now - prev) / 1000))
      prev = now
      const L = live.current
      const steel = L.setup === 'tarik' || L.setup === 'siklus'
      if (steel) {
        const R = run.current
        const m = L.m
        if (!R.broken && R.dir !== 0) {
          const ey = m.fy / m.E
          let rate: number
          if (R.dir < 0) rate = -ey / 1.2
          else if (R.e < R.emax) rate = ey / 1.2
          else if (R.e < 1.1 * (m.kind === 'plateau' ? eUpper(m) : ey + 0.002)) rate = ey / 2.5
          else if (R.e < L.zoomE) rate = L.zoomE / 4
          else rate = Math.max(L.eF / 6, ey / 2.5)
          let target = R.e + rate * L.v * dt
          if (R.dir > 0 && R.auto >= 0) {
            const prog = program(m, L.eF)
            const goal = prog[R.auto]
            if (goal !== undefined && target >= goal && R.emax < goal + 1e-12) {
              target = goal
              stepSteel(target)
              R.dir = -1
              R.auto++
              target = R.e
            }
          }
          stepSteel(target)
        }
        if (now - lastUi > 90) {
          lastUi = now
          setTick((t) => t + 1)
        }
      } else if (L.setup === 'beton') {
        const R = crun.current
        if (R.running && !R.broken) {
          if (L.mode === 'tekan') {
            const e = Math.min(L.eEnd, R.e + (L.eEnd / 9) * L.v * dt)
            const steps = Math.max(1, Math.ceil((e - R.e) / (L.eEnd / 500)))
            const e0 = R.e
            for (let i = 1; i <= steps; i++) {
              const ee = e0 + ((e - e0) * i) / steps
              R.idx++
              const s = popovics(L.fc, ee) * (1 + 0.004 * noise(R.idx))
              R.data.push([ee, s])
            }
            R.e = e
            R.P = (R.data[R.data.length - 1][1] * Math.PI * D_CYL * D_CYL) / 4 / 1000
            if (e >= L.eEnd) {
              R.broken = true
              R.running = false
            }
          } else {
            const tEnd = 6
            R.e += dt * L.v
            R.P = (L.PmaxSplit * R.e) / tEnd
            if (R.P >= L.PmaxSplit) {
              R.data.push([R.e, L.PmaxSplit], [R.e, 0])
              R.P = 0
              R.broken = true
              R.running = false
            } else {
              R.idx++
              R.data.push([R.e, R.P * (1 + 0.003 * noise(R.idx))])
            }
          }
        }
        if (now - lastUi > 90) {
          lastUi = now
          setTick((t) => t + 1)
        }
      }
      draw()
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // ---- gambar ----
  const draw = () => {
    const L = live.current
    const c = stageRef.current
    const pc = plotRef.current
    if (!c || !pc) return
    const sg = fitCanvas(c)
    const pg = fitCanvas(pc)
    if (L.setup === 'tarik' || L.setup === 'siklus') {
      const R = run.current
      const m = L.m
      const brk = R.broken
      const nkk = hasNeck(m) ? neck(m) : null
      // setelah patah: pegas elastis kembali, panjang = perpanjangan plastis
      const ext = brk ? elongation(m, L.k) * L.L0 : R.e * L.L0
      const st = {
        spec: { d0: L.d0, L0: L.L0, ext, pt: R.pt, brittle: !nkk, lam: nkk?.lam ?? 0.5 },
        extMax: L.eF * L.L0,
        P: brk ? 0 : (R.pt.s * L.A0) / 1000,
        sigma: brk ? 0 : R.pt.s,
        e: brk ? elongation(m, L.k) : R.e,
        phase: phaseOf(m, R),
        dir: R.dir,
        A0: L.A0,
      }
      drawSteelStage(sg.ctx, sg.w, sg.h, st)
      const meas = analyze(R.data, R.broken)
      const ch: SteelChart = {
        m,
        theory: L.theory,
        data: R.data,
        trueData: R.trueData,
        trueTheory: L.trueTheory,
        showTrue: L.showTrue,
        cur: [R.e, brk ? 0 : R.pt.s],
        meas,
        eF: L.eF,
        zoomE: L.zoomE,
      }
      drawSteelChart(pg.ctx, pg.w, pg.h, ch)
    } else if (L.setup === 'banding') {
      const list: Broken[] = STEELS.map((ps) => {
        const mm = ps.m
        const nkk = hasNeck(mm) ? neck(mm) : null
        const A = elongation(mm, L.k)
        return {
          label: ps.short,
          A,
          Z: nkk ? mm.Z : 0,
          color: MAT_COL[ps.id],
          selected: ps.id === L.mat,
          spec: {
            d0: 10,
            L0: 10 * L.k,
            ext: A * 10 * L.k,
            pt: { s: 0, eu: mm.eu - mm.fu / mm.E, t: nkk ? nkk.etf : null, luders: 1, broken: true },
            brittle: !nkk,
            lam: nkk?.lam ?? 0.5,
          },
        }
      })
      hits.current = drawCompareStage(sg.ctx, sg.w, sg.h, list)
      const items: CompareItem[] = STEELS.map((ps) => ({
        label: ps.label,
        color: MAT_COL[ps.id],
        curve: theoryCurve(ps.m, L.k, 200),
        U: toughness(ps.m, L.k),
        A: elongation(ps.m, L.k),
        selected: ps.id === L.mat,
      }))
      drawCompareChart(pg.ctx, pg.w, pg.h, items)
    } else {
      const R = crun.current
      const pp = popovicsParams(L.fc)
      const sigma = L.mode === 'tekan' ? (R.data.length ? R.data[R.data.length - 1][1] : 0) : splitFromLoad(R.P * 1000, H_CYL, D_CYL)
      drawConcreteStage(sg.ctx, sg.w, sg.h, {
        mode: L.mode,
        D: D_CYL,
        H: H_CYL,
        e: L.mode === 'tekan' ? R.e : 0,
        e0: pp.e0,
        eEnd: L.eEnd,
        P: R.broken && L.mode === 'belah' ? 0 : R.P,
        sigma: R.broken && L.mode === 'belah' ? 0 : sigma,
        crack: L.mode === 'tekan' ? Math.max(0, Math.min(1, (R.e - 0.7 * pp.e0) / (L.eEnd - 0.7 * pp.e0))) : R.P / L.PmaxSplit,
        broken: R.broken,
        running: R.running,
      })
      drawConcreteChart(pg.ctx, pg.w, pg.h, {
        mode: L.mode,
        fc: L.fc,
        data: R.data,
        eEnd: L.eEnd,
        Pmax: L.PmaxSplit,
        tEnd: 6,
        chordData: L.mode === 'tekan' ? chordFromData(R.data, 0.4 * L.fc) : null,
      })
    }
  }

  // ---- aksi ----
  const set = (key: keyof Params) => (v: number) => setP((o) => clampParams({ ...o, [key]: v }))
  const choose = (id: string) => {
    setMat(id)
    setP((o) => clampParams({ ...o, ...fromPreset(id) }))
  }
  const R = run.current
  const CR = crun.current
  const start = () => {
    if (R.broken) run.current = newSteel()
    run.current.auto = -1
    run.current.dir = 1
    setTick((t) => t + 1)
  }
  const unload = () => {
    if (R.broken || R.pt.s <= 0) return
    R.auto = -1
    R.dir = -1
    setTick((t) => t + 1)
  }
  const pause = () => {
    R.dir = 0
    R.auto = -1
    setTick((t) => t + 1)
  }
  const autoCycle = () => {
    run.current = newSteel()
    run.current.auto = 0
    run.current.dir = 1
    setTick((t) => t + 1)
  }
  const startConc = () => {
    if (CR.broken) crun.current = newConc()
    crun.current.running = true
    setTick((t) => t + 1)
  }

  // drag crosshead: geser vertikal = ubah perpanjangan
  const drag = useRef<{ y: number; e: number } | null>(null)
  const steelSetup = setup === 'tarik' || setup === 'siklus'
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (setup === 'banding') {
      const r = e.currentTarget.getBoundingClientRect()
      const x = e.clientX - r.left
      const i = hits.current.findIndex(([a, b]) => x >= a && x < b)
      if (i >= 0) choose(STEELS[i].id)
      return
    }
    if (!steelSetup || R.broken) return
    e.currentTarget.setPointerCapture(e.pointerId)
    R.dir = 0
    R.auto = -1
    drag.current = { y: e.clientY, e: R.e }
    setGrabbing(true)
  }
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = e.currentTarget
    if (!drag.current) {
      c.style.cursor = setup === 'banding' ? 'pointer' : steelSetup && !R.broken ? 'ns-resize' : 'default'
      return
    }
    const lay = steelLayout(c.clientWidth, c.clientHeight, {
      spec: { d0, L0, ext: 0, pt: R.pt, brittle: false, lam: 0.5 },
      extMax: eF * L0,
      P: 0,
      sigma: 0,
      e: 0,
      phase: '',
      dir: 0,
      A0,
    })
    // 1 px ≈ ΔL nyata; di daerah elastis perpanjangan sangat kecil, jadi seret diperhalus 20×
    const dy = drag.current.y - e.clientY
    const fine = R.emax < zoomE ? 20 : 1
    stepSteel(Math.max(0, drag.current.e + dy / (lay.extPx * fine)))
  }
  const onUp = () => {
    drag.current = null
    setGrabbing(false)
  }

  const preset = presetById(mat)
  const meas = steelSetup ? analyze(R.data, R.broken) : null
  const tip =
    setup === 'banding'
      ? t('Klik benda uji untuk memilih material. Semua digambar setelah patah pada panjang ukur yang sama.', 'Click a specimen to choose the material. All are drawn after fracture at the same gauge length.')
      : setup === 'beton'
        ? mode === 'tekan'
          ? t('Silinder 150 × 300 mm ditekan dengan laju regangan tetap sampai hancur.', 'A 150 × 300 mm cylinder is compressed at a constant strain rate until crushing.')
          : t('Silinder dibaringkan dan dibebani garis: tarik merata memecah silinder di bidang vertikal.', 'The cylinder is laid on its side and line-loaded: uniform tension splits it along the vertical plane.')
        : t('Seret ke atas/bawah untuk menarik/membongkar (perlahan di daerah elastis), atau pakai tombol.', 'Drag up/down to load/unload (slowly in the elastic range), or use the buttons.')

  return (
    <div className="room">
      <div className="room-bar">
        <a href="#/" className="crumb">
          ← Lobby
        </a>
        <span className="crumb-path">
          {t('Zone Material & Elemen', 'Zone Materials & Elements')} › <b>Room Tensile Test</b>
        </span>
        <Segmented value={setup} options={SETUPS.map((x) => ({ id: x.id, label: x.label, title: x.hint }))} onChange={setSetup} />
        <button className="btn ghost sm" onClick={() => navigator.clipboard?.writeText(location.href)} title={t('Salin tautan eksperimen ini (parameter tersimpan di URL)', 'Copy the link to this experiment (parameters are stored in the URL)')}>
          {t('Salin tautan', 'Copy link')}
        </button>
      </div>

      <div className="room-grid">
        <section className="stage-col">
          <div className="card stage-card">
            <canvas
              ref={stageRef}
              className={`stage ${grabbing ? 'grabbing' : ''}`}
              style={{ height: 500 }}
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
                {setup === 'banding'
                  ? t('Kurva tegangan–regangan teknik tujuh material', 'Engineering stress–strain curves of seven materials')
                  : setup === 'beton'
                    ? mode === 'tekan'
                      ? t('Kurva tegangan–regangan tekan beton', 'Compressive stress–strain curve of concrete')
                      : t('Gaya terhadap waktu dan tegangan di bidang belah', 'Force versus time and stress on the splitting plane')
                    : setup === 'siklus'
                      ? t('Bongkar–muat: garis bongkar sejajar kemiringan elastis', 'Unloading–reloading: unloading lines are parallel to the elastic slope')
                      : t('Kurva tegangan–regangan (σ = P/A0, ε = ΔL/L0)', 'Stress–strain curve (σ = P/A0, ε = ΔL/L0)')}
              </b>
              <span style={{ color: 'var(--mute)', fontSize: 13 }}>
                {setup === 'beton'
                  ? mode === 'tekan'
                    ? 'σ = fc′·n(ε/ε0)/(n − 1 + (ε/ε0)^(nk))'
                    : 'fct = 2P/(πLD)'
                  : setup === 'banding'
                    ? 'U = ∫σ dε'
                    : showTrue
                      ? t('σt = σ(1+ε), εt = ln(1+ε) · leher: σt = P/A', 'σt = σ(1+ε), εt = ln(1+ε) · neck: σt = P/A')
                      : t('kanan: perbesaran daerah elastis & leleh', 'right: magnified elastic & yield region')}
              </span>
            </div>
            <canvas ref={plotRef} className="plot" style={{ height: 290 }} />
          </div>
        </section>

        <aside className="side-col">
          {steelSetup && (
            <div className="card">
              <h3>{t('Uji', 'Test')}</h3>
              <div className="btn-row" style={{ marginTop: 0 }}>
                {R.dir > 0 && !R.broken ? (
                  <button className="btn primary sm" onClick={pause}>
                    {t('Jeda', 'Pause')}
                  </button>
                ) : (
                  <button className="btn primary sm" onClick={start}>
                    {R.broken ? t('Benda uji baru & tarik', 'New specimen & pull') : R.e > 0 ? t('Lanjut tarik', 'Continue pulling') : t('Mulai tarik', 'Start pulling')}
                  </button>
                )}
                <button className="btn ghost sm" onClick={unload} disabled={R.broken || R.pt.s <= 0 || R.dir < 0}>
                  {t('Bongkar', 'Unload')}
                </button>
                {setup === 'siklus' && (
                  <button className="btn ghost sm" onClick={autoCycle} title={t('tarik–bongkar otomatis di beberapa regangan lalu tarik sampai putus', 'automatic load–unload at several strains, then pull to fracture')}>
                    {t('Siklus otomatis', 'Auto cycle')}
                  </button>
                )}
                <button className="btn ghost sm" onClick={resetSteel}>
                  {t('Reset', 'Reset')}
                </button>
              </div>
              <Slider label={t('Laju uji', 'Test speed')} symbol="×" unit="" value={p.v} {...RANGES.v} onChange={set('v')} />
              {setup === 'tarik' && <Check label={t('Tampilkan kurva sebenarnya (true stress–strain)', 'Show true stress–strain curve')} checked={showTrue} onChange={setShowTrue} />}
            </div>
          )}

          {setup === 'beton' && (
            <div className="card">
              <h3>{t('Uji beton', 'Concrete test')}</h3>
              <div style={{ marginBottom: 12 }}>
                <Segmented
                  value={mode}
                  options={[
                    { id: 'tekan', label: t('Tekan silinder', 'Cylinder compression'), title: 'SNI 1974 / ASTM C39' },
                    { id: 'belah', label: t('Tarik belah', 'Split tension'), title: 'SNI 2491 / ASTM C496' },
                  ]}
                  onChange={setMode}
                />
              </div>
              <Slider label={t('Kuat tekan rencana', 'Design compressive strength')} symbol="fc′" unit="MPa" value={p.fc} {...RANGES.fc} onChange={set('fc')} hint={t('K-250 ≈ 21 MPa · K-300 ≈ 25 MPa · beton prategang 40–50 MPa', 'K-250 ≈ 21 MPa · K-300 ≈ 25 MPa · prestressed concrete 40–50 MPa')} />
              <Slider label={t('Laju uji', 'Test speed')} symbol="×" unit="" value={p.v} {...RANGES.v} onChange={set('v')} />
              <div className="btn-row" style={{ marginTop: 0 }}>
                {CR.running ? (
                  <button className="btn primary sm" onClick={() => ((CR.running = false), setTick((t) => t + 1))}>
                    {t('Jeda', 'Pause')}
                  </button>
                ) : (
                  <button className="btn primary sm" onClick={startConc}>
                    {CR.broken ? t('Benda uji baru', 'New specimen') : CR.e > 0 ? t('Lanjut', 'Continue') : t('Mulai uji', 'Start test')}
                  </button>
                )}
                <button className="btn ghost sm" onClick={resetConc}>
                  {t('Reset', 'Reset')}
                </button>
              </div>
            </div>
          )}

          {setup !== 'beton' && (
            <div className="card">
              <h3>{t('Material', 'Material')}</h3>
              <div className="btn-row" style={{ marginTop: 0, marginBottom: 8, flexWrap: 'wrap' }}>
                {STEELS.map((s) => (
                  <button key={s.id} className={`btn sm ${s.id === mat ? 'primary' : 'ghost'}`} onClick={() => choose(s.id)} title={s.note}>
                    {s.label}
                  </button>
                ))}
              </div>
              <small className="slider-hint" style={{ marginTop: 0, marginBottom: 10 }}>
                {preset.note}. {m.kind === 'plateau' ? t('Titik leleh jelas (plateau).', 'Distinct yield point (plateau).') : t('Tanpa plateau: kekuatan leleh pakai offset 0,2%.', 'No plateau: yield strength uses the 0.2% offset.')}
              </small>
              {steelSetup && (
                <>
                  <Slider label={t('Modulus elastisitas', 'Elastic modulus')} symbol="E" unit="GPa" value={p.E} {...RANGES.E} onChange={set('E')} />
                  <Slider label={m.kind === 'plateau' ? t('Tegangan leleh bawah', 'Lower yield stress') : t('Tegangan leleh (offset 0,2%)', 'Yield stress (0.2% offset)')} symbol={m.kind === 'plateau' ? 'ReL' : t('Rp0,2', 'Rp0.2')} unit="MPa" value={p.fy} {...RANGES.fy} onChange={set('fy')} />
                  <Slider label={t('Kuat tarik', 'Tensile strength')} symbol="Rm" unit="MPa" value={p.fu} {...RANGES.fu} onChange={set('fu')} />
                  <Slider label={t('Regangan saat Rm (seragam)', 'Strain at Rm (uniform)')} symbol="εu" unit="%" value={p.eu} {...RANGES.eu} onChange={set('eu')} />
                  <Slider label={t('Perpanjangan putus pada L0 = 5d0', 'Elongation at fracture at L0 = 5d0')} symbol="A5" unit="%" value={p.A} {...RANGES.A} onChange={set('A')} />
                  <Slider label={t('Reduksi luas penampang', 'Reduction of area')} symbol="Z" unit="%" value={p.Z} {...RANGES.Z} onChange={set('Z')} />
                </>
              )}
            </div>
          )}

          {setup !== 'beton' && (
            <div className="card">
              <h3>{t('Benda uji', 'Specimen')}</h3>
              {steelSetup && <Slider label={t('Diameter', 'Diameter')} symbol="d0" unit="mm" value={p.d} {...RANGES.d} onChange={set('d')} />}
              <Slider label={t('Panjang ukur relatif', 'Relative gauge length')} symbol="L0/d0" unit="" value={p.k} {...RANGES.k} onChange={set('k')} hint={steelSetup ? `L0 = ${fmt(L0, 1)} mm · A0 = ${fmt(A0, 1)} mm²` : undefined} />
              <div className="btn-row" style={{ marginTop: 0 }}>
                {GAUGES(d0).map((g) => (
                  <button key={g.label} className="btn ghost sm" title={g.title} onClick={() => set('k')(Math.round(g.k * 10) / 10)}>
                    {g.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="card">
            <h3>{setup === 'banding' ? t('Perbandingan', 'Comparison') : setup === 'siklus' ? t('Siklus bongkar–muat', 'Load–unload cycles') : t('Teori vs terukur', 'Theory vs measured')}</h3>
            {setup === 'tarik' && meas && <TensileTable m={m} k={k} meas={meas} broken={R.broken} A0={A0} d0={d0} mat={mat} nk={nk} />}
            {setup === 'siklus' && meas && <CycleTable m={m} cycles={R.cycles} meas={meas} />}
            {setup === 'banding' && <CompareTable k={k} mat={mat} />}
            {setup === 'beton' && <ConcreteTable mode={mode} fc={fc} run={CR} eEnd={eEnd} />}
          </div>
        </aside>
      </div>

      <Notes setup={setup} mode={mode} />
    </div>
  )
}

function phaseOf(m: Steel, R: SteelRun) {
  if (R.broken) return t('Putus', 'Fractured')
  if (R.e <= 0) return t('Siap — benda uji terpasang', 'Ready — specimen mounted')
  if (R.e < R.emax - 1e-9) return R.pt.s <= 0 ? t('Bongkar penuh — kendur', 'Fully unloaded — slack') : t('Bongkar / muat ulang elastis', 'Elastic unloading / reloading')
  const pt = R.pt
  if (pt.t !== null) return t('Necking — leher mengecil, gaya turun', 'Necking — neck narrows, force drops')
  if (m.kind === 'plateau') {
    if (R.e < eUpper(m)) return t('Elastis (hukum Hooke)', 'Elastic (Hooke’s law)')
    if (pt.luders < 1) return t('Leleh — pita Lüders menjalar', 'Yielding — Lüders band propagates')
    return t('Pengerasan regangan', 'Strain hardening')
  }
  if (R.e < m.fy / m.E) return t('Elastis (hukum Hooke)', 'Elastic (Hooke’s law)')
  return t('Plastis — pengerasan regangan', 'Plastic — strain hardening')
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
        {rows.map(([lab, a, b, u, d = 1], i) => (
          <tr key={i}>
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

function TensileTable(o: { m: Steel; k: number; meas: Measured; broken: boolean; A0: number; d0: number; mat: string; nk: ReturnType<typeof neck> | null }) {
  const { m, meas } = o
  const plate = m.kind === 'plateau'
  const A = elongation(m, o.k)
  // diameter patahan diukur jangka sorong (resolusi 0,05 mm)
  const df = o.d0 * Math.sqrt(1 - (o.nk ? m.Z : 0))
  const dfMeas = Math.round(df / 0.05) * 0.05
  const Zmeas = 1 - (dfMeas / o.d0) ** 2
  const rows: Row[] = [
    ['E', m.E / 1000, meas.E ? meas.E / 1000 : null, 'GPa'],
    ...(plate && m.up > 1 ? ([[t('ReH (leleh atas)', 'ReH (upper yield)'), m.up * m.fy, meas.ReH, 'MPa', 0]] as Row[]) : []),
    plate ? [t('ReL (leleh bawah)', 'ReL (lower yield)'), m.fy, meas.ReL ?? meas.Rp02, 'MPa', 0] : [t('Rp0,2 (offset)', 'Rp0.2 (offset)'), m.fy, meas.Rp02, 'MPa', 0],
    [t('Rm (kuat tarik)', 'Rm (tensile strength)'), m.fu, meas.Rm, 'MPa', 0],
    ['Rm/Re', m.fu / m.fy, meas.Rm && (meas.ReL ?? meas.Rp02) ? meas.Rm / (meas.ReL ?? meas.Rp02)! : null, '', 3],
    [t('Ag (seragam, plastis)', 'Ag (uniform, plastic)'), Ag(m) * 100, meas.Ag !== null ? meas.Ag * 100 : null, '%'],
    [t(`A (putus, L0 = ${fmt(o.k, 1)}d0)`, `A (fracture, L0 = ${fmt(o.k, 1)}d0)`), A * 100, o.broken && meas.A !== null ? meas.A * 100 : null, '%'],
    [t('Z (reduksi luas)', 'Z (area reduction)'), (o.nk ? m.Z : 0) * 100, o.broken ? Zmeas * 100 : null, '%'],
    ['Pmax = Rm·A0', (m.fu * o.A0) / 1000, meas.Rm ? (meas.Rm * o.A0) / 1000 : null, 'kN', 2],
    [t('Ketangguhan U = ∫σdε', 'Toughness U = ∫σdε'), toughness(m, o.k), o.broken ? meas.U : null, 'MJ/m³'],
    [t('Resiliensi fy²/2E', 'Resilience fy²/2E'), resilience(m), null, 'MJ/m³', 3],
  ]
  const ratio = meas.Rm && (meas.ReL ?? meas.Rp02) ? meas.Rm / (meas.ReL ?? meas.Rp02)! : null
  return (
    <>
      <Readout rows={rows} first={t('Model', 'Model')} second={t('Terukur', 'Measured')} />
      {o.nk && (
        <small className="slider-hint" style={{ marginTop: 6 }}>
          {t('Considère: necking mulai saat dσt/dεt = σt, yaitu εt = n = ln(1 + εu) =', 'Considère: necking begins when dσt/dεt = σt, i.e. εt = n = ln(1 + εu) =')} {fmt(o.nk.n, 3)} (Hollomon σt = {fmt(o.nk.K, 0)}·εt^{fmt(o.nk.n, 3)} MPa).{' '}
          {t('Diameter patahan diukur jangka sorong:', 'Fracture diameter measured with calipers:')} {o.broken ? `${fmt(dfMeas, 2)} mm` : '—'}.
        </small>
      )}
      {o.mat === 'bjts420' && ratio !== null && (
        <p style={{ fontSize: 13, margin: '8px 0 0' }}>
          {t('Syarat tulangan gempa (SNI 2052 BjTS 420B): Rm/Re ≥ 1,25 →', 'Seismic reinforcement requirement (SNI 2052 BjTS 420B): Rm/Re ≥ 1.25 →')} <b style={{ color: ratio >= 1.25 ? 'var(--green, #0f5257)' : '#b5452f' }}>{ratio >= 1.25 ? t('memenuhi', 'satisfied') : t('tidak memenuhi', 'not satisfied')}</b>
          {meas.ReL ? t(`, Re ≤ 1,3·420 = 546 MPa → ${meas.ReL <= 546 ? 'memenuhi' : 'tidak memenuhi'}`, `, Re ≤ 1.3·420 = 546 MPa → ${meas.ReL <= 546 ? 'satisfied' : 'not satisfied'}`) : ''}.
        </p>
      )}
      <small className="slider-hint" style={{ marginTop: 6 }}>
        {t('Kolom terukur diolah dari data sel beban (dengan derau) seperti perangkat lunak mesin uji: E dari regresi 10–45% Rm, Rp0,2 dari garis offset, A dari regangan saat putus dikurangi pemulihan elastis.', 'The measured column is processed from load-cell data (with noise) like testing-machine software: E from regression over 10–45% Rm, Rp0.2 from the offset line, A from the strain at fracture minus elastic recovery.')}
      </small>
    </>
  )
}

function CycleTable({ m, cycles, meas }: { m: Steel; cycles: Cycle[]; meas: Measured }) {
  return (
    <>
      {cycles.length === 0 ? (
        <p style={{ fontSize: 13, margin: 0 }}>{t('Tekan "Siklus otomatis", atau tarik lalu "Bongkar" di tengah uji. Tiap bongkar penuh dicatat di sini.', 'Press "Auto cycle", or pull and then "Unload" mid-test. Each full unloading is recorded here.')}</p>
      ) : (
        <table className="readout">
          <thead>
            <tr>
              <th>#</th>
              <th>{t('εmaks', 'εmax')}</th>
              <th>{t('σmaks', 'σmax')}</th>
              <th>{t('εelastis', 'εelastic')}</th>
              <th>{t('εpermanen', 'εpermanent')}</th>
            </tr>
          </thead>
          <tbody>
            {cycles.map((c, i) => (
              <tr key={i}>
                <th>{i + 1}</th>
                <td>
                  {fmt(c.emax * 100, 2)} <small>%</small>
                </td>
                <td>
                  {fmt(c.smax, 0)} <small>MPa</small>
                </td>
                <td>
                  {fmt((c.smax / m.E) * 100, 3)} <small>%</small>
                </td>
                <td>
                  {fmt(c.ep * 100, 2)} <small>%</small>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <table className="readout" style={{ marginTop: 10 }}>
        <tbody>
          <tr>
            <th>{t('E dari data', 'E from data')}</th>
            <td>
              {meas.E ? fmt(meas.E / 1000, 1) : '—'} <small>GPa</small>
            </td>
          </tr>
          <tr>
            <th>{t('Leleh awal (Re / Rp0,2)', 'Initial yield (Re / Rp0.2)')}</th>
            <td>
              {meas.ReL ?? meas.Rp02 ? fmt((meas.ReL ?? meas.Rp02)!, 0) : '—'} <small>MPa</small>
            </td>
          </tr>
          {cycles.length > 0 && (
            <tr>
              <th>{t('Leleh saat muat ulang terakhir', 'Yield at last reload')}</th>
              <td>
                {fmt(cycles[cycles.length - 1].smax, 0)} <small>MPa</small>
              </td>
            </tr>
          )}
        </tbody>
      </table>
      <small className="slider-hint" style={{ marginTop: 6 }}>
        {t('εpermanen = εmaks − σmaks/E: regangan elastis pulih penuh, plastis tetap. Saat dimuat ulang, benda uji elastis sampai σmaks — batas leleh naik (pengerasan dingin), tetapi sisa keuletan berkurang.', 'εpermanent = εmax − σmax/E: elastic strain is fully recovered, plastic strain remains. On reloading, the specimen is elastic up to σmax — the yield limit rises (cold working), but the remaining ductility decreases.')}
      </small>
    </>
  )
}

function CompareTable({ k, mat }: { k: number; mat: string }) {
  return (
    <>
      <table className="readout">
        <thead>
          <tr>
            <th />
            <th>Re</th>
            <th>Rm</th>
            <th>Rm/Re</th>
            <th>A</th>
            <th>U</th>
          </tr>
        </thead>
        <tbody>
          {STEELS.map((s) => {
            const A = elongation(s.m, k)
            return (
              <tr key={s.id} style={s.id === mat ? { background: '#f4f3ee' } : undefined}>
                <th style={{ color: MAT_COL[s.id], fontWeight: 600 }}>{s.label}</th>
                <td>{fmt(s.m.fy, 0)}</td>
                <td>{fmt(s.m.fu, 0)}</td>
                <td>{fmt(s.m.fu / s.m.fy, 2)}</td>
                <td>
                  {fmt(A * 100, 1)}
                  <small>%</small>
                </td>
                <td>{fmt(toughness(s.m, k), 0)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <small className="slider-hint" style={{ marginTop: 6 }}>
        {t('Re dan Rm dalam MPa, U dalam MJ/m³. A berubah dengan panjang ukur: makin panjang L0, makin kecil persentase (leher hanya sepotong pendek) — karena itu standar menetapkan L0 = 5,65√S0.', 'Re and Rm in MPa, U in MJ/m³. A changes with gauge length: the longer L0, the smaller the percentage (the neck is only a short segment) — hence the standard sets L0 = 5.65√S0.')}
      </small>
    </>
  )
}

function ConcreteTable({ mode, fc, run, eEnd }: { mode: ConcMode; fc: number; run: ConcRun; eEnd: number }) {
  const pp = popovicsParams(fc)
  const Acyl = (Math.PI * D_CYL * D_CYL) / 4
  if (mode === 'tekan') {
    let smax = 0
    let eAt = 0
    for (const [e, s] of run.data)
      if (s > smax) {
        smax = s
        eAt = e
      }
    const th = chordModulus((e) => popovics(fc, e), 0.4 * fc)
    const meas = chordFromData(run.data, 0.4 * fc)
    const rows: Row[] = [
      ['fc′ = Pmax/A', fc, run.broken ? smax : null, 'MPa'],
      ['Pmax', (fc * Acyl) / 1000, run.broken ? (smax * Acyl) / 1000 : null, 'kN', 0],
      ['Ec = 4700√fc′', concreteEc(fc) / 1000, null, 'GPa'],
      ['E chord (ASTM C469)', th.E / 1000, meas ? meas.E / 1000 : null, 'GPa'],
      [t('ε0 di puncak', 'ε0 at peak'), pp.e0 * 1000, run.broken ? eAt * 1000 : null, '‰', 3],
      [t('ε akhir uji', 'ε at end of test'), eEnd * 1000, null, '‰', 3],
      [t('n Popovics = 0,8 + fc′/17', 'Popovics n = 0.8 + fc′/17'), pp.n, null, '', 3],
    ]
    return (
      <>
        <Readout rows={rows} first={t('Teori', 'Theory')} second={t('Terukur', 'Measured')} />
        <small className="slider-hint" style={{ marginTop: 6 }}>
          {t('SNI 2847 memakai εcu = 0,003 untuk desain lentur; kurva uji nyata turun setelah puncak di ε0 ≈ 0,002. Beton mutu tinggi lebih getas: cabang turun lebih curam.', 'SNI 2847 uses εcu = 0.003 for flexural design; the real test curve drops after the peak at ε0 ≈ 0.002. High-strength concrete is more brittle: the descending branch is steeper.')}
        </small>
      </>
    )
  }
  let Pmax = 0
  for (const [, P] of run.data) Pmax = Math.max(Pmax, P)
  const fct = splitStrength(fc)
  const rows: Row[] = [
    ['Pmax', (fct * Math.PI * H_CYL * D_CYL) / 2 / 1000, run.broken ? Pmax : null, 'kN', 0],
    ['fct = 2P/(πLD)', fct, run.broken ? splitFromLoad(Pmax * 1000, H_CYL, D_CYL) : null, 'MPa', 2],
    ['fct/fc′', fct / fc, run.broken ? splitFromLoad(Pmax * 1000, H_CYL, D_CYL) / fc : null, '', 3],
    [t('fr = 0,62√fc′ (lentur)', 'fr = 0.62√fc′ (flexure)'), ruptureModulus(fc), null, 'MPa', 2],
  ]
  return (
    <>
      <Readout rows={rows} first={t('Teori', 'Theory')} second={t('Terukur', 'Measured')} />
      <small className="slider-hint" style={{ marginTop: 6 }}>
        {t('Teori fct ≈ 0,56√fc′ (penjelasan SNI 2847 / ACI 318). Kuat tarik beton hanya ±10% kuat tekan — karena itu beton diberi tulangan baja di daerah tarik.', 'Theoretical fct ≈ 0.56√fc′ (SNI 2847 / ACI 318 commentary). The tensile strength of concrete is only about 10% of its compressive strength — hence concrete is reinforced with steel in the tension zone.')}
      </small>
    </>
  )
}

// ---------- catatan ----------

function Notes({ setup, mode }: { setup: Setup; mode: ConcMode }) {
  const concept: React.ReactNode[] = []
  const tryThis: React.ReactNode[] = []
  if (setup === 'tarik') {
    concept.push(
      <>
        <b>{t('Tegangan & regangan teknik', 'Engineering stress & strain')}</b>{' '}
        {t('σ = P/A0 dan ε = ΔL/L0 memakai ukuran semula. Kemiringan awal adalah modulus elastisitas E (hukum Hooke); di sini regangan pulih penuh bila beban dilepas.', 'σ = P/A0 and ε = ΔL/L0 use the original dimensions. The initial slope is the elastic modulus E (Hooke’s law); here the strain is fully recovered when the load is removed.')}
      </>,
      <>
        <b>{t('Leleh:', 'Yielding:')}</b>{' '}
        {t('baja karbon lunak punya leleh atas ReH lalu turun ke leleh bawah ReL, dan meregang di tegangan tetap (plateau) sementara pita Lüders menjalar di sepanjang batang. Baja mutu tinggi dan aluminium tidak punya plateau — kekuatan leleh ditentukan dengan offset 0,2%.', 'mild carbon steel has an upper yield ReH that drops to a lower yield ReL, and stretches at constant stress (plateau) while a Lüders band travels along the bar. High-strength steel and aluminium have no plateau — yield strength is determined by the 0.2% offset.')}
      </>,
      <>
        <b>{t('Pengerasan regangan', 'Strain hardening')}</b>{' '}
        {t('menaikkan tegangan sampai kuat tarik Rm. Setelah itu deformasi terpusat di satu tempat (', 'raises the stress up to the tensile strength Rm. After that, deformation concentrates in one location (')}<b>necking</b>
        {t('): luas leher mengecil lebih cepat daripada material mengeras, sehingga gaya turun walau tegangan sebenarnya di leher terus naik (kriteria Considère).', '): the neck area shrinks faster than the material hardens, so the force drops even though the true stress in the neck keeps rising (Considère criterion).')}
      </>,
      <>
        <b>{t('Keuletan', 'Ductility')}</b>{' '}
        {t('dinyatakan dengan perpanjangan putus A dan reduksi luas Z. Patahan ulet berbentuk mangkuk–kerucut; patahan getas datar tanpa leher.', 'is expressed by the elongation at fracture A and the reduction of area Z. A ductile fracture is cup-and-cone shaped; a brittle fracture is flat with no neck.')}
      </>,
    )
    tryThis.push(t('Tekan "Mulai tarik" pada BJ 41 dan lihat grafik perbesaran: puncak ReH, jatuh ke ReL, lalu plateau sementara pita Lüders menjalar.', 'Press "Start pulling" on BJ 41 and watch the magnified chart: the ReH peak, the drop to ReL, then the plateau while the Lüders band travels.'))
    tryThis.push(t('Centang "kurva sebenarnya": setelah necking kurva teknik turun, tetapi tegangan sebenarnya di leher terus naik sampai putus.', 'Tick "true curve": after necking the engineering curve drops, but the true stress in the neck keeps rising until fracture.'))
    tryThis.push(t('Ganti panjang ukur dari 5d0 ke 10d0: Rm dan Ag tetap, tetapi perpanjangan putus A mengecil — pembanding A harus pada L0 yang sama.', 'Change the gauge length from 5d0 to 10d0: Rm and Ag stay the same, but the elongation at fracture A decreases — A values must be compared at the same L0.'))
    tryThis.push(t('Pilih Besi cor: putus tanpa leher dan tanpa leleh jelas, luas di bawah kurva (ketangguhan) sangat kecil.', 'Choose Cast iron: it fractures without a neck or a distinct yield, and the area under the curve (toughness) is very small.'))
    tryThis.push(t('Turunkan E ke 70 GPa (aluminium): garis elastis jauh lebih landai, regangan leleh tiga kali baja.', 'Lower E to 70 GPa (aluminium): the elastic line is much flatter, and the yield strain is three times that of steel.'))
  } else if (setup === 'siklus') {
    concept.push(
      <>
        <b>{t('Bongkar elastis:', 'Elastic unloading:')}</b>{' '}
        {t('dari titik mana pun di daerah plastis, beban dilepas mengikuti garis lurus berkemiringan E. Regangan elastis σ/E pulih, regangan plastis tetap sebagai', 'from any point in the plastic range, the load is removed along a straight line with slope E. The elastic strain σ/E is recovered, while the plastic strain remains as')}{' '}
        <b>{t('regangan permanen', 'permanent strain')}</b>.
      </>,
      <>
        <b>{t('Muat ulang', 'Reloading')}</b>{' '}
        {t('mengikuti garis yang sama sampai tegangan sebelumnya, lalu melanjutkan kurva semula. Batas leleh efektif naik — prinsip', 'follows the same line up to the previous stress, then continues along the original curve. The effective yield limit rises — the principle of')}{' '}
        <b>{t('pengerasan dingin', 'cold working')}</b>{' '}
        {t('(cold work) pada baja tarik dingin dan kawat prategang — tetapi sisa perpanjangan sampai putus berkurang.', 'in cold-drawn steel and prestressing wire — but the remaining elongation to fracture decreases.')}
      </>,
      <>
        {t('Model ini memakai pengerasan isotropik sederhana: tidak ada efek Bauschinger (leleh tekan lebih rendah setelah tarik) dan tidak ada penuaan regangan (strain ageing) yang memunculkan leleh atas lagi.', 'This model uses simple isotropic hardening: there is no Bauschinger effect (lower compressive yield after tension) and no strain ageing that brings back the upper yield.')}
      </>,
    )
    tryThis.push(t('Tekan "Siklus otomatis" dan perhatikan semua garis bongkar sejajar — kemiringan E tidak berubah oleh deformasi plastis.', 'Press "Auto cycle" and note that all unloading lines are parallel — the slope E is not changed by plastic deformation.'))
    tryThis.push(t('Bongkar di tengah plateau: regangan permanen sudah ada walau tegangan belum naik di atas ReL.', 'Unload in the middle of the plateau: permanent strain already exists even though the stress has not risen above ReL.'))
    tryThis.push(t('Bongkar setelah necking: garis bongkar tetap sejajar E, tetapi gaya yang dipulihkan makin kecil.', 'Unload after necking: the unloading line stays parallel to E, but the recovered force becomes smaller.'))
  } else if (setup === 'banding') {
    concept.push(
      <>
        <b>{t('Kekuatan vs keuletan:', 'Strength vs ductility:')}</b>{' '}
        {t('baja mutu tinggi punya Rm terbesar tetapi perpanjangan lebih kecil; baja lunak lemah tetapi sangat ulet. Ketangguhan U = luas di bawah kurva = energi per volume yang diserap sampai putus.', 'high-strength steel has the largest Rm but smaller elongation; mild steel is weaker but very ductile. Toughness U = area under the curve = energy absorbed per unit volume up to fracture.')}
      </>,
      <>
        <b>Rm/Re</b>{' '}
        {t('(rasio kuat tarik terhadap leleh) penting untuk desain gempa: rasio besar berarti sendi plastis dapat menyebar sebelum putus. SNI 2052 mensyaratkan ≥ 1,25 untuk tulangan BjTS 420B.', '(ratio of tensile strength to yield) is important for seismic design: a large ratio means plastic hinges can spread before fracture. SNI 2052 requires ≥ 1.25 for BjTS 420B reinforcement.')}
      </>,
      <>
        <b>{t('Bahan getas', 'Brittle materials')}</b>{' '}
        {t('(besi cor, beton tarik) putus hampir tanpa regangan plastis: tidak ada peringatan sebelum runtuh, sehingga dirancang dengan faktor keamanan lebih besar.', '(cast iron, concrete in tension) fracture with almost no plastic strain: there is no warning before failure, so they are designed with larger safety factors.')}
      </>,
    )
    tryThis.push(t('Bandingkan BJ 37 dan Mutu tinggi: Rm berlipat dua tetapi batang di panggung jauh lebih pendek setelah putus.', 'Compare BJ 37 and High strength: Rm doubles but the bar on the stage is much shorter after fracture.'))
    tryThis.push(t('Perbesar L0/d0 ke 20: semua perpanjangan putus turun — kecuali besi cor, yang tidak punya leher.', 'Increase L0/d0 to 20: all elongations at fracture drop — except cast iron, which has no neck.'))
    tryThis.push(t('Klik BjTS 420B lalu buka tab Uji Tarik: periksa syarat Rm/Re ≥ 1,25 dari data uji.', 'Click BjTS 420B then open the Tensile Test tab: check the Rm/Re ≥ 1.25 requirement from the test data.'))
  } else {
    concept.push(
      <>
        <b>{t('Beton kuat tekan, lemah tarik.', 'Concrete is strong in compression, weak in tension.')}</b>{' '}
        {t('Kuat tekan fc′ diuji dengan silinder 150 × 300 mm umur 28 hari. Kurva naik tak linear (retak mikro antara pasta dan agregat) sampai puncak di ε ≈ 0,002, lalu turun.', 'The compressive strength fc′ is tested on 150 × 300 mm cylinders at 28 days. The curve rises nonlinearly (micro-cracking between paste and aggregate) to a peak at ε ≈ 0.002, then descends.')}
      </>,
      <>
        <b>{t('Modulus elastisitas', 'Elastic modulus')}</b>{' '}
        {t('SNI 2847: Ec = 4700√fc′. Di laboratorium diukur sebagai modulus chord (ASTM C469) antara ε = 50·10⁻⁶ dan 0,4fc′ — sedikit lebih kecil dari kemiringan awal.', 'SNI 2847: Ec = 4700√fc′. In the laboratory it is measured as the chord modulus (ASTM C469) between ε = 50·10⁻⁶ and 0.4fc′ — slightly smaller than the initial slope.')}
      </>,
      <>
        <b>{t('Uji tarik belah', 'Split tension test')}</b>{' '}
        {t('(Brazil): silinder dibaringkan dan dibebani garis. Teori elastis memberi tarik merata σx = 2P/(πLD) di bidang vertikal, sehingga silinder terbelah dua. Tarik langsung sulit diuji karena jepitan merusak beton.', '(Brazilian): the cylinder is laid on its side and line-loaded. Elastic theory gives uniform tension σx = 2P/(πLD) on the vertical plane, so the cylinder splits in two. Direct tension is hard to test because the grips damage the concrete.')}
      </>,
    )
    if (mode === 'tekan') {
      tryThis.push(t('Jalankan uji tekan: titik merah di grafik kanan adalah modulus chord; bandingkan dengan garis Ec = 4700√fc′.', 'Run the compression test: the red dot on the right chart is the chord modulus; compare it with the line Ec = 4700√fc′.'))
      tryThis.push(t('Naikkan fc′ ke 70 MPa: puncak lebih runcing dan cabang turun lebih curam — beton mutu tinggi lebih getas.', 'Raise fc′ to 70 MPa: the peak is sharper and the descending branch steeper — high-strength concrete is more brittle.'))
      tryThis.push(t('Bandingkan kurva Popovics (data) dengan parabola Hognestad yang sering dipakai di buku beton bertulang.', 'Compare the Popovics curve (data) with the Hognestad parabola often used in reinforced concrete textbooks.'))
    } else {
      tryThis.push(t('Jalankan uji belah: fct terukur ≈ 0,56√fc′, hanya sekitar sepersepuluh fc′.', 'Run the splitting test: the measured fct ≈ 0.56√fc′, only about one tenth of fc′.'))
      tryThis.push(t('Lihat grafik kanan: σx konstan di sepanjang diameter, sedangkan σy tekan sangat besar di dekat bilah beban.', 'See the right chart: σx is constant along the diameter, while the compressive σy is very large near the loading strips.'))
      tryThis.push(t('Naikkan fc′ empat kali: kuat tarik hanya naik dua kali (sebanding √fc′).', 'Raise fc′ fourfold: the tensile strength only doubles (proportional to √fc′).'))
    }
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
