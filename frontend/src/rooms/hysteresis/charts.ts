// Grafik Room Hysteresis: kurva histeresis dengan arsiran luas loop, dan neraca energi bertumpuk.
import { chart, type Dot, type Mark, type Series } from '../../lab/chart'
import { C } from '../../lab/theme'

type Ctx = CanvasRenderingContext2D
type P = [number, number]

/** Transformasi data → px yang sama dengan chart() tanpa judul. */
function mapper(w: number, h: number, xr: [number, number], yr: [number, number]) {
  const L = 54
  const R = 12
  const T = 24
  const B = 34
  const pw = w - L - R
  const ph = h - T - B
  return {
    px: (x: number) => L + ((x - xr[0]) / (xr[1] - xr[0])) * pw,
    py: (y: number) => T + ((yr[1] - y) / (yr[1] - yr[0])) * ph,
    clip: (ctx: Ctx) => {
      ctx.beginPath()
      ctx.rect(L, T, pw, ph)
      ctx.clip()
    },
  }
}

export interface LoopInput {
  xr: [number, number]
  yr: [number, number]
  xlabel: string
  ylabel: string
  history: P[]
  recent: P[]
  /** Loop yang diarsir (luas = energi terdisipasi). */
  fill: P[]
  backbone: P[]
  cur?: P
  hmarks?: Mark[]
  extra?: Series[]
  dots?: Dot[]
  labels: { history: string; recent: string; backbone: string }
}

export function drawLoop(ctx: Ctx, w: number, h: number, o: LoopInput) {
  ctx.clearRect(0, 0, w, h)
  const m = mapper(w, h, o.xr, o.yr)
  // arsiran dulu agar garis tetap tegas di atasnya
  if (o.fill.length > 2) {
    ctx.save()
    m.clip(ctx)
    ctx.fillStyle = 'rgba(237,141,59,0.28)'
    ctx.beginPath()
    o.fill.forEach(([x, y], i) => (i ? ctx.lineTo(m.px(x), m.py(y)) : ctx.moveTo(m.px(x), m.py(y))))
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  }
  const dots: Dot[] = [...(o.dots ?? [])]
  if (o.cur) dots.push({ x: o.cur[0], y: o.cur[1], color: C.red, r: 5 })
  chart(ctx, 0, 0, w, h, {
    x: o.xr,
    y: o.yr,
    xlabel: o.xlabel,
    ylabel: o.ylabel,
    series: [
      { pts: o.backbone, color: C.mute, width: 1.2, dash: [5, 4], label: o.labels.backbone },
      { pts: o.history, color: C.greenSoft, width: 1.2, label: o.labels.history },
      ...(o.extra ?? []),
      { pts: o.recent, color: C.navy, width: 2.2, label: o.labels.recent },
    ],
    hmarks: o.hmarks,
    vmarks: [{ v: 0, color: C.line }],
    dots,
  })
}

export interface EnergyInput {
  t: number[]
  EK: number[]
  ES: number[]
  ED: number[]
  EH: number[]
  EI: number[]
  tMax: number
  eMax: number
  tNow: number
  labels: { EI: string; EH: string; ED: string; ES: string; EK: string }
  xlabel: string
  ylabel: string
}

export function drawEnergy(ctx: Ctx, w: number, h: number, o: EnergyInput) {
  ctx.clearRect(0, 0, w, h)
  const xr: [number, number] = [0, o.tMax]
  const yr: [number, number] = [0, o.eMax]
  const layers: { data: number[]; color: string; label: string }[] = [
    { data: o.EH, color: C.orange, label: o.labels.EH },
    { data: o.ED, color: C.green, label: o.labels.ED },
    { data: o.ES, color: C.steel, label: o.labels.ES },
    { data: o.EK, color: C.navy, label: o.labels.EK },
  ]
  const m = mapper(w, h, xr, yr)
  const n = o.t.length
  if (n > 1) {
    ctx.save()
    m.clip(ctx)
    const lo = new Array<number>(n).fill(0)
    for (const L of layers) {
      const hi = lo.map((v, i) => v + Math.max(0, L.data[i]))
      ctx.fillStyle = L.color
      ctx.globalAlpha = 0.55
      ctx.beginPath()
      for (let i = 0; i < n; i++) ctx[i ? 'lineTo' : 'moveTo'](m.px(o.t[i]), m.py(hi[i]))
      for (let i = n - 1; i >= 0; i--) ctx.lineTo(m.px(o.t[i]), m.py(lo[i]))
      ctx.closePath()
      ctx.fill()
      for (let i = 0; i < n; i++) lo[i] = hi[i]
    }
    ctx.restore()
  }
  chart(ctx, 0, 0, w, h, {
    x: xr,
    y: yr,
    xlabel: o.xlabel,
    ylabel: o.ylabel,
    series: [
      ...layers.map((L) => ({ pts: [] as P[], color: L.color, label: L.label })),
      { pts: o.t.map((tt, i) => [tt, o.EI[i]] as P), color: C.ink, width: 2, label: o.labels.EI },
    ],
    vmarks: o.tNow < o.tMax ? [{ v: o.tNow, color: C.mute }] : [],
  })
}
