import { useEffect, useMemo, useRef, useState } from 'react'
import { fitCanvas } from '../../lab/draw'
import { chart, fmt } from '../../lab/chart'
import { agAt, duration, G, groundMotion, MOTIONS, sdofResponse, synth, type MotionKind } from '../../lab/ground'
import {
  backbone,
  energyParts,
  hystInit,
  hystMove,
  inelInit,
  inelStep,
  protocolAt,
  protocolLevels,
  recoverable,
  steadyLoop,
  xiBilinear,
  type HystModel,
  type HystParams,
  type HystState,
  type InelasticState,
} from '../../lab/hysteresis'
import { C } from '../../lab/theme'
import { Segmented, Slider } from '../../ui/controls'
import { drawEnergy, drawLoop } from './charts'
import { COL_L, defaults, DY, MASS_T, MODELS, parseQuery, RANGES, REPS, SETUPS, specimen, TAIL, toQuery, VY, type Axis, type Params, type Setup } from './model'
import { drawStage, targetScale } from './stage'
import { lang, t } from '../../i18n'

type P = [number, number]
const H = 1 / 2000 // langkah integrasi gempa (s)
const CYC_VEL = 6 // kecepatan aktuator tetap, Δy per detik (1×): siklus kecil cepat, siklus besar lambat
const LOOP_RATE = 0.3 // siklus per detik untuk animasi loop stabil

interface CycleRec {
  mu: number
  ED: number
  xi: number
  kSec: number
}

interface CycRun {
  tau: number
  s: HystState
  hist: P[] // (u m, F kN)
  cycStart: number
  cycle: number
  ED: number
  EDcyc0: number
  up: number
  un: number
  Fp: number
  Fn: number
  cycles: CycleRec[]
  edHist: P[] // (τ, ED kJ)
  done: boolean
}

interface QuakeRun {
  t: number
  s: InelasticState
  hist: P[] // (u m, F per massa)
  en: { t: number[]; EK: number[]; ES: number[]; ED: number[]; EH: number[]; EI: number[] }
  umax: number
  done: boolean
}

const freshCyc = (hp: HystParams): CycRun => ({
  tau: 0,
  s: hystInit(hp),
  hist: [[0, 0]],
  cycStart: 0,
  cycle: 0,
  ED: 0,
  EDcyc0: 0,
  up: 0,
  un: 0,
  Fp: 0,
  Fn: 0,
  cycles: [],
  edHist: [[0, 0]],
  done: false,
})

const freshQuake = (hp: HystParams): QuakeRun => ({
  t: 0,
  s: inelInit(hp),
  hist: [[0, 0]],
  en: { t: [0], EK: [0], ES: [0], ED: [0], EH: [0], EI: [0] },
  umax: 0,
  done: false,
})

interface Readout {
  u: number
  F: number
  tau: number
  cycle: number
  ED: number
  last?: CycleRec
  t: number
  umax: number
  ures: number
  EI: number
  EH: number
  EDv: number
  done: boolean
}

const MU_GRID = Array.from({ length: 37 }, (_, i) => 1 + i * 0.25)

export default function HysteresisRoom({ query, onQuery }: { query: string; onQuery: (q: string) => void }) {
  const init = useMemo(() => parseQuery(query), []) // eslint-disable-line react-hooks/exhaustive-deps
  const [setup, setSetup] = useState<Setup>(init.setup)
  const [p, setP] = useState<Params>(init.params)
  const [running, setRunning] = useState(true)
  const [speed, setSpeed] = useState(1)
  const [read, setRead] = useState<Readout>({ u: 0, F: 0, tau: 0, cycle: 0, ED: 0, t: 0, umax: 0, ures: 0, EI: 0, EH: 0, EDv: 0, done: false })

  // benda uji (uji siklik & loop stabil)
  const hp = useMemo(() => specimen(p), [p.model, p.alpha, p.kappa]) // eslint-disable-line react-hooks/exhaustive-deps
  const levels = useMemo(() => protocolLevels(p.muMax), [p.muMax])
  const loop = useMemo(() => steadyLoop(hp, p.mu), [hp, p.mu])
  const xiCurves = useMemo(() => {
    const out: Record<HystModel, P[]> = { elastic: [], bilinear: [], takeda: [], pinching: [] }
    for (const m of MODELS) {
      const h2: HystParams = { ...hp, model: m.id }
      out[m.id] = MU_GRID.map((mu) => [mu, steadyLoop(h2, mu, 240).xi * 100] as P)
    }
    return out
  }, [hp])

  // SDOF gempa (per satuan massa)
  const rec = useMemo(() => synth(p.rec, p.pga, p.seed), [p.rec, p.pga, p.seed])
  const gm = useMemo(() => groundMotion(rec), [rec])
  const dur = duration(rec)
  const w0 = (2 * Math.PI) / p.T
  const Sd = useMemo(() => sdofResponse(rec, p.T, p.z).Sd, [rec, p.T, p.z])
  const Fe = w0 * w0 * Sd // per massa (m/s²)
  const hq = useMemo<HystParams>(
    () => ({ model: p.model, k: w0 * w0, Fy: Fe / p.R, alpha: p.alpha, beta: 0.4, kappa: p.kappa }),
    [p.model, p.alpha, p.kappa, p.R, w0, Fe],
  )

  const live = useRef({ setup, p, hp, hq, levels, loop, rec, gm, dur, running, speed, Sd, Fe })
  live.current = { setup, p, hp, hq, levels, loop, rec, gm, dur, running, speed, Sd, Fe }

  const stageRef = useRef<HTMLCanvasElement>(null)
  const loopRef = useRef<HTMLCanvasElement>(null)
  const secRef = useRef<HTMLCanvasElement>(null)
  const cyc = useRef<CycRun>(freshCyc(hp))
  const quake = useRef<QuakeRun>(freshQuake(hq))
  const phase = useRef(0)
  const view = useRef(0)
  const xiRef = useRef(xiCurves)
  xiRef.current = xiCurves

  const restart = () => {
    cyc.current = freshCyc(live.current.hp)
    quake.current = freshQuake(live.current.hq)
    phase.current = 0
    view.current = 0
    setRunning(true)
  }

  const first = useRef(true)
  useEffect(() => {
    onQuery(toQuery(setup, p))
    if (first.current) {
      first.current = false
      return
    }
    restart()
  }, [setup, p.model, p.alpha, p.kappa, p.muMax, p.rec, p.pga, p.seed, p.T, p.z, p.R]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => onQuery(toQuery(setup, p)), [p.mu, p.ax]) // eslint-disable-line react-hooks/exhaustive-deps

  // ---- loop animasi ----
  useEffect(() => {
    let raf = 0
    let last = performance.now()
    let lastRead = 0
    const frame = (now: number) => {
      const L = live.current
      const dtReal = Math.max(0, Math.min((now - last) / 1000, 0.05)) // rAF bisa memberi timestamp sebelum `last`
      last = now
      const ax: Axis = L.p.ax
      // konversi tampilan: x = Δ (mm) atau θ (rad); y = V (kN) atau M (kNm)
      const X = (u: number, hgt = COL_L) => (ax === 'vd' ? u * 1000 : u / hgt)
      const Y = (V: number, hgt = COL_L) => (ax === 'vd' ? V : V * hgt)
      const xlabel = ax === 'vd' ? t('Δ puncak (mm)', 'top Δ (mm)') : t('θ rotasi (rad)', 'θ rotation (rad)')
      const ylabel = ax === 'vd' ? t('V geser dasar (kN)', 'V base shear (kN)') : t('M dasar (kNm)', 'M base (kNm)')

      let stageIn: Parameters<typeof drawStage>[3] | null = null
      const sc = stageRef.current
      const stW = sc ? sc.clientWidth : 600

      if (L.setup === 'siklik') {
        const r = cyc.current
        const nCyc = L.levels.length * REPS
        if (L.running && !r.done) {
          const sub = 12
          for (let i = 0; i < sub && !r.done; i++) {
            // satu siklus menempuh 4·A → dτ = v·dt / (4·A)
            const A = L.levels[Math.min(L.levels.length - 1, Math.floor(r.tau / REPS))]
            r.tau = Math.min(nCyc, r.tau + (dtReal * L.speed * CYC_VEL) / (4 * A) / sub)
            const pr = protocolAt(L.levels, REPS, r.tau)
            if (pr.cycle !== r.cycle) {
              // siklus selesai → catat ξeq siklus itu
              const ESo = 0.125 * (r.up - r.un) * (r.Fp - r.Fn) // ½·F̄·Δ̄ (rata-rata dua sisi)
              const EDnet = r.ED - recoverable(L.hp, r.s)
              const EDc = EDnet - r.EDcyc0
              const mu = (r.up - r.un) / 2 / DY
              r.cycles.push({ mu, ED: EDc, xi: ESo > 0 ? EDc / (4 * Math.PI * ESo) : 0, kSec: (r.Fp - r.Fn) / (r.up - r.un) / (VY / DY) })
              r.cycle = pr.cycle
              r.cycStart = r.hist.length - 1
              r.EDcyc0 = EDnet
              r.up = r.un = r.Fp = r.Fn = 0
              if (r.tau >= nCyc) r.done = true
            }
            if (r.done) break
            const u0 = r.s.u
            const F0 = r.s.F
            const F = hystMove(L.hp, r.s, pr.mu * DY)
            r.ED += (0.5 * (F + F0) * (r.s.u - u0)) // kN·m = kJ
            r.up = Math.max(r.up, r.s.u)
            r.un = Math.min(r.un, r.s.u)
            r.Fp = Math.max(r.Fp, F)
            r.Fn = Math.min(r.Fn, F)
            const lp = r.hist[r.hist.length - 1]
            if (Math.abs(r.s.u - lp[0]) > DY * 0.04 || Math.abs(F - lp[1]) > VY * 0.015) r.hist.push([r.s.u, F])
          }
          r.edHist.push([r.tau, r.ED - recoverable(L.hp, r.s)])
          if (r.done) {
            r.hist.push([r.s.u, r.s.F])
            setRunning(false)
          }
        }
        const amp = L.p.muMax * DY
        const target = targetScale(stW, amp)
        view.current = target
        stageIn = { u: r.s.u, ue: r.s.F / (VY / DY), V: r.s.F, Vy: VY, L: COL_L, yielding: Math.abs(r.s.u) > DY * 1.001 && Math.abs(r.s.F) >= Math.abs(backbone(L.hp, r.s.u)) - 1e-6 && L.p.model !== 'elastic', yielded: r.s.yielded || (L.p.model === 'bilinear' && r.up > DY), scale: view.current, mode: 'actuator' }

        // grafik loop
        const lc = loopRef.current
        if (lc) {
          const { w, h, ctx } = fitCanvas(lc)
          const Vmax = Math.max(VY * (1 + L.p.alpha * (L.p.muMax - 1)), L.p.model === 'elastic' ? VY * L.p.muMax : 0) * 1.15
          const bb: P[] = []
          for (let i = -60; i <= 60; i++) {
            const u = (i / 60) * amp
            bb.push([X(u), Y(L.p.model === 'elastic' ? (VY / DY) * u : backbone(L.hp, u))])
          }
          const recent = r.hist.slice(r.cycStart).map(([u, F]) => [X(u), Y(F)] as P)
          if (!r.done) recent.push([X(r.s.u), Y(r.s.F)])
          let fillPts = recent
          if (r.done) {
            // arsir siklus terakhir yang utuh
            fillPts = r.hist.slice(r.cycStart).map(([u, F]) => [X(u), Y(F)] as P)
          }
          drawLoop(ctx, w, h, {
            xr: [-X(amp) * 1.08, X(amp) * 1.08],
            yr: [-Y(Vmax), Y(Vmax)],
            xlabel,
            ylabel,
            history: r.hist.slice(0, r.cycStart + 1).map(([u, F]) => [X(u), Y(F)] as P),
            recent,
            fill: fillPts,
            backbone: bb,
            cur: [X(r.s.u), Y(r.s.F)],
            hmarks: L.p.model === 'elastic' ? [] : [{ v: Y(VY), color: C.orange, label: ax === 'vd' ? 'Vy' : 'Mp' }, { v: -Y(VY), color: C.orange }],
            labels: { history: t('siklus sebelumnya', 'previous cycles'), recent: t('siklus sekarang', 'current cycle'), backbone: t('selubung', 'backbone') },
          })
        }
        // grafik energi kumulatif + ξeq per siklus
        const ec = secRef.current
        if (ec) {
          const { w, h, ctx } = fitCanvas(ec)
          ctx.clearRect(0, 0, w, h)
          const half = Math.floor(w / 2)
          const eMax = Math.max(10, ...r.edHist.map((q) => q[1])) * 1.1
          chart(ctx, 0, 0, half, h, {
            x: [0, nCyc],
            y: [0, eMax],
            xlabel: t('siklus ke-', 'cycle no.'),
            ylabel: t('ΣED energi terdisipasi (kJ)', 'ΣED dissipated energy (kJ)'),
            series: [{ pts: r.edHist, color: C.orange, width: 2 }],
            vmarks: L.levels.map((_, i) => ({ v: i * REPS, color: C.grid })),
          })
          const curve = xiRef.current[L.p.model].filter((q) => q[0] <= Math.max(2, L.p.muMax) + 0.01)
          chart(ctx, half, 0, w - half, h, {
            x: [0, Math.max(2, L.p.muMax) + 0.5],
            y: [0, 70],
            xlabel: t('μ amplitudo siklus', 'μ cycle amplitude'),
            ylabel: t('ξeq (%)', 'ξeq (%)'),
            series: [{ pts: curve, color: C.navy, width: 1.5, dash: [5, 3], label: t('loop stabil', 'stable loop') }],
            dots: r.cycles.map((c, i) => ({ x: c.mu, y: c.xi * 100, color: i % REPS === 0 ? C.orange : C.red, r: 4 })),
          })
        }
      } else if (L.setup === 'redaman') {
        const lp = L.loop
        if (L.running) phase.current = (phase.current + dtReal * L.speed * LOOP_RATE) % 1
        const n = lp.pts.length
        const idx = Math.min(n - 1, Math.floor(phase.current * n))
        const [uC, FC] = lp.pts[idx] ?? [0, 0]
        const amp = Math.max(L.p.mu, 2) * DY
        view.current = targetScale(stW, amp)
        stageIn = { u: uC, ue: FC / (VY / DY), V: FC, Vy: VY, L: COL_L, yielding: Math.abs(uC) > DY * 1.001 && Math.abs(FC) >= Math.abs(backbone(L.hp, uC)) - 1e-6 && L.p.model !== 'elastic', yielded: L.p.mu > 1 && L.p.model !== 'elastic', scale: view.current, mode: 'actuator' }

        const lc = loopRef.current
        if (lc) {
          const { w, h, ctx } = fitCanvas(lc)
          const A = L.p.mu * DY
          const Fm = lp.Fmax
          const Vmax = Math.max(Fm, VY) * 1.2
          const bb: P[] = []
          for (let i = -60; i <= 60; i++) {
            const u = (i / 60) * amp * 1.05
            bb.push([X(u), Y(L.p.model === 'elastic' ? (VY / DY) * u : backbone(L.hp, u))])
          }
          const pts = lp.pts.map(([u, F]) => [X(u), Y(F)] as P)
          const tri: P[] = [
            [0, 0],
            [X(A), Y(Fm)],
            [X(A), 0],
            [0, 0],
          ]
          drawLoop(ctx, w, h, {
            xr: [-X(amp) * 1.1, X(amp) * 1.1],
            yr: [-Y(Vmax), Y(Vmax)],
            xlabel,
            ylabel,
            history: [],
            recent: pts,
            fill: pts,
            backbone: bb,
            cur: [X(uC), Y(FC)],
            extra: [
              { pts: tri, color: C.green, width: 1.5, label: t('ESo = ½·F·Δ', 'ESo = ½·F·Δ') },
              { pts: [[X(-A), Y(-Fm)], [X(A), Y(Fm)]], color: C.green, width: 1, dash: [3, 3] },
            ],
            hmarks: L.p.model === 'elastic' ? [] : [{ v: Y(VY), color: C.orange, label: ax === 'vd' ? 'Vy' : 'Mp' }, { v: -Y(VY), color: C.orange }],
            labels: { history: '', recent: t('loop stabil (ED = luas)', 'stable loop (ED = area)'), backbone: t('selubung', 'backbone') },
          })
        }
        const ec = secRef.current
        if (ec) {
          const { w, h, ctx } = fitCanvas(ec)
          ctx.clearRect(0, 0, w, h)
          const cols: Record<HystModel, string> = { elastic: C.mute, bilinear: C.navy, takeda: C.green, pinching: C.orange }
          const xc = xiRef.current
          chart(ctx, 0, 0, w, h, {
            x: [1, 10],
            y: [0, 70],
            xlabel: t('μ daktilitas', 'μ ductility'),
            ylabel: t('ξeq (%)', 'ξeq (%)'),
            series: [
              ...MODELS.filter((m) => m.id !== 'elastic').map((m) => ({ pts: xc[m.id], color: cols[m.id], width: m.id === L.p.model ? 2.6 : 1.3, label: m.label })),
              { pts: MU_GRID.map((mu) => [mu, xiBilinear(mu, 0) * 100] as P), color: C.mute, width: 1, dash: [4, 3], label: t('EPP 2(μ−1)/πμ', 'EPP 2(μ−1)/πμ') },
            ],
            vmarks: [{ v: L.p.mu, color: C.red }],
            dots: [{ x: L.p.mu, y: lp.xi * 100, color: C.red, r: 5, label: `${fmt(lp.xi * 100, 1)}%` }],
          })
        }
      } else {
        // ---- gempa ----
        const r = quake.current
        const tEnd = L.dur + TAIL
        const c = 2 * L.p.z * Math.sqrt(L.hq.k)
        if (L.running && r.t < tEnd) {
          let rem = dtReal * L.speed
          while (rem > 1e-12 && r.t < tEnd) {
            const h = Math.min(H, rem, tEnd - r.t)
            inelStep(L.hq, r.s, c, agAt(L.rec, r.t), agAt(L.rec, r.t + h), h)
            r.t += h
            rem -= h
            r.umax = Math.max(r.umax, Math.abs(r.s.u))
            const lp = r.hist[r.hist.length - 1]
            const uy = L.hq.Fy / L.hq.k
            if (Math.abs(r.s.u - lp[0]) > uy * 0.03 || Math.abs(r.s.h.F - lp[1]) > L.hq.Fy * 0.02) r.hist.push([r.s.u, r.s.h.F])
            if (r.t - r.en.t[r.en.t.length - 1] >= 0.05) {
              const e = energyParts(L.hq, r.s)
              r.en.t.push(r.t)
              r.en.EK.push(e.EK * MASS_T)
              r.en.ES.push(e.ES * MASS_T)
              r.en.EH.push(e.EH * MASS_T)
              r.en.ED.push(r.s.ED * MASS_T)
              r.en.EI.push(r.s.EI * MASS_T)
            }
          }
          if (r.t >= L.dur) r.done = true
          if (r.t >= tEnd) setRunning(false)
        }
        const iD = Math.min(L.gm.d.length - 1, Math.round(r.t / L.rec.dt))
        const dg = r.t <= L.dur ? L.gm.d[iD] : L.gm.d[L.gm.d.length - 1]
        const ampEst = Math.max(L.Sd * 1.3, r.umax, L.gm.pgd * 0.6)
        const target = targetScale(stW, ampEst, 0.12)
        view.current = view.current === 0 || target < view.current ? target : view.current + (target - view.current) * 0.02
        const uyQ = L.hq.Fy / L.hq.k
        stageIn = {
          u: r.s.u,
          ue: r.s.h.F / L.hq.k,
          V: r.s.h.F * MASS_T,
          Vy: L.hq.Fy * MASS_T,
          L: COL_L,
          yielding: L.p.model !== 'elastic' && Math.abs(r.s.u) > uyQ * 1.001 && Math.abs(r.s.h.F) >= Math.abs(backbone(L.hq, r.s.u)) - 1e-9,
          yielded: L.p.model !== 'elastic' && r.umax > uyQ,
          scale: view.current,
          mode: 'mass',
          dg,
        }
        const lc = loopRef.current
        if (lc) {
          const { w, h, ctx } = fitCanvas(lc)
          const amp = Math.max(L.Sd * 1.2, r.umax * 1.1, uyQ * 2)
          const Vm = Math.max(L.p.model === 'elastic' ? L.hq.k * amp : backbone(L.hq, amp), L.hq.Fy) * MASS_T * 1.15
          const Xq = (u: number) => (ax === 'vd' ? u * 100 : u / COL_L)
          const bb: P[] = []
          for (let i = -60; i <= 60; i++) {
            const u = (i / 60) * amp
            bb.push([Xq(u), Y((L.p.model === 'elastic' ? L.hq.k * u : backbone(L.hq, u)) * MASS_T)])
          }
          const pts = r.hist.map(([u, F]) => [Xq(u), Y(F * MASS_T)] as P)
          pts.push([Xq(r.s.u), Y(r.s.h.F * MASS_T)])
          const recentN = Math.max(0, pts.length - 120)
          drawLoop(ctx, w, h, {
            xr: [-Xq(amp), Xq(amp)],
            yr: [-Y(Vm), Y(Vm)],
            xlabel: ax === 'vd' ? t('Δ atap relatif (cm)', 'roof Δ relative (cm)') : t('θ drift (rad)', 'θ drift (rad)'),
            ylabel,
            history: pts.slice(0, recentN + 1),
            recent: pts.slice(recentN),
            fill: [],
            backbone: bb,
            cur: pts[pts.length - 1],
            hmarks:
              L.p.model === 'elastic'
                ? [{ v: Y(L.Fe * MASS_T), color: C.mute, label: 'Ve' }]
                : [
                    { v: Y(L.hq.Fy * MASS_T), color: C.orange, label: ax === 'vd' ? 'Vy = Ve/R' : 'My = Me/R' },
                    { v: -Y(L.hq.Fy * MASS_T), color: C.orange },
                  ],
            extra: [{ pts: [[Xq(L.Sd), -Y(Vm)], [Xq(L.Sd), Y(Vm)]], color: C.steel, width: 1, dash: [2, 4], label: t('Sd elastis', 'elastic Sd') }],
            labels: { history: t('riwayat', 'history'), recent: t('terbaru', 'latest'), backbone: t('selubung', 'backbone') },
          })
        }
        const ec = secRef.current
        if (ec) {
          const { w, h, ctx } = fitCanvas(ec)
          const eMax = Math.max(1, ...r.en.EI) * 1.12
          drawEnergy(ctx, w, h, {
            ...r.en,
            tMax: tEnd,
            eMax,
            tNow: r.t,
            labels: { EI: t('E masukan', 'E input'), EH: t('E histeretik', 'E hysteretic'), ED: t('E redaman viskos', 'E viscous'), ES: t('E regangan', 'E strain'), EK: t('E kinetik', 'E kinetic') },
            xlabel: 't (s)',
            ylabel: t('energi (kJ)', 'energy (kJ)'),
          })
        }
      }

      if (sc && stageIn) {
        const { w, h, ctx } = fitCanvas(sc)
        drawStage(ctx, w, h, stageIn)
      }

      if (now - lastRead > 120) {
        lastRead = now
        const r = cyc.current
        const q = quake.current
        const e = energyParts(L.hq, q.s)
        setRead({
          u: L.setup === 'gempa' ? q.s.u : r.s.u,
          F: L.setup === 'gempa' ? q.s.h.F * MASS_T : r.s.F,
          tau: r.tau,
          cycle: r.cycle,
          ED: r.ED - recoverable(L.hp, r.s),
          last: r.cycles[r.cycles.length - 1],
          t: q.t,
          umax: q.umax,
          ures: q.s.u,
          EI: q.s.EI * MASS_T,
          EH: e.EH * MASS_T,
          EDv: q.s.ED * MASS_T,
          done: L.setup === 'gempa' ? q.t >= L.dur + TAIL - 1e-6 : r.done,
        })
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [])

  const set = (key: keyof Params) => (v: number) => setP((old) => ({ ...old, [key]: v }))
  const isFinished = setup !== 'redaman' && read.done
  const uyQ = hq.Fy / hq.k
  const muQ = read.umax / uyQ
  const nCyc = levels.length * REPS
  const kSecLoop = loop.Fmax / (p.mu * DY) / (VY / DY)
  const mm = (u: number) => `${fmt(u * 1000, 1)} mm`
  const cm = (u: number) => `${fmt(u * 100, 2)} cm`
  const pct = (v: number) => `${fmt(v * 100, 1)}%`

  return (
    <div className="room">
      <div className="room-bar">
        <a href="#/" className="crumb">
          ← Lobby
        </a>
        <span className="crumb-path">
          Zone Vibration &amp; Dynamics › <b>Room Hysteresis</b>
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
            <canvas ref={stageRef} className="stage" style={{ height: 320 }} />
            <div className="stage-live">
              {setup === 'gempa' ? (
                <>
                  <span>t = {fmt(read.t, 2)} s</span>
                  <span>{read.t <= dur ? t(`rekaman ${((read.t / dur) * 100).toFixed(0)}%`, `record ${((read.t / dur) * 100).toFixed(0)}%`) : t('getaran bebas', 'free vibration')}</span>
                </>
              ) : setup === 'siklik' ? (
                <>
                  <span>
                    {t('siklus', 'cycle')} {Math.min(nCyc, read.cycle + 1)} / {nCyc}
                  </span>
                  <span>Δ = {mm(read.u)}</span>
                </>
              ) : (
                <span>μ = {fmt(p.mu, 1)}</span>
              )}
            </div>
          </div>
          <div className="card plot-card">
            <div className="plot-head">
              <b>
                {setup === 'gempa'
                  ? p.ax === 'vd'
                    ? t('Kurva histeresis geser dasar – simpangan atap', 'Hysteresis: base shear – roof displacement')
                    : t('Kurva histeresis momen – rotasi', 'Hysteresis: moment – rotation')
                  : p.ax === 'vd'
                    ? t('Kurva histeresis gaya – simpangan (V–Δ)', 'Hysteresis: force – displacement (V–Δ)')
                    : t('Kurva histeresis momen – rotasi sendi plastis (M–θ)', 'Hysteresis: plastic-hinge moment – rotation (M–θ)')}
              </b>
              <div className="plot-opts">
                <Segmented
                  value={p.ax}
                  options={[
                    { id: 'vd', label: setup === 'gempa' ? 'V–Δ' : 'V–Δ', title: t('gaya geser vs simpangan puncak (level struktur)', 'shear force vs top displacement (structure level)') },
                    { id: 'mt', label: 'M–θ', title: t('momen dasar vs rotasi (level elemen/sendi)', 'base moment vs rotation (element/hinge level)') },
                  ]}
                  onChange={(v: Axis) => setP({ ...p, ax: v })}
                />
              </div>
            </div>
            <canvas ref={loopRef} className="plot" style={{ height: 340 }} />
          </div>
          <div className="card plot-card">
            <div className="plot-head">
              <b>
                {setup === 'siklik'
                  ? t('Energi terdisipasi kumulatif & redaman ekivalen tiap siklus', 'Cumulative dissipated energy & equivalent damping per cycle')
                  : setup === 'redaman'
                    ? t('Redaman viskos ekivalen ξeq vs daktilitas', 'Equivalent viscous damping ξeq vs ductility')
                    : t('Neraca energi: EI = EK + ES + ED + EH', 'Energy balance: EI = EK + ES + ED + EH')}
              </b>
            </div>
            <canvas ref={secRef} className="plot" style={{ height: 260 }} />
          </div>
        </section>

        <aside className="side-col">
          <div className="card">
            <h3>{t('Perilaku histeretik', 'Hysteretic behaviour')}</h3>
            <div className="seg-wrap" style={{ marginBottom: 8 }}>
              <Segmented value={p.model} options={MODELS.map((m) => ({ id: m.id, label: m.label, title: m.hint }))} onChange={(v: HystModel) => setP({ ...p, model: v })} />
            </div>
            <p className="slider-hint" style={{ margin: '0 0 8px' }}>
              {MODELS.find((m) => m.id === p.model)?.hint}
            </p>
            {p.model !== 'elastic' && (
              <Slider label={t('Rasio kekakuan pasca-leleh', 'Post-yield stiffness ratio')} symbol="α" unit="" value={p.alpha} {...RANGES.alpha} onChange={set('alpha')} hint={t('α = 0 → elastis–plastis sempurna', 'α = 0 → elastic–perfectly plastic')} />
            )}
            {p.model === 'pinching' && (
              <Slider label={t('Faktor jepit', 'Pinching factor')} symbol="κ" unit="" value={p.kappa} {...RANGES.kappa} onChange={set('kappa')} hint={t('kecil = loop makin terjepit', 'small = more pinched loops')} />
            )}
          </div>

          {setup === 'siklik' && (
            <div className="card">
              <h3>{t('Protokol beban', 'Loading protocol')}</h3>
              <Slider label={t('Amplitudo maksimum', 'Maximum amplitude')} symbol="μmax" unit="× Δy" value={p.muMax} {...RANGES.muMax} onChange={set('muMax')} />
              <p className="slider-hint" style={{ margin: 0 }}>
                {t('Amplitudo', 'Amplitudes')} ±{levels.map((m) => fmt(m, m % 1 ? 1 : 0)).join(', ')} × Δy, {REPS} {t('siklus tiap amplitudo', 'cycles each')}.{' '}
                {t(`Kolom L = ${COL_L} m, Vy = ${VY} kN, Δy = ${DY * 1000} mm.`, `Column L = ${COL_L} m, Vy = ${VY} kN, Δy = ${DY * 1000} mm.`)}
              </p>
            </div>
          )}
          {setup === 'redaman' && (
            <div className="card">
              <h3>{t('Amplitudo loop', 'Loop amplitude')}</h3>
              <Slider label={t('Daktilitas', 'Ductility')} symbol="μ = Δmax/Δy" unit="" value={p.mu} {...RANGES.mu} onChange={set('mu')} />
            </div>
          )}
          {setup === 'gempa' && (
            <>
              <div className="card">
                <h3>{t('Gempa', 'Earthquake')}</h3>
                <div className="seg-wrap" style={{ marginBottom: 8 }}>
                  <Segmented value={p.rec} options={MOTIONS.map((m) => ({ id: m.id, label: m.label, title: m.hint }))} onChange={(v: MotionKind) => setP({ ...p, rec: v })} />
                </div>
                <Slider label={t('Percepatan puncak', 'Peak acceleration')} symbol="PGA" unit="g" value={p.pga} {...RANGES.pga} onChange={set('pga')} />
                {p.rec !== 'sinus' && (
                  <div className="btn-row">
                    <button className="btn ghost sm" onClick={() => setP({ ...p, seed: (p.seed % 999) + 1 })}>
                      {t('Acak rekaman', 'Randomise record')} (#{p.seed})
                    </button>
                  </div>
                )}
              </div>
              <div className="card">
                <h3>{t('Struktur', 'Structure')}</h3>
                <Slider label={t('Periode elastis', 'Elastic period')} symbol="T" unit="s" value={p.T} {...RANGES.T} onChange={set('T')} />
                <Slider label={t('Rasio redaman viskos', 'Viscous damping ratio')} symbol="ζ" unit="" value={p.z} {...RANGES.z} onChange={set('z')} />
                {p.model !== 'elastic' && (
                  <Slider label={t('Faktor reduksi kekuatan', 'Strength reduction factor')} symbol="R = Ve/Vy" unit="" value={p.R} {...RANGES.R} onChange={set('R')} hint={t('kekuatan leleh = gaya elastis ÷ R', 'yield strength = elastic force ÷ R')} />
                )}
              </div>
            </>
          )}

          <div className="card">
            <h3>{t('Kontrol', 'Controls')}</h3>
            <div className="btn-row">
              <button className="btn primary sm" onClick={() => (isFinished ? restart() : setRunning(!running))}>
                {running ? t('❚❚ Jeda', '❚❚ Pause') : isFinished ? t('⟲ Jalankan lagi', '⟲ Run again') : t('▶ Jalan', '▶ Run')}
              </button>
              <button className="btn ghost sm" onClick={restart}>
                {t('⟲ Ulangi', '⟲ Restart')}
              </button>
              <select className="speed" value={speed} onChange={(e) => setSpeed(Number(e.target.value))} aria-label={t('Kecepatan', 'Speed')}>
                <option value={4}>4×</option>
                <option value={2}>2×</option>
                <option value={1}>1×</option>
                <option value={0.5}>{t('0,5×', '0.5×')}</option>
                <option value={0.25}>{t('0,25×', '0.25×')}</option>
              </select>
            </div>
            <div className="btn-row">
              <button className="btn ghost sm" onClick={() => setP({ ...defaults(), ax: p.ax })}>
                {t('Bawaan', 'Defaults')}
              </button>
            </div>
          </div>

          <div className="card">
            <h3>{t('Hasil', 'Results')}</h3>
            {setup === 'siklik' && (
              <table className="readout">
                <tbody>
                  <tr>
                    <th>Δ / V</th>
                    <td>
                      {mm(read.u)} · {fmt(read.F, 0)} kN
                    </td>
                  </tr>
                  <tr>
                    <th>θ / M</th>
                    <td>
                      {fmt(read.u / COL_L, 4)} rad · {fmt(read.F * COL_L, 0)} kNm
                    </td>
                  </tr>
                  <tr>
                    <th>{t('ΣED terdisipasi', 'ΣED dissipated')}</th>
                    <td>{fmt(read.ED, 1)} kJ</td>
                  </tr>
                  <tr>
                    <th>{t('Siklus terakhir: μ / ED', 'Last cycle: μ / ED')}</th>
                    <td>{read.last ? `${fmt(read.last.mu, 1)} · ${fmt(read.last.ED, 1)} kJ` : '—'}</td>
                  </tr>
                  <tr>
                    <th>{t('ξeq siklus terakhir', 'ξeq last cycle')}</th>
                    <td>{read.last ? pct(read.last.xi) : '—'}</td>
                  </tr>
                  <tr>
                    <th>{t('Kekakuan sekan / awal', 'Secant / initial stiffness')}</th>
                    <td>{read.last ? fmt(read.last.kSec, 2) : '—'}</td>
                  </tr>
                </tbody>
              </table>
            )}
            {setup === 'redaman' && (
              <table className="readout">
                <tbody>
                  <tr>
                    <th>{t('ED luas loop', 'ED loop area')}</th>
                    <td>{fmt(loop.ED, 2)} kJ</td>
                  </tr>
                  <tr>
                    <th>ESo = ½·Fmax·Δmax</th>
                    <td>{fmt(loop.ESo, 2)} kJ</td>
                  </tr>
                  <tr>
                    <th>ξeq = ED / (4π·ESo)</th>
                    <td>{pct(loop.xi)}</td>
                  </tr>
                  <tr>
                    <th>{t('ξeq bilinear analitik', 'analytic bilinear ξeq')}</th>
                    <td>{pct(xiBilinear(p.mu, p.alpha))}</td>
                  </tr>
                  <tr>
                    <th>{t('Kekakuan sekan k_eff / k', 'Secant stiffness k_eff / k')}</th>
                    <td>{fmt(kSecLoop, 3)}</td>
                  </tr>
                  <tr>
                    <th>T_eff / T = √(k / k_eff)</th>
                    <td>{fmt(Math.sqrt(1 / Math.max(kSecLoop, 1e-9)), 2)}</td>
                  </tr>
                </tbody>
              </table>
            )}
            {setup === 'gempa' && (
              <table className="readout">
                <tbody>
                  <tr>
                    <th>{t('Ve elastis = m·ω²·Sd', 'Elastic Ve = m·ω²·Sd')}</th>
                    <td>{fmt(Fe * MASS_T, 0)} kN</td>
                  </tr>
                  <tr>
                    <th>{t('Vy = Ve / R · Δy', 'Vy = Ve / R · Δy')}</th>
                    <td>{p.model === 'elastic' ? '—' : `${fmt(hq.Fy * MASS_T, 0)} kN · ${cm(uyQ)}`}</td>
                  </tr>
                  <tr>
                    <th>{t('Δmax inelastis / Sd elastis', 'Inelastic Δmax / elastic Sd')}</th>
                    <td>
                      {cm(read.umax)} / {cm(Sd)} = {fmt(read.umax / Math.max(Sd, 1e-9), 2)}
                    </td>
                  </tr>
                  <tr>
                    <th>{t('Daktilitas μ = Δmax/Δy', 'Ductility μ = Δmax/Δy')}</th>
                    <td>{p.model === 'elastic' ? '—' : fmt(muQ, 2)}</td>
                  </tr>
                  <tr>
                    <th>{t('Simpangan sisa', 'Residual drift')}</th>
                    <td>{read.done ? cm(read.ures) : '…'}</td>
                  </tr>
                  <tr>
                    <th>{t('E masukan', 'E input')}</th>
                    <td>{fmt(read.EI, 1)} kJ</td>
                  </tr>
                  <tr>
                    <th>{t('Porsi histeretik / viskos', 'Hysteretic / viscous share')}</th>
                    <td>{read.EI > 1e-6 ? `${pct(read.EH / read.EI)} · ${pct(read.EDv / read.EI)}` : '—'}</td>
                  </tr>
                </tbody>
              </table>
            )}
            <p className="slider-hint" style={{ marginTop: 6 }}>
              {setup === 'gempa'
                ? t(`Massa ${MASS_T} ton, tinggi kolom ${COL_L} m (untuk θ dan M). Rekaman sintetis — bukan data gempa nyata. PGA ${fmt(p.pga, 2)} g = ${fmt(p.pga * G, 2)} m/s².`, `Mass ${MASS_T} t, column height ${COL_L} m (for θ and M). Synthetic record — not real earthquake data. PGA ${fmt(p.pga, 2)} g = ${fmt(p.pga * G, 2)} m/s².`)
                : t('Satuan energi: kN·m = kJ. Arsiran oranye = luas loop = energi yang diubah jadi panas/kerusakan.', 'Energy unit: kN·m = kJ. Orange shading = loop area = energy turned into heat/damage.')}
            </p>
          </div>
        </aside>
      </div>

      <Notes setup={setup} />
    </div>
  )
}

function Notes({ setup }: { setup: Setup }) {
  const en = lang === 'en'
  return (
    <div className="notes">
      <div className="card">
        <h3>{t('Catatan konsep', 'Concept notes')}</h3>
        <ul>
          <li>
            {en ? (
              <>
                A <b>hysteresis curve</b> is force vs deformation under back-and-forth loading. The same loop can be plotted at two levels:{' '}
                <b>M–θ</b> (moment–rotation of a plastic hinge, element level) or <b>V–Δ</b> (base shear–top/roof displacement, structure level). For
                this cantilever M = V·L and θ = Δ/L, so both loops have the same shape.
              </>
            ) : (
              <>
                <b>Kurva histeresis</b> = gaya vs deformasi saat dibebani bolak-balik. Loop yang sama bisa digambar di dua level: <b>M–θ</b>
                (momen–rotasi sendi plastis, level elemen) atau <b>V–Δ</b> (geser dasar–simpangan puncak/atap, level struktur). Pada kantilever ini
                M = V·L dan θ = Δ/L, sehingga bentuk kedua loop sama.
              </>
            )}
          </li>
          <li>
            {en ? (
              <>
                The <b>area enclosed by a loop</b> is the energy dissipated in that cycle, <code>ED = ∮F·dΔ</code>. It is turned into heat and damage
                (yielding, cracking, slip) — this is what lets a ductile structure survive an earthquake larger than its elastic strength.
              </>
            ) : (
              <>
                <b>Luas yang dilingkupi loop</b> = energi yang didisipasi pada siklus itu, <code>ED = ∮F·dΔ</code>. Energi ini menjadi panas dan
                kerusakan (leleh, retak, slip) — inilah yang membuat struktur daktail selamat dari gempa yang lebih besar dari kekuatan elastisnya.
              </>
            )}
          </li>
          <li>
            {en ? (
              <>
                <b>Equivalent viscous damping</b> (Jacobsen): <code>ξeq = ED / (4π·ESo)</code>, with ESo = ½·Fmax·Δmax. Used in displacement-based
                design and in capacity-spectrum methods (ATC-40 / FEMA 440).
              </>
            ) : (
              <>
                <b>Redaman viskos ekivalen</b> (Jacobsen): <code>ξeq = ED / (4π·ESo)</code>, dengan ESo = ½·Fmax·Δmax. Dipakai pada desain berbasis
                perpindahan dan metode spektrum kapasitas (ATC-40 / FEMA 440).
              </>
            )}
          </li>
          <li>
            {t(
              'Bilinear (baja) menghasilkan loop paling gemuk. Takeda (beton) melunak saat bongkar sehingga loop lebih ramping. Pinching (geser/sambungan) paling sedikit menyerap energi per siklus.',
              'Bilinear (steel) gives the fattest loops. Takeda (concrete) softens on unloading so loops are slimmer. Pinching (shear/connections) absorbs the least energy per cycle.',
            )}
          </li>
          {setup === 'gempa' && (
            <li>
              {en ? (
                <>
                  <b>Energy balance</b> (relative): input <code>EI = −∫m·üg·du</code> = kinetic + recoverable strain + viscous damping + hysteretic.
                  As R grows, more of the input energy goes into hysteretic energy — i.e. damage. For medium–long T, Δmax inelastic ≈ Sd elastic
                  (the "equal displacement" rule).
                </>
              ) : (
                <>
                  <b>Neraca energi</b> (relatif): masukan <code>EI = −∫m·üg·du</code> = kinetik + regangan terpulihkan + redaman viskos + histeretik.
                  Makin besar R, makin banyak energi masuk menjadi energi histeretik — yaitu kerusakan. Untuk T sedang–panjang, Δmax inelastis ≈ Sd
                  elastis (aturan "simpangan sama").
                </>
              )}
            </li>
          )}
        </ul>
      </div>
      <div className="card">
        <h3>{t('Coba ini', 'Try this')}</h3>
        <ol>
          <li>{t('Pilih Elastis: garis bolak-balik tanpa luas — tidak ada energi terdisipasi. Lalu Bilinear: loop gemuk berarsir.', 'Choose Elastic: a back-and-forth line with no area — no energy dissipated. Then Bilinear: fat shaded loops.')}</li>
          <li>{t('Ganti sumbu V–Δ ↔ M–θ: bentuk loop sama, hanya satuannya berubah.', 'Switch axes V–Δ ↔ M–θ: the loop shape is the same, only the units change.')}</li>
          <li>{t('Takeda dan Pinching: perhatikan kekakuan sekan turun tiap amplitudo dan titik ξeq di bawah kurva bilinear.', 'Takeda and Pinching: note the secant stiffness falling with each amplitude and the ξeq points below the bilinear curve.')}</li>
          <li>{t('Tab Redaman Ekivalen: geser μ dan bandingkan ξeq keempat model dengan rumus EPP 2(μ−1)/πμ.', 'Equivalent Damping tab: drag μ and compare ξeq of the four models with the EPP formula 2(μ−1)/πμ.')}</li>
          <li>{t('Tab Saat Gempa: naikkan R dari 1 ke 6 — porsi energi histeretik naik, Δmax tetap mirip Sd elastis, simpangan sisa muncul.', 'Under Earthquake tab: raise R from 1 to 6 — the hysteretic share rises, Δmax stays close to elastic Sd, residual drift appears.')}</li>
          <li>{t('Pada T = 0,2 s dengan R besar, Δmax inelastis jauh melampaui Sd elastis — aturan simpangan sama tidak berlaku untuk struktur kaku.', 'At T = 0.2 s with a large R, inelastic Δmax far exceeds elastic Sd — the equal-displacement rule fails for stiff structures.')}</li>
        </ol>
      </div>
    </div>
  )
}
