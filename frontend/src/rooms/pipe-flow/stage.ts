// Gambar panggung Room Pipe Flow: profil reservoir–pipa (EGL/HGL), venturimeter, dua pipa paralel.
import { fmt } from '../../lab/chart'
import { C, FONT, FONT_B } from '../../lab/theme'
import { CAV_LIMIT, VALVE_AT, type ParSol, type Prof, type ResSol, type VenturiSol } from './pipe'
import { mm, resSys, type Params } from './model'
import { t } from '../../i18n'

type Ctx = CanvasRenderingContext2D

const WATER = 'rgba(13, 48, 75, 0.14)'
const PIPE_IN = 'rgba(13, 48, 75, 0.10)'

export interface Layout {
  /** apakah (x, y) layar mengenai pegangan puncak pipa */
  hit: (x: number, y: number) => boolean
  /** konversi y layar → elevasi puncak (m) */
  toZ?: (y: number) => number
}

const num = (v: number, d = 2) => fmt(v, d)

function text(ctx: Ctx, s: string, x: number, y: number, color: string, align: CanvasTextAlign = 'left', bold = false) {
  ctx.font = bold ? FONT_B : FONT
  ctx.fillStyle = color
  ctx.textAlign = align
  ctx.textBaseline = 'middle'
  ctx.fillText(s, x, y)
}

function poly(ctx: Ctx, pts: [number, number][], color: string, width: number, dash: number[] = []) {
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.setLineDash(dash)
  ctx.beginPath()
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
  ctx.stroke()
  ctx.setLineDash([])
}

// ---------- Reservoir – pipa ----------

export interface ResStage {
  p: Params
  sol: ResSol
  prof: Prof
  t: number
}

export function drawReservoir(ctx: Ctx, w: number, h: number, s: ResStage): Layout {
  ctx.clearRect(0, 0, w, h)
  const { p, sol, prof } = s
  const sys = resSys(p)
  const L = p.L
  const ml = 56
  const mr = 30
  const mt = 40
  const mb = 40
  const pw = w - ml - mr
  const ph = h - mt - mb
  const zmax = Math.max(p.H, p.zh, 1) * 1.15
  const zmin = -0.06 * zmax
  const X = (x: number) => ml + ((x + 0.12 * L) / (1.12 * L)) * pw
  const Y = (z: number) => mt + ph - ((z - zmin) / (zmax - zmin)) * ph
  const toZ = (y: number) => zmin + ((mt + ph - y) / ph) * (zmax - zmin)

  // reservoir
  ctx.fillStyle = WATER
  ctx.fillRect(X(-0.12 * L), Y(p.H), X(0) - X(-0.12 * L), Y(Math.min(0, p.zi - 1)) - Y(p.H))
  ctx.strokeStyle = C.steel
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(X(-0.12 * L), Y(p.H + 0.04 * zmax))
  ctx.lineTo(X(-0.12 * L), Y(Math.min(0, p.zi - 1)))
  ctx.lineTo(X(0), Y(Math.min(0, p.zi - 1)))
  ctx.lineTo(X(0), Y(p.zi) + 6)
  ctx.moveTo(X(0), Y(p.zi) - 6)
  ctx.lineTo(X(0), Y(p.H + 0.04 * zmax))
  ctx.stroke()
  ctx.strokeStyle = C.navy
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(X(-0.12 * L), Y(p.H))
  ctx.lineTo(X(0), Y(p.H))
  ctx.stroke()
  text(ctx, `H = ${num(p.H, 1)} m`, X(-0.06 * L), Y(p.H) - 10, C.navy, 'center', true)

  // acuan z = 0
  ctx.strokeStyle = C.line
  ctx.setLineDash([3, 4])
  ctx.beginPath()
  ctx.moveTo(ml, Y(0))
  ctx.lineTo(w - mr, Y(0))
  ctx.stroke()
  ctx.setLineDash([])
  text(ctx, t('z = 0 (ujung keluar)', 'z = 0 (outlet)'), w - mr, Y(0) + 11, C.mute, 'right')

  // pipa
  const pts: [number, number][] = []
  for (let i = 0; i <= 200; i++) {
    const x = (L * i) / 200
    pts.push([X(x), Y(prof.z(x))])
  }
  poly(ctx, pts, 'rgba(91,100,112,0.9)', 11)
  poly(ctx, pts, PIPE_IN.replace('0.10', '0.55'), 7)

  // EGL, HGL
  poly(ctx, prof.egl.map(([x, e]) => [X(x), Y(e)] as [number, number]), C.green, 2, [7, 4])
  poly(ctx, prof.hgl.map(([x, e]) => [X(x), Y(e)] as [number, number]), C.navy, 2)
  text(ctx, 'EGL = z + p/γ + V²/2g', X(0.62 * L), Y(sys.H - sol.hin - sol.Sf * 0.62 * L - sol.hvalve) - 12, C.green, 'left', true)
  text(ctx, 'HGL = z + p/γ', X(0.62 * L), Y(sys.H - sol.hin - sol.Sf * 0.62 * L - sol.hvalve - sol.hv) + 14, C.navy, 'left', true)

  // piezometer
  const stations = [0.12, 0.3, 0.5, 0.8].map((f) => f * L)
  stations.push(p.xh * L)
  for (const x of stations) {
    const z = prof.z(x)
    const e = sys.H - sol.hin - sol.Sf * x - (x > VALVE_AT * L ? sol.hvalve : 0) - sol.hv
    ctx.strokeStyle = C.navy
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(X(x), Y(z))
    ctx.lineTo(X(x), Y(e))
    ctx.stroke()
    ctx.fillStyle = C.navy
    ctx.beginPath()
    ctx.arc(X(x), Y(e), 2.5, 0, 2 * Math.PI)
    ctx.fill()
  }

  // katup
  const xv = VALVE_AT * L
  if (p.kv > 0) {
    const vx = X(xv)
    const vy = Y(prof.z(xv))
    ctx.fillStyle = C.orange
    ctx.beginPath()
    ctx.moveTo(vx - 9, vy - 9)
    ctx.lineTo(vx + 9, vy + 9)
    ctx.lineTo(vx + 9, vy - 9)
    ctx.lineTo(vx - 9, vy + 9)
    ctx.closePath()
    ctx.fill()
    text(ctx, `K = ${num(p.kv, 1)}`, vx, vy - 18, C.orange, 'center', true)
  }

  // butiran aliran
  const speed = 18 + 14 * Math.min(8, sol.V)
  for (let i = 0; i < 18; i++) {
    const x = (((s.t * speed * (L / pw) + (i * L) / 18) % L) + L) % L
    ctx.fillStyle = C.orange
    ctx.beginPath()
    ctx.arc(X(x), Y(prof.z(x)), 2.4, 0, 2 * Math.PI)
    ctx.fill()
  }

  // pancaran keluar
  ctx.strokeStyle = C.navy
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(X(L), Y(0))
  ctx.quadraticCurveTo(X(L) + 16, Y(0) - 2, X(L) + 24, Y(-0.05 * zmax))
  ctx.stroke()

  // puncak: pegangan + tekanan
  const hx = X(p.xh * L)
  const hy = Y(p.zh)
  const cav = prof.pmin < CAV_LIMIT
  ctx.fillStyle = C.orange
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(hx, hy, 8, 0, 2 * Math.PI)
  ctx.fill()
  ctx.stroke()
  const pTop = prof.hgl[0] ? sys.H - sol.hin - sol.Sf * p.xh * L - sol.hv - p.zh : 0
  text(ctx, t(`puncak: p/γ = ${num(pTop, 2)} m`, `crest: p/γ = ${num(pTop, 2)} m`), hx, hy - 20, pTop < 0 ? C.red : C.ink, 'center', true)

  if (cav) {
    ctx.fillStyle = 'rgba(181,69,47,0.12)'
    ctx.fillRect(ml, mt - 30, pw, 24)
    text(ctx, t(`Kavitasi: p/γ terendah ${num(prof.pmin, 1)} m < ${num(CAV_LIMIT, 1)} m (tekanan uap) — debit hasil hitung tidak dapat terjadi`, `Cavitation: lowest p/γ ${num(prof.pmin, 1)} m < ${num(CAV_LIMIT, 1)} m (vapour pressure) — the computed discharge cannot occur`), ml + 8, mt - 18, C.red, 'left', true)
  }

  text(ctx, `V = ${num(sol.V, 2)} m/s  ·  Q = ${num(sol.Q * 1000, 1)} L/s  ·  Re = ${fmt(sol.Re, 0)}  ·  f = ${num(sol.f, 4)}`, ml, h - 40, C.ink, 'left', true)
  text(ctx, t('skala vertikal diperbesar', 'vertical scale exaggerated'), w - mr, h - 40, C.mute, 'right')

  return {
    hit: (x, y) => Math.hypot(x - hx, y - hy) < 16,
    toZ,
  }
}

// ---------- Venturimeter ----------

export interface VenStage {
  p: Params
  s: VenturiSol
  t: number
}

export function drawVenturi(ctx: Ctx, w: number, h: number, st: VenStage): Layout {
  ctx.clearRect(0, 0, w, h)
  const { p, s } = st
  const ml = 40
  const mr = 150
  const pw = w - ml - mr
  const axisY = h * 0.68
  const hmax = Math.max(s.E1, s.h1 + 0.1, 1) * 1.15
  const colTop = 40
  const colH = axisY - 24 - colTop
  const sc = colH / hmax
  const wMax = Math.min(0.17 * h, 70)
  const w1 = wMax
  const w2 = Math.max(10, wMax * (p.vD2 / p.vD1))
  const xs = [ml + pw * 0.12, ml + pw * 0.5, ml + pw * 0.88]
  const xa = ml
  const xb = ml + pw

  // badan pipa (lebar sebanding diameter)
  const half = (x: number) => {
    if (x < ml + pw * 0.28) return w1 / 2
    if (x < ml + pw * 0.4) return w1 / 2 + ((w2 - w1) / 2) * ((x - (ml + pw * 0.28)) / (pw * 0.12))
    if (x < ml + pw * 0.6) return w2 / 2
    if (x < ml + pw * 0.8) return w2 / 2 + ((w1 - w2) / 2) * ((x - (ml + pw * 0.6)) / (pw * 0.2))
    return w1 / 2
  }
  ctx.beginPath()
  for (let x = xa; x <= xb; x += 3) ctx.lineTo(x, axisY - half(x))
  for (let x = xb; x >= xa; x -= 3) ctx.lineTo(x, axisY + half(x))
  ctx.closePath()
  ctx.fillStyle = WATER
  ctx.fill()
  ctx.strokeStyle = C.steel
  ctx.lineWidth = 3
  ctx.stroke()

  // butiran (kecepatan layar sebanding V)
  for (let i = 0; i < 26; i++) {
    const ph = (((i / 26) * 4 + st.t * 0.25) % 1 + 1) % 1
    const x = xa + ph * (xb - xa)
    const A = half(xa) / half(x)
    const px = x + 0 * A
    const yo = ((i * 7919) % 100) / 100 - 0.5
    ctx.fillStyle = C.orange
    ctx.beginPath()
    ctx.arc(px, axisY + yo * (half(x) * 1.5), 2.2, 0, 2 * Math.PI)
    ctx.fill()
  }

  // EGL (hijau putus), HGL (biru), piezometer
  const levels = [
    { x: xs[0], hgl: s.h1, egl: s.E1, label: '1' },
    { x: xs[1], hgl: s.h2, egl: s.E2, label: t('2 (leher)', '2 (throat)') },
    { x: xs[2], hgl: s.h3, egl: s.E3, label: '3' },
  ]
  const yL = (v: number) => axisY - 24 - (v - 0) * sc
  poly(ctx, [[xa, yL(s.E1)], [xs[0], yL(s.E1)], [xs[1], yL(s.E2)], [xs[2], yL(s.E3)], [xb, yL(s.E3)]], C.green, 2, [7, 4])
  poly(ctx, [[xa, yL(s.h1)], [xs[0], yL(s.h1)], [xs[1], yL(s.h2)], [xs[2], yL(s.h3)], [xb, yL(s.h3)]], C.navy, 2)
  for (const l of levels) {
    ctx.fillStyle = 'rgba(13,48,75,0.18)'
    ctx.fillRect(l.x - 5, yL(l.hgl), 10, axisY - half(l.x) - yL(l.hgl))
    ctx.strokeStyle = C.steel
    ctx.lineWidth = 2
    ctx.strokeRect(l.x - 5, yL(Math.max(l.hgl, 0)) - 6, 10, axisY - half(l.x) - yL(Math.max(l.hgl, 0)) + 6)
    ctx.strokeStyle = C.green
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(l.x - 14, yL(l.egl))
    ctx.lineTo(l.x + 14, yL(l.egl))
    ctx.stroke()
    text(ctx, `h${l.label[0]} = ${num(l.hgl, 2)} m`, l.x, yL(Math.max(l.hgl, 0)) - 16, C.navy, 'center', true)
  }
  text(ctx, `V₁ = ${num(s.V1, 2)} m/s`, xs[0], axisY + w1 / 2 + 18, C.ink, 'center')
  text(ctx, `V₂ = ${num(s.V2, 2)} m/s`, xs[1], axisY + w1 / 2 + 18, C.ink, 'center', true)
  text(ctx, `V₁ = ${num(s.V1, 2)} m/s`, xs[2], axisY + w1 / 2 + 18, C.ink, 'center')
  text(ctx, 'EGL', xb - 4, yL(s.E3) - 9, C.green, 'right', true)
  text(ctx, 'HGL', xb - 4, yL(s.h3) + 10, C.navy, 'right', true)

  // manometer pipa-U raksa (kanan)
  const ux = w - mr + 40
  const uTop = axisY - w1 / 2 - 6
  const uBot = h - 34
  const uh = Math.min(uBot - uTop - 30, Math.max(8, s.hg * 380))
  const mid = (uTop + uBot) / 2 + 6
  ctx.strokeStyle = C.steel
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(ux, uTop)
  ctx.lineTo(ux, uBot)
  ctx.lineTo(ux + 40, uBot)
  ctx.lineTo(ux + 40, uTop)
  ctx.stroke()
  // raksa: sisi kiri (titik 1, tekanan tinggi) turun, sisi kanan (leher) naik
  ctx.fillStyle = 'rgba(91,100,112,0.55)'
  ctx.fillRect(ux + 1, mid + uh / 2, 38, uBot - mid - uh / 2)
  ctx.fillRect(ux + 1, mid + uh / 2, 4, 0)
  ctx.fillRect(ux + 35, mid - uh / 2, 4, uBot - mid + uh / 2)
  ctx.fillStyle = 'rgba(13,48,75,0.14)'
  ctx.fillRect(ux + 2, uTop, 4, mid + uh / 2 - uTop)
  ctx.fillRect(ux + 34, uTop, 4, mid - uh / 2 - uTop)
  ctx.strokeStyle = C.red
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(ux - 6, mid + uh / 2)
  ctx.lineTo(ux + 46, mid + uh / 2)
  ctx.moveTo(ux - 6, mid - uh / 2)
  ctx.lineTo(ux + 46, mid - uh / 2)
  ctx.stroke()
  text(ctx, `Δh Hg = ${num(s.hg * 1000, 0)} mm`, ux + 20, uBot + 16, C.red, 'center', true)
  text(ctx, t('manometer raksa', 'mercury manometer'), ux + 20, uTop - 10, C.mute, 'center')

  // peringatan kavitasi
  const cav = s.p2abs < 0.24
  text(ctx, t(`Q = ${num(p.vQ, 0)} L/s  ·  Δh = h₁ − h₂ = ${num(s.dhMeas, 2)} m  ·  hilang 1→2 = ${num(s.loss12, 3)} m`, `Q = ${num(p.vQ, 0)} L/s  ·  Δh = h₁ − h₂ = ${num(s.dhMeas, 2)} m  ·  loss 1→2 = ${num(s.loss12, 3)} m`), ml, h - 40, C.ink, 'left', true)
  if (cav) text(ctx, t(`Kavitasi di leher: tekanan absolut ${num(s.p2abs, 2)} m < 0,24 m (uap air)`, `Cavitation at the throat: absolute pressure ${num(s.p2abs, 2)} m < 0.24 m (water vapour)`), ml, 16, C.red, 'left', true)
  void mm
  return { hit: () => false }
}

// ---------- Pipa paralel ----------

export interface ParStage {
  p: Params
  s: ParSol
  t: number
}

export function drawParallel(ctx: Ctx, w: number, h: number, st: ParStage): Layout {
  ctx.clearRect(0, 0, w, h)
  const { p, s } = st
  const ml = 100
  const mr = 100
  const cy = h * 0.5
  const gap = Math.min(110, h * 0.28)
  const ax = ml
  const bx = w - mr
  const maxD = Math.max(p.d1, p.d2)
  const lw = (d: number) => 4 + (d / maxD) * 11

  const ys = [cy - gap, cy + gap]
  const pipes = [
    { y: ys[0], D: p.d1, L: p.l1, Q: s.Q1, V: s.V1, Re: s.Re1, f: s.f1, k: 0, n: '1' },
    { y: ys[1], D: p.d2, L: p.l2, Q: s.Q2, V: s.V2, Re: s.Re2, f: s.f2, k: p.k2, n: '2' },
  ]
  const x0 = ax + 36
  const x1 = bx - 36
  for (const pp of pipes) {
    const path: [number, number][] = [[ax, cy], [x0, pp.y], [x1, pp.y], [bx, cy]]
    poly(ctx, path, 'rgba(91,100,112,0.9)', lw(pp.D) + 4)
    poly(ctx, path, 'rgba(13,48,75,0.35)', lw(pp.D))
    const speed = 0.06 + 0.05 * Math.min(6, pp.V)
    for (let i = 0; i < 14; i++) {
      const f = (((i / 14 + st.t * speed) % 1) + 1) % 1
      // posisi sepanjang jalur
      const segs = [Math.hypot(x0 - ax, pp.y - cy), x1 - x0, Math.hypot(bx - x1, pp.y - cy)]
      const tot = segs[0] + segs[1] + segs[2]
      let d = f * tot
      let px: number
      let py: number
      if (d < segs[0]) {
        px = ax + ((x0 - ax) * d) / segs[0]
        py = cy + ((pp.y - cy) * d) / segs[0]
      } else if (d < segs[0] + segs[1]) {
        d -= segs[0]
        px = x0 + d
        py = pp.y
      } else {
        d -= segs[0] + segs[1]
        px = x1 + ((bx - x1) * d) / segs[2]
        py = pp.y + ((cy - pp.y) * d) / segs[2]
      }
      ctx.fillStyle = C.orange
      ctx.beginPath()
      ctx.arc(px, py, 2.4, 0, 2 * Math.PI)
      ctx.fill()
    }
    if (pp.k > 0) {
      const vx = (x0 + x1) / 2
      ctx.fillStyle = C.orange
      ctx.beginPath()
      ctx.moveTo(vx - 8, pp.y - 8)
      ctx.lineTo(vx + 8, pp.y + 8)
      ctx.lineTo(vx + 8, pp.y - 8)
      ctx.lineTo(vx - 8, pp.y + 8)
      ctx.closePath()
      ctx.fill()
    }
    const above = pp.n === '1' ? -1 : 1
    text(ctx, t(`Pipa ${pp.n}: D = ${num(pp.D, 0)} mm, L = ${num(pp.L, 0)} m`, `Pipe ${pp.n}: D = ${num(pp.D, 0)} mm, L = ${num(pp.L, 0)} m`), (x0 + x1) / 2, pp.y + above * (lw(pp.D) + 26), C.ink, 'center', true)
    text(ctx, `Q = ${num(pp.Q * 1000, 1)} L/s · V = ${num(pp.V, 2)} m/s · f = ${num(pp.f, 4)}`, (x0 + x1) / 2, pp.y + above * (lw(pp.D) + 11), C.navy, 'center')
  }
  for (const [x, n] of [[ax, 'A'], [bx, 'B']] as const) {
    ctx.fillStyle = C.navy
    ctx.beginPath()
    ctx.arc(x, cy, 7, 0, 2 * Math.PI)
    ctx.fill()
    text(ctx, n, x, cy - 18, C.navy, 'center', true)
  }
  text(ctx, `Qt = ${num(p.qT, 0)} L/s`, ax - 12, cy, C.ink, 'right', true)
  text(ctx, `Qt = ${num(p.qT, 0)} L/s`, bx + 12, cy, C.ink, 'left', true)
  text(ctx, t(`hf(A–B) = ${num(s.h, 2)} m  (sama untuk kedua pipa)`, `hf(A–B) = ${num(s.h, 2)} m  (same for both pipes)`), w / 2, cy, C.red, 'center', true)
  text(ctx, t(`Pangsa pipa 1 = ${num((s.Q1 / (s.Q1 + s.Q2)) * 100, 1)} %`, `Pipe 1 share = ${num((s.Q1 / (s.Q1 + s.Q2)) * 100, 1)} %`), ml, h - 40, C.ink, 'left', true)
  return { hit: () => false }
}
