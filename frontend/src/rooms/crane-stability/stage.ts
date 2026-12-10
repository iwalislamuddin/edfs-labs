// Panggung Room Crane Stability.
import { fmt } from '../../lab/chart'
import { arrow } from '../../lab/draw'
import { C, FONT, FONT_B } from '../../lab/theme'
import { t as tr } from '../../i18n'
import { boomTip, corners, GEO, mobile, outriggers, RAD, tower, TW } from './crane'
import { mobileFlat, mobileOf, towerOf, type Params, type Tab } from './model'

type Ctx = CanvasRenderingContext2D
export const LEG = ['#0f5257', '#0d304b', '#ed8d3b', '#661465']
const OK = '#2f9e6b'
const BODY = '#dcd8cb'
const DARK = '#5b6470'

/** tau = sudut guling yang dianimasikan (°; + = ke arah beban/jib). */
export interface StageIn { tab: Tab; p: Params; tau: number }

function text(ctx: Ctx, s: string, x: number, y: number, o: { color?: string; align?: CanvasTextAlign; bold?: boolean } = {}) {
  ctx.font = o.bold ? FONT_B : FONT
  ctx.fillStyle = o.color ?? C.ink
  ctx.textAlign = o.align ?? 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(s, x, y)
}
function line(ctx: Ctx, a: [number, number], b: [number, number], col: string, wd = 2, dash: number[] = []) {
  ctx.save()
  ctx.setLineDash(dash)
  ctx.strokeStyle = col
  ctx.lineWidth = wd
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(a[0], a[1])
  ctx.lineTo(b[0], b[1])
  ctx.stroke()
  ctx.restore()
}
function poly(ctx: Ctx, pts: [number, number][], fill: string, stroke = C.steel) {
  ctx.beginPath()
  pts.forEach((q, j) => (j ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])))
  ctx.closePath()
  ctx.fillStyle = fill
  ctx.fill()
  ctx.strokeStyle = stroke
  ctx.lineWidth = 1.2
  ctx.stroke()
}
function dot(ctx: Ctx, q: [number, number], r: number, col: string) {
  ctx.fillStyle = col
  ctx.beginPath()
  ctx.arc(q[0], q[1], r, 0, Math.PI * 2)
  ctx.fill()
}
function ground(ctx: Ctx, a: [number, number], b: [number, number]) {
  line(ctx, a, b, C.ink, 2)
  const n = Math.floor(Math.hypot(b[0] - a[0], b[1] - a[1]) / 14)
  for (let k = 0; k <= n; k++) {
    const x = a[0] + ((b[0] - a[0]) * k) / n, y = a[1] + ((b[1] - a[1]) * k) / n
    line(ctx, [x, y], [x - 7, y + 8], C.mute, 1)
  }
}

export function drawStage(ctx: Ctx, w: number, h: number, i: StageIn) {
  ctx.fillStyle = C.bg
  ctx.fillRect(0, 0, w, h)
  if (i.tab === 'mobile') mobileStage(ctx, w, h, i)
  else if (i.tab === 'tower') towerStage(ctx, w, h, i)
  else outriggerStage(ctx, w, h, i.p)
}

// ---------- Mobile crane (tampak samping) ----------
function mobileStage(ctx: Ctx, w: number, h: number, { p, tau }: StageIn) {
  const m = mobileOf(p)
  const o = mobile(m)
  const tip = boomTip(m)
  const b = p.sx
  const xmin = -Math.max(b / 2, 4.6) - 1.5, xmax = tip.x + 3
  const top = 70
  const s = Math.min((w - 50) / (xmax - xmin), (h - top - 70) / (tip.z + 2.5))
  const ox = 25 - xmin * s + (w - 50 - (xmax - xmin) * s) / 2
  const gy = h - 56
  const th = p.tilt * RAD, ta = tau * RAD
  const ct = Math.cos(th), st = Math.sin(th)
  // putar terhadap titik guling (outrigger depan untuk tau > 0, belakang untuk tau < 0)
  const piv = tau >= 0 ? b / 2 : -b / 2
  const px = piv * ct, pz = -piv * st
  const ca = Math.cos(ta), sa = Math.sin(ta)
  const Wd = (x: number, z: number): [number, number] => {
    const x1 = x * ct + z * st, z1 = -x * st + z * ct
    const dx = x1 - px, dz = z1 - pz
    return [px + dx * ca + dz * sa, pz - dx * sa + dz * ca]
  }
  const P = (x: number, z: number): [number, number] => { const q = Wd(x, z); return [ox + s * q[0], gy - s * q[1]] }
  const Pg = (x: number): [number, number] => [ox + s * x * ct, gy + s * x * st] // muka tanah (tanpa guling)
  ground(ctx, Pg(xmin), Pg(xmax))
  const box = (x1: number, z1: number, x2: number, z2: number, fill: string) => poly(ctx, [P(x1, z1), P(x2, z1), P(x2, z2), P(x1, z2)], fill)
  // outrigger
  for (const x of [-b / 2, b / 2]) {
    line(ctx, P(x * 0.55, 1.0), P(x, 1.0), DARK, 5)
    line(ctx, P(x, 1.0), P(x, 0.12), DARK, 4)
    box(x - 0.45, 0, x + 0.45, 0.12, DARK)
  }
  // roda (terangkat), carrier, superstruktur, kontra-berat
  for (const x of [-2.4, -1.2, 2.2]) { dot(ctx, P(x, 0.62), s * 0.5, '#3a3f38'); dot(ctx, P(x, 0.62), s * 0.2, '#b9b6a8') }
  box(-3.9, 0.8, 3.4, 1.5, BODY)
  box(2.2, 1.5, 3.4, 2.5, '#eceae1')
  box(-2.6, 1.5, 1.4, 2.7, '#c9d9d6')
  const cwh = 0.5 + p.Wcw / 400
  if (p.Wcw > 0) box(GEO.xcw - 0.8, 1.6, GEO.xcw + 0.8, 1.6 + cwh, '#7d8590')
  // boom
  line(ctx, P(GEO.xf, GEO.zf), P(tip.x, tip.z), C.orange, Math.max(4, s * 0.35))
  dot(ctx, P(GEO.xf, GEO.zf), 4, C.ink)
  // tali angkat dan beban (selalu vertikal dari ujung boom)
  const T = P(tip.x, tip.z)
  const side = 14 + Math.sqrt(p.W) * 1.6
  const lineY = Math.min(gy - 10 - side, T[1] + Math.max(s * 1.2, (tip.z - 3.4) * s))
  if (p.W > 0) {
    line(ctx, T, [T[0], lineY], C.ink, 1.4)
    ctx.fillStyle = LEG[1]
    ctx.fillRect(T[0] - side / 2, lineY, side, side)
    arrow(ctx, T[0], lineY + side + 2, T[0], lineY + side + 40, C.red, 3)
    text(ctx, `W = ${fmt(p.W, 0)} kN`, T[0] + 8, lineY + side + 24, { color: C.red, bold: true })
  }
  dot(ctx, T, 3.5, C.ink)
  // reaksi outrigger
  const reac = (x: number, R: number, label: string) => {
    const q = Pg(x)
    if (R <= 0) { text(ctx, tr(`${label}: terangkat`, `${label}: lifted off`), q[0], q[1] + 22, { align: 'center', color: C.red, bold: true }); return }
    arrow(ctx, q[0], q[1] + 44, q[0], q[1] + 6, OK, 3)
    text(ctx, `${label} = ${fmt(R, 0)} kN`, q[0] + 8, q[1] + 34, { color: OK, bold: true })
  }
  reac(-b / 2, o.Rr, tr('R belakang', 'R rear'))
  reac(b / 2, o.Rf, tr('R depan', 'R front'))
  // titik guling dan radius
  const F = Pg(b / 2)
  ctx.strokeStyle = C.red
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(F[0], F[1], 7, 0, Math.PI * 2)
  ctx.stroke()
  if (Math.abs(tau) < 0.2) {
    const c0 = Pg(0)
    const yd = gy - s * Math.min(tip.z * 0.45, 3.2)
    line(ctx, [c0[0], yd], [T[0], yd], C.mute, 1, [4, 3])
    line(ctx, [c0[0], yd - 5], [c0[0], yd + 5], C.mute, 1)
    line(ctx, [T[0], yd - 5], [T[0], yd + 5], C.mute, 1)
    text(ctx, `R = ${fmt(o.R, 1)} m`, (c0[0] + T[0]) / 2, yd - 9, { align: 'center', color: C.mute })
  }
  const u = o.rated > 0 ? p.W / o.rated : Infinity
  text(ctx,
    o.state === 'back' ? tr('TERGULING KE BELAKANG: kontra-berat terlalu besar untuk beban ini', 'TIPS BACKWARD: the counterweight is too heavy for this load')
      : o.state === 'tip' ? tr(`TERGULING: momen guling ${fmt(o.Mo, 0)} > momen penahan ${fmt(o.Ms, 0)} kN·m`, `TIPS OVER: overturning moment ${fmt(o.Mo, 0)} > stabilising moment ${fmt(o.Ms, 0)} kN·m`)
        : tr(`Momen penahan ${fmt(o.Ms, 0)} kN·m vs guling ${fmt(o.Mo, 0)} kN·m terhadap outrigger depan (lingkaran merah)`, `Stabilising ${fmt(o.Ms, 0)} kN·m vs overturning ${fmt(o.Mo, 0)} kN·m about the front outrigger (red circle)`),
    14, 16, { bold: true, color: o.state === 'tip' || o.state === 'back' ? C.red : C.ink })
  text(ctx, tr(`beban guling ${fmt(o.Wtip, 0)} kN · kapasitas izin (85%) ${fmt(o.rated, 0)} kN · pemakaian ${fmt(100 * u, 0)}%`, `tipping load ${fmt(o.Wtip, 0)} kN · rated capacity (85%) ${fmt(o.rated, 0)} kN · utilisation ${fmt(100 * u, 0)}%`), 14, 36, { color: u > 1 ? C.red : u > 0.85 ? C.orange : OK })
}

// ---------- Tower crane ----------
function towerStage(ctx: Ctx, w: number, h: number, { p, tau }: StageIn) {
  const t = towerOf(p)
  const o = tower(t)
  const top = 64
  const apex = 7
  const s = Math.min((w - 50) / (t.Lj + t.Lc + 6), (h - top - 96) / (t.H + apex + TW.D + 1))
  const ox = 25 + (t.Lc + 3) * s + (w - 50 - (t.Lj + t.Lc + 6) * s) / 2
  const gy = h - 84 - TW.D * s
  const piv = tau >= 0 ? t.B / 2 : -t.B / 2
  const ca = Math.cos(tau * RAD), sa = Math.sin(tau * RAD)
  const P = (x: number, z: number): [number, number] => {
    const dx = x - piv, dz = z + TW.D
    return [ox + s * (piv + dx * ca + dz * sa), gy - s * (-TW.D - dx * sa + dz * ca)]
  }
  ground(ctx, [20, gy], [w - 20, gy])
  // fondasi
  poly(ctx, [P(-t.B / 2, 0), P(t.B / 2, 0), P(t.B / 2, -TW.D), P(-t.B / 2, -TW.D)], '#b9b6a8')
  // menara (rangka)
  const tw2 = 1.0
  const nb = Math.max(4, Math.round(t.H / 4))
  for (let k = 0; k < nb; k++) {
    const z1 = (t.H * k) / nb, z2 = (t.H * (k + 1)) / nb
    line(ctx, P(k % 2 ? -tw2 : tw2, z1), P(k % 2 ? tw2 : -tw2, z2), DARK, 1)
  }
  line(ctx, P(-tw2, 0), P(-tw2, t.H), DARK, 2.4)
  line(ctx, P(tw2, 0), P(tw2, t.H), DARK, 2.4)
  // puncak, jib, kontra-jib, tali penggantung
  const A = P(0, t.H + apex)
  line(ctx, P(-tw2, t.H), A, DARK, 2)
  line(ctx, P(tw2, t.H), A, DARK, 2)
  line(ctx, P(-t.Lc, t.H), P(t.Lj, t.H), C.orange, 4)
  line(ctx, A, P(t.Lj * 0.7, t.H), DARK, 1.2)
  line(ctx, A, P(-t.Lc * 0.85, t.H), DARK, 1.2)
  // kontra-berat
  const cwh = 1.5 + t.Wcw / 120
  poly(ctx, [P(-t.Lc, t.H), P(-t.Lc + 2.4, t.H), P(-t.Lc + 2.4, t.H - cwh), P(-t.Lc, t.H - cwh)], '#7d8590')
  // troli, tali, beban
  const Tr = P(t.r, t.H)
  dot(ctx, Tr, 4, C.ink)
  const side = 12 + Math.sqrt(t.W) * 2
  const ly = Math.min(gy - side - 8, Tr[1] + s * t.H * 0.62)
  if (t.W > 0) {
    line(ctx, Tr, [Tr[0], ly], C.ink, 1.3)
    ctx.fillStyle = LEG[1]
    ctx.fillRect(Tr[0] - side / 2, ly, side, side)
    text(ctx, `W = ${fmt(t.W, 0)} kN`, Tr[0] + side / 2 + 6, ly + side / 2, { color: C.red, bold: true })
  }
  text(ctx, `r = ${fmt(t.r, 0)} m`, Tr[0], Tr[1] - 12, { align: 'center', color: C.mute })
  // angin
  if (Math.abs(t.wind) > 0.5) {
    const q = P(0, (2 * t.H) / 3)
    const d = Math.sign(t.wind) * (24 + Math.abs(t.wind) * 0.5)
    arrow(ctx, q[0] - d - Math.sign(d) * 10, q[1], q[0] - Math.sign(d) * 10, q[1], LEG[3], 3)
    text(ctx, tr(`angin ${fmt(Math.abs(t.wind), 0)} kN`, `wind ${fmt(Math.abs(t.wind), 0)} kN`), q[0] - d - Math.sign(d) * 14, q[1] - 10, { color: LEG[3], bold: true, align: d > 0 ? 'right' : 'left' })
  }
  // diagram tekanan tanah di bawah fondasi
  if (o.state !== 'guling' && Math.abs(tau) < 0.2) {
    const yb = gy + TW.D * s + 4
    const k = 44 / Math.max(o.qmax, 1)
    const heavy = o.e >= 0 ? 1 : -1 // sisi tekanan besar
    const xH = ox + heavy * (t.B / 2) * s
    const xL = xH - heavy * o.contact * s
    poly(ctx, [[xH, yb], [xL, yb], [xL, yb + o.qmin * k], [xH, yb + o.qmax * k]], 'rgba(15,82,87,0.18)', C.green)
    text(ctx, tr(`q maks = ${fmt(o.qmax, 0)} kPa`, `q max = ${fmt(o.qmax, 0)} kPa`), xH + heavy * 8, yb + o.qmax * k - 4, { color: C.green, bold: true, align: heavy > 0 ? 'left' : 'right' })
    text(ctx, o.state === 'angkat' ? tr('terangkat', 'uplift') : `q min = ${fmt(o.qmin, 0)} kPa`, ox - heavy * (t.B / 2) * s - heavy * 8, yb + 8, { color: o.state === 'angkat' ? C.red : C.green, align: heavy > 0 ? 'right' : 'left' })
    // resultan
    const xr = ox + o.e * s
    arrow(ctx, xr, gy - 30, xr, gy + TW.D * s, C.red, 2.6)
    text(ctx, `N = ${fmt(o.N, 0)} kN`, xr + 8, gy - 24, { color: C.red, bold: true })
  }
  text(ctx,
    o.state === 'guling' ? tr('TERGULING: resultan jatuh di luar fondasi (|e| ≥ B/2)', 'OVERTURNS: the resultant falls outside the foundation (|e| ≥ B/2)')
      : tr(`M dasar = ${fmt(o.M, 0)} kN·m (${o.M >= 0 ? 'ke arah jib' : 'ke arah kontra-berat'}) · e = M/N = ${fmt(o.e, 2)} m`, `Base M = ${fmt(o.M, 0)} kN·m (${o.M >= 0 ? 'toward the jib' : 'toward the counterweight'}) · e = M/N = ${fmt(o.e, 2)} m`),
    14, 16, { bold: true, color: o.state === 'guling' ? C.red : C.ink })
  if (o.state !== 'guling')
    text(ctx, tr(`FS guling = ${fmt(o.fs, 2)} · inti B/6 = ${fmt(t.B / 6, 2)} m${o.state === 'angkat' ? ' → resultan di luar inti, sebagian fondasi terangkat' : ''}`, `Overturning FS = ${fmt(o.fs, 2)} · kern B/6 = ${fmt(t.B / 6, 2)} m${o.state === 'angkat' ? ' → resultant outside the kern, part of the foundation lifts' : ''}`), 14, 36, { color: o.fs < 1.5 ? C.red : o.state === 'angkat' ? C.orange : OK })
}

// ---------- Tekanan outrigger (tampak atas) ----------
function outriggerStage(ctx: Ctx, w: number, h: number, p: Params) {
  const m = mobileFlat(p)
  const mo = mobile(m)
  const o = outriggers(mo.N, mo.Mc, p.psi, p.sx, p.sy)
  const pts = corners(p.sx, p.sy)
  const top = 60
  const half = Math.max(mo.R + 1.5, p.sx / 2 + 2.5, p.sy / 2 + 2.5)
  const s = Math.min((h - top - 30) / (2 * half), (w - 40) / (2 * half))
  const cx = w / 2, cy = top + (h - top - 20) / 2
  const Q = (x: number, y: number): [number, number] => [cx + x * s, cy - y * s]
  // lingkaran radius kerja
  ctx.save()
  ctx.setLineDash([5, 5])
  ctx.strokeStyle = C.line
  ctx.lineWidth = 1.4
  ctx.beginPath()
  ctx.arc(cx, cy, mo.R * s, 0, Math.PI * 2)
  ctx.stroke()
  ctx.restore()
  // balok outrigger dan carrier
  for (const [x, y] of pts) line(ctx, Q(x * 0.6, y * 0.35), Q(x, y), DARK, 5)
  poly(ctx, [Q(-4, -1.25), Q(3.4, -1.25), Q(3.4, 1.25), Q(-4, 1.25)], BODY)
  text(ctx, tr('depan →', 'front →'), Q(3.4, 0)[0] + 8, cy, { color: C.mute })
  // superstruktur + boom berputar
  const c = Math.cos(p.psi * RAD), sn = Math.sin(p.psi * RAD)
  const B = (a: number, l: number): [number, number] => Q(a * c - l * sn, a * sn + l * c)
  poly(ctx, [B(-2.6, -1), B(1.4, -1), B(1.4, 1), B(-2.6, 1)], '#c9d9d6')
  if (p.Wcw > 0) poly(ctx, [B(GEO.xcw - 0.8, -1.1), B(GEO.xcw + 0.8, -1.1), B(GEO.xcw + 0.8, 1.1), B(GEO.xcw - 0.8, 1.1)], '#7d8590')
  line(ctx, B(GEO.xf, 0), B(mo.R, 0), C.orange, Math.max(4, s * 0.35))
  const ld = B(mo.R, 0)
  const side = 12 + Math.sqrt(p.W) * 1.4
  ctx.fillStyle = LEG[1]
  ctx.fillRect(ld[0] - side / 2, ld[1] - side / 2, side, side)
  text(ctx, `W = ${fmt(p.W, 0)} kN`, ld[0], ld[1] - side / 2 - 9, { align: 'center', color: C.red, bold: true })
  // resultan (pusat tekanan)
  const e = mo.Mc / mo.N
  const rc = B(e, 0)
  ctx.strokeStyle = C.red
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(rc[0] - 6, rc[1] - 6); ctx.lineTo(rc[0] + 6, rc[1] + 6)
  ctx.moveTo(rc[0] - 6, rc[1] + 6); ctx.lineTo(rc[0] + 6, rc[1] - 6)
  ctx.stroke()
  // pelat dan reaksi
  const A = p.pad * p.pad
  const rmax = Math.max(1, ...o.R)
  pts.forEach(([x, y], j) => {
    const q = Q(x, y)
    const R = o.R[j]
    const pr = R / A
    const col = o.lifted[j] ? C.mute : pr > p.qa ? C.red : pr > 0.8 * p.qa ? C.orange : LEG[0]
    const r = Math.max(6, (p.pad * s) / 2)
    if (!o.lifted[j]) {
      ctx.fillStyle = col
      ctx.globalAlpha = 0.18
      ctx.beginPath()
      ctx.arc(q[0], q[1], r + 26 * Math.sqrt(R / rmax), 0, Math.PI * 2)
      ctx.fill()
      ctx.globalAlpha = 1
    }
    ctx.fillStyle = o.lifted[j] ? '#fff' : col
    ctx.strokeStyle = col
    ctx.lineWidth = 2
    ctx.fillRect(q[0] - r, q[1] - r, 2 * r, 2 * r)
    ctx.strokeRect(q[0] - r, q[1] - r, 2 * r, 2 * r)
    const al: CanvasTextAlign = x > 0 ? 'left' : 'right'
    const dx = (x > 0 ? 1 : -1) * (r + 10), dy = (y > 0 ? -1 : 1) * (r + 14)
    text(ctx, o.lifted[j] ? tr(`${j + 1}: terangkat`, `${j + 1}: lifted off`) : `R${j + 1} = ${fmt(R, 0)} kN`, q[0] + dx, q[1] + dy, { color: col, bold: true, align: al })
    if (!o.lifted[j]) text(ctx, `${fmt(pr, 0)} kPa`, q[0] + dx, q[1] + dy + (y > 0 ? -15 : 15), { color: col, align: al })
  })
  const worst = Math.max(...o.R) / A
  text(ctx,
    o.state === 'guling' ? tr('TERGULING: resultan (×) di luar segi empat outrigger', 'TIPS OVER: the resultant (×) is outside the outrigger rectangle')
      : tr(`Resultan N = ${fmt(mo.N, 0)} kN bergeser e = ${fmt(e, 2)} m ke arah boom (×) · R maks = ${fmt(Math.max(...o.R), 0)} kN`, `Resultant N = ${fmt(mo.N, 0)} kN shifted e = ${fmt(e, 2)} m toward the boom (×) · max R = ${fmt(Math.max(...o.R), 0)} kN`),
    14, 16, { bold: true, color: o.state === 'guling' ? C.red : C.ink })
  if (o.state !== 'guling')
    text(ctx, tr(`tekanan tanah maks ${fmt(worst, 0)} kPa vs izin ${fmt(p.qa, 0)} kPa (${fmt((100 * worst) / p.qa, 0)}%)${o.state === 'angkat' ? ' · satu outrigger terangkat' : ''}`, `max ground pressure ${fmt(worst, 0)} kPa vs allowable ${fmt(p.qa, 0)} kPa (${fmt((100 * worst) / p.qa, 0)}%)${o.state === 'angkat' ? ' · one outrigger lifted off' : ''}`), 14, 36, { color: worst > p.qa ? C.red : o.state === 'angkat' ? C.orange : OK })
}
