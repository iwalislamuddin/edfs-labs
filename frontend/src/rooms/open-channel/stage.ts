// Gambar panggung Room Open Channel: penampang + profil memanjang (seragam), ambang (energi spesifik), loncatan hidrolis.
import { fmt } from '../../lab/chart'
import { C, FONT, FONT_B } from '../../lab/theme'
import { topWidth, yTop, type Bump, type Jump, type Sec } from './chan'
import { t } from '../../i18n'

type Ctx = CanvasRenderingContext2D

const WATER = 'rgba(13, 48, 75, 0.16)'
const WATER_LINE = C.navy
const GROUND = 'rgba(91, 100, 112, 0.35)'

export interface Layout {
  /** pegangan: hit-test dan konversi y layar → kedalaman (m) */
  hit: (x: number, y: number) => boolean
  toDepth?: (y: number) => number
  /** nama nilai yang diseret */
  drag?: 'y1' | 'yt'
}

const num = (v: number, d = 2) => fmt(v, d)

function text(ctx: Ctx, s: string, x: number, y: number, color: string, align: CanvasTextAlign = 'left', bold = false) {
  ctx.font = bold ? FONT_B : FONT
  ctx.fillStyle = color
  ctx.textAlign = align
  ctx.textBaseline = 'middle'
  ctx.fillText(s, x, y)
}

function line(ctx: Ctx, x1: number, y1: number, x2: number, y2: number, color: string, width = 1.5, dash: number[] = []) {
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.setLineDash(dash)
  ctx.beginPath()
  ctx.moveTo(x1, y1)
  ctx.lineTo(x2, y2)
  ctx.stroke()
  ctx.setLineDash([])
}

function dimY(ctx: Ctx, x: number, yTopPx: number, yBotPx: number, label: string, color: string) {
  line(ctx, x, yTopPx, x, yBotPx, color, 1.2)
  for (const yy of [yTopPx, yBotPx]) line(ctx, x - 4, yy, x + 4, yy, color, 1.2)
  text(ctx, label, x + 6, (yTopPx + yBotPx) / 2, color, 'left', true)
}

/** Lebar setengah penampang pada kedalaman t. */
const half = (s: Sec, t: number) => topWidth(s, Math.min(t, yTop(s))) / 2

function sectionPath(ctx: Ctx, s: Sec, y: number, X: (x: number) => number, Y: (d: number) => number) {
  const N = 40
  const ym = s.kind === 'lingkaran' ? Math.min(y, s.D) : y
  ctx.beginPath()
  for (let i = N; i >= 0; i--) {
    const t = (ym * i) / N
    ctx.lineTo(X(-half(s, t)), Y(t))
  }
  for (let i = 0; i <= N; i++) {
    const t = (ym * i) / N
    ctx.lineTo(X(half(s, t)), Y(t))
  }
}

// ---------- Aliran seragam ----------

export interface UniStage {
  s: Sec
  yn: number | null
  yc: number
  Fr: number | null
  S: number
  t: number
  ymaxPlot: number
  Q: number
}

export function drawUniform(ctx: Ctx, w: number, h: number, st: UniStage): Layout {
  ctx.clearRect(0, 0, w, h)
  const { s, yn, yc } = st
  const ymax = Math.max(yn ?? 0, yc, s.kind === 'lingkaran' ? s.D : 0) * 1.4
  const full = s.kind === 'lingkaran' ? s.D * 1.1 : ymax
  const secW = w * 0.36
  const mt = 56
  const mb = 70
  const ph = h - mt - mb
  // skala sama untuk vertikal dan lebar penampang
  const halfMax = half(s, Math.min(full, yTop(s) === Infinity ? full : s.D)) * (s.kind === 'lingkaran' ? 1 : 1)
  const sc = Math.min(ph / full, (secW - 70) / (2 * Math.max(halfMax, 0.5)))
  const cx = secW / 2 + 10
  const base = mt + ph
  const X = (x: number) => cx + x * sc
  const Y = (d: number) => base - d * sc

  // penampang
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, secW + 12, h)
  ctx.clip()
  const wall = s.kind === 'lingkaran' ? s.D : full
  sectionPath(ctx, s, wall, X, Y)
  ctx.strokeStyle = C.steel
  ctx.lineWidth = 3
  ctx.stroke()
  if (yn !== null) {
    sectionPath(ctx, s, yn, X, Y)
    ctx.closePath()
    ctx.fillStyle = WATER
    ctx.fill()
    line(ctx, X(-half(s, yn)), Y(yn), X(half(s, yn)), Y(yn), WATER_LINE, 2)
  }
  ctx.restore()
  if (yn !== null) {
    dimY(ctx, X(half(s, Math.max(yn, 0.0001))) + 14 + (s.kind === 'lingkaran' ? 0 : 0), Y(yn), Y(0), `yn = ${num(yn, 2)} m`, C.navy)
  } else {
    text(ctx, t('Q > kapasitas (penuh)', 'Q > capacity (full)'), cx, mt - 10, C.red, 'center', true)
  }
  const ycx = X(half(s, Math.min(yc, yTop(s) === Infinity ? yc : s.D * 0.99))) + 8
  line(ctx, cx - (X(half(s, yc)) - cx) - 6, Y(yc), ycx, Y(yc), C.orange, 1.5, [5, 4])
  text(ctx, `yc = ${num(yc, 2)} m`, ycx + 4, Y(yc) - 8, C.orange, 'left', true)
  text(ctx, t('Penampang', 'Cross-section'), cx, h - 40, C.mute, 'center')

  // profil memanjang
  const px0 = secW + 40
  const px1 = w - 24
  const slope = 0.04 + 0.1 * Math.min(1, st.S / 20)
  const bed = (x: number) => mt + ph * 0.3 + (x - px0) * slope
  const sc2 = sc
  // tanah
  ctx.fillStyle = GROUND
  ctx.beginPath()
  ctx.moveTo(px0, bed(px0))
  ctx.lineTo(px1, bed(px1))
  ctx.lineTo(px1, bed(px1) + 26)
  ctx.lineTo(px0, bed(px0) + 26)
  ctx.closePath()
  ctx.fill()
  line(ctx, px0, bed(px0), px1, bed(px1), C.steel, 3)
  if (yn !== null) {
    const dpx = Math.min(yn * sc2, ph * 0.5)
    ctx.fillStyle = WATER
    ctx.beginPath()
    ctx.moveTo(px0, bed(px0))
    ctx.lineTo(px1, bed(px1))
    ctx.lineTo(px1, bed(px1) - dpx)
    ctx.lineTo(px0, bed(px0) - dpx)
    ctx.closePath()
    ctx.fill()
    line(ctx, px0, bed(px0) - dpx, px1, bed(px1) - dpx, WATER_LINE, 2)
    // butiran
    const sp = 30 + 40 * Math.min(2, Math.sqrt(st.Fr ?? 0.5))
    for (let i = 0; i < 16; i++) {
      const x = px0 + ((((i / 16) * (px1 - px0) + st.t * sp) % (px1 - px0)) + (px1 - px0)) % (px1 - px0)
      const yy = bed(x) - dpx * (0.15 + 0.7 * (((i * 37) % 10) / 10))
      ctx.fillStyle = C.orange
      ctx.beginPath()
      ctx.arc(x, yy, 2.4, 0, 2 * Math.PI)
      ctx.fill()
    }
  }
  const dyc = yc * sc2
  line(ctx, px0, bed(px0) - dyc, px1, bed(px1) - dyc, C.orange, 1.5, [6, 4])
  text(ctx, t('y = yc (kritis)', 'y = yc (critical)'), px1 - 4, bed(px1) - dyc - 8, C.orange, 'right', true)
  if (yn !== null) text(ctx, 'y = yn (normal)', px0 + 8, bed(px0) - Math.min(yn * sc2, ph * 0.5) - 10, C.navy, 'left', true)
  // kemiringan
  const sx = px0 + (px1 - px0) * 0.5
  text(ctx, `S₀ = ${num(st.S, 2)} ‰`, sx, bed(sx) + 18, C.ink, 'center', true)
  text(ctx, t('Profil memanjang (kemiringan diperbesar)', 'Longitudinal profile (slope exaggerated)'), (px0 + px1) / 2, h - 40, C.mute, 'center')
  const yn_ = yn
  const reg = yn_ === null ? '' : yn_ > yc ? t(`landai (yn > yc): aliran sub-kritis, Fr = ${num(st.Fr ?? 0, 2)}`, `mild (yn > yc): subcritical flow, Fr = ${num(st.Fr ?? 0, 2)}`) : yn_ < yc ? t(`curam (yn < yc): aliran super-kritis, Fr = ${num(st.Fr ?? 0, 2)}`, `steep (yn < yc): supercritical flow, Fr = ${num(st.Fr ?? 0, 2)}`) : t('kritis', 'critical')
  text(ctx, reg, (px0 + px1) / 2, 22, yn_ !== null && yn_ < yc ? C.red : C.green, 'center', true)
  return { hit: () => false }
}

// ---------- Energi spesifik & ambang ----------

export interface EnergyStage {
  s: Sec
  Q: number
  y1: number
  dz: number
  sub: boolean
  bump: Bump
  /** kedalaman hilir setelah ambang (cabang yang sama) */
  yDown: number
  E1: number
  t: number
}

export function drawBump(ctx: Ctx, w: number, h: number, st: EnergyStage): Layout {
  ctx.clearRect(0, 0, w, h)
  const { bump, dz } = st
  const px0 = 24
  const px1 = w - 24
  const mt = 56
  const mb = 70
  const ph = h - mt - mb
  const topVal = Math.max(st.E1, bump.y1new !== null ? bump.y1new : 0, bump.E1, bump.y1 + dz) * 1.18 + 0.1
  const sc = ph / topVal
  const base = mt + ph
  const W = px1 - px0
  // bentuk ambang: ramp 0.30→0.40, datar 0.40→0.60, ramp 0.60→0.70
  const zb = (f: number) => (f < 0.3 ? 0 : f < 0.4 ? dz * ((f - 0.3) / 0.1) : f < 0.6 ? dz : f < 0.7 ? dz * (1 - (f - 0.6) / 0.1) : 0)
  const choked = bump.choked
  const yUp = choked && bump.y1new !== null ? bump.y1new : bump.y1
  const yCrest = bump.y2
  const yDn = st.yDown
  const depth = (f: number) => {
    const sm = (a: number, b: number, v: number) => {
      const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
      return t * t * (3 - 2 * t)
    }
    if (f < 0.5) return yUp + (yCrest - yUp) * sm(0.24, 0.4, f)
    return yCrest + (yDn - yCrest) * sm(0.6, 0.76, f)
  }
  const X = (f: number) => px0 + f * W
  const Y = (z: number) => base - z * sc

  // dasar
  ctx.fillStyle = GROUND
  ctx.beginPath()
  ctx.moveTo(X(0), base + 18)
  for (let i = 0; i <= 120; i++) ctx.lineTo(X(i / 120), Y(zb(i / 120)))
  ctx.lineTo(X(1), base + 18)
  ctx.closePath()
  ctx.fill()
  ctx.strokeStyle = C.steel
  ctx.lineWidth = 3
  ctx.beginPath()
  for (let i = 0; i <= 120; i++) ctx[i ? 'lineTo' : 'moveTo'](X(i / 120), Y(zb(i / 120)))
  ctx.stroke()

  // air
  ctx.fillStyle = WATER
  ctx.beginPath()
  for (let i = 0; i <= 120; i++) ctx.lineTo(X(i / 120), Y(zb(i / 120) + depth(i / 120)))
  for (let i = 120; i >= 0; i--) ctx.lineTo(X(i / 120), Y(zb(i / 120)))
  ctx.closePath()
  ctx.fill()
  ctx.strokeStyle = WATER_LINE
  ctx.lineWidth = 2
  ctx.beginPath()
  for (let i = 0; i <= 120; i++) ctx[i ? 'lineTo' : 'moveTo'](X(i / 120), Y(zb(i / 120) + depth(i / 120)))
  ctx.stroke()

  // garis energi
  const Eline = choked ? bump.Emin + dz : st.E1
  line(ctx, X(0), Y(Eline), X(1), Y(Eline), C.green, 2, [7, 4])
  text(ctx, `EGL: E = ${num(Eline, 2)} m`, X(0.02), Y(Eline) - 9, C.green, 'left', true)

  // butiran
  const speed = 0.05 + 0.08 * Math.min(2, Math.sqrt(Math.max(0, st.Q / 10)))
  for (let i = 0; i < 22; i++) {
    const f = (((i / 22 + st.t * speed) % 1) + 1) % 1
    const d = depth(f)
    const yy = zb(f) + d * (0.15 + 0.7 * (((i * 53) % 10) / 10))
    ctx.fillStyle = C.orange
    ctx.beginPath()
    ctx.arc(X(f), Y(yy), 2.3, 0, 2 * Math.PI)
    ctx.fill()
  }

  // yc di atas ambang
  line(ctx, X(0.36), Y(dz + bump.yc), X(0.64), Y(dz + bump.yc), C.orange, 1.5, [5, 4])
  text(ctx, `yc = ${num(bump.yc, 2)} m`, X(0.5), Y(dz + bump.yc) - 9, C.orange, 'center', true)

  // dimensi
  dimY(ctx, X(0.1), Y(yUp), Y(0), `y₁ = ${num(yUp, 2)} m`, C.navy)
  dimY(ctx, X(0.5), Y(dz + yCrest), Y(dz), `y₂ = ${num(yCrest, 2)} m`, C.navy)
  if (dz > 0) dimY(ctx, X(0.34), Y(dz), Y(0), `Δz = ${num(dz, 2)} m`, C.mute)
  dimY(ctx, X(0.88), Y(yDn), Y(0), `${num(yDn, 2)} m`, C.navy)

  // pegangan: permukaan hulu
  const hx = X(0.1)
  const hy = Y(bump.y1)
  ctx.fillStyle = C.orange
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(hx, hy, 8, 0, 2 * Math.PI)
  ctx.fill()
  ctx.stroke()

  const msg = choked
    ? st.sub
      ? t(`Ambang menyumbat: hulu naik dari ${num(bump.y1, 2)} ke ${num(yUp, 2)} m, kritis di puncak ambang`, `Sill chokes the flow: upstream rises from ${num(bump.y1, 2)} to ${num(yUp, 2)} m, critical at the sill crest`)
      : t('Ambang menyumbat aliran super-kritis: terbentuk loncatan hidrolis di hulu (tidak digambar)', 'Sill chokes the supercritical flow: a hydraulic jump forms upstream (not drawn)')
    : st.sub
      ? t('Aliran sub-kritis: permukaan air TURUN di atas ambang', 'Subcritical flow: the water surface DROPS over the sill')
      : t('Aliran super-kritis: permukaan air NAIK di atas ambang', 'Supercritical flow: the water surface RISES over the sill')
  text(ctx, msg, w / 2, 22, choked ? C.red : C.green, 'center', true)
  text(ctx, t('Tarik titik oranye untuk mengubah kedalaman hulu', 'Drag the orange point to change the upstream depth'), w / 2, h - 40, C.mute, 'center')

  return {
    hit: (x, y) => Math.hypot(x - hx, y - hy) < 16,
    toDepth: (y) => (base - y) / sc,
    drag: 'y1',
  }
}

// ---------- Loncatan hidrolis ----------

export interface JumpStage {
  s: Sec
  y1: number
  yt: number
  jump: Jump
  Q: number
  t: number
}

export function drawJump(ctx: Ctx, w: number, h: number, st: JumpStage): Layout {
  ctx.clearRect(0, 0, w, h)
  const { jump, y1, yt } = st
  const px0 = 24
  const px1 = w - 24
  const mt = 56
  const mb = 70
  const ph = h - mt - mb
  const topVal = Math.max(jump.y2, yt, y1, jump.E1) * 1.16
  const sc = ph / topVal
  const base = mt + ph
  const W = px1 - px0
  const X = (f: number) => px0 + f * W
  const Y = (z: number) => base - z * sc

  // status menurut kedalaman hilir
  const ratio = yt / jump.y2
  const state = ratio < 0.97 ? 'swept' : ratio > 1.03 ? 'drowned' : 'toe'
  const xj = state === 'swept' ? 0.82 : state === 'toe' ? 0.34 : 0.22
  const jl = Math.min(0.26, Math.max(0.1, (jump.Lj * sc) / W))
  const yAfter = state === 'swept' ? yt : state === 'drowned' ? yt : jump.y2
  const sm = (a: number, b: number, v: number) => {
    const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
    return t * t * (3 - 2 * t)
  }
  const depth = (f: number) => {
    if (f < xj) return y1
    if (state === 'swept') return y1 + (yt - y1) * sm(0.94, 1, f)
    return y1 + (yAfter - y1) * sm(xj, xj + jl, f)
  }

  // dasar dan pintu
  ctx.fillStyle = GROUND
  ctx.fillRect(px0, base, W, 18)
  line(ctx, px0, base, px1, base, C.steel, 3)
  ctx.fillStyle = 'rgba(91,100,112,0.9)'
  ctx.fillRect(X(0.06) - 4, mt - 14, 8, base - (mt - 14) - Math.max(0.02, y1) * sc * 0.4)
  ctx.fillStyle = WATER
  ctx.fillRect(px0, Y(jump.E1 * 0.97), X(0.06) - px0 - 4, base - Y(jump.E1 * 0.97))
  line(ctx, px0, Y(jump.E1 * 0.97), X(0.06) - 4, Y(jump.E1 * 0.97), WATER_LINE, 2)
  text(ctx, t('hulu waduk', 'reservoir upstream'), px0 + 4, Y(jump.E1 * 0.97) - 10, C.navy, 'left')

  // air
  ctx.fillStyle = WATER
  ctx.beginPath()
  ctx.moveTo(X(0.06) + 4, base)
  for (let i = 6; i <= 100; i++) ctx.lineTo(X(i / 100), Y(depth(i / 100)))
  ctx.lineTo(X(1), base)
  ctx.closePath()
  ctx.fill()
  ctx.strokeStyle = WATER_LINE
  ctx.lineWidth = 2
  ctx.beginPath()
  for (let i = 6; i <= 100; i++) ctx[i > 6 ? 'lineTo' : 'moveTo'](X(i / 100), Y(depth(i / 100)))
  ctx.stroke()

  // gelombang/roller di sekitar loncatan
  const r0 = X(xj)
  const r1 = X(Math.min(1, xj + jl))
  for (let i = 0; i < 12; i++) {
    const a = st.t * 3 + i
    const rx = r0 + ((r1 - r0) * (i + 0.5)) / 12
    const ry = Y(depth(xj + (jl * (i + 0.5)) / 12)) + 3 + 3 * Math.sin(a)
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(rx, ry, 4 + 2 * Math.abs(Math.sin(a * 0.7)), Math.PI, 2 * Math.PI)
    ctx.stroke()
  }

  // butiran
  const spd = 0.3
  for (let i = 0; i < 24; i++) {
    const f = 0.07 + (((i / 24 + st.t * spd * (((i * 13) % 10) < 5 ? 1 : 0.6)) % 1) + 1) % 1 * 0.9
    const yy = depth(f) * (0.15 + 0.7 * (((i * 31) % 10) / 10))
    ctx.fillStyle = C.orange
    ctx.beginPath()
    ctx.arc(X(f), Y(yy), 2.2, 0, 2 * Math.PI)
    ctx.fill()
  }

  // EGL
  line(ctx, X(0.06), Y(jump.E1), X(xj), Y(jump.E1), C.green, 2, [7, 4])
  const E2line = state === 'swept' ? jump.E1 : jump.E2
  line(ctx, X(xj + jl), Y(E2line), X(1), Y(E2line), C.green, 2, [7, 4])
  line(ctx, X(xj), Y(jump.E1), X(xj + jl), Y(E2line), C.green, 2, [7, 4])
  text(ctx, `E₁ = ${num(jump.E1, 2)} m`, X(0.1), Y(jump.E1) - 9, C.green, 'left', true)
  if (state !== 'swept') text(ctx, `E₂ = ${num(jump.E2, 2)} m  (ΔE = ${num(jump.dE, 2)} m)`, X(Math.min(0.62, xj + jl + 0.04)), Y(E2line) - 9, C.green, 'left', true)

  // dimensi
  dimY(ctx, X(0.12), Y(y1), Y(0), `y₁ = ${num(y1, 2)} m`, C.navy)
  if (state !== 'swept') dimY(ctx, X(Math.min(0.9, xj + jl + 0.06)), Y(yAfter), Y(0), `${state === 'drowned' ? 'yt' : 'y₂'} = ${num(yAfter, 2)} m`, C.navy)
  else dimY(ctx, X(0.93), Y(yt), Y(0), `yt = ${num(yt, 2)} m`, C.orange)

  // y2 konjugasi sebagai garis acuan
  line(ctx, X(0.3), Y(jump.y2), X(1), Y(jump.y2), C.red, 1.2, [3, 4])
  text(ctx, `y₂ konjugasi = ${num(jump.y2, 2)} m`, X(0.31), Y(jump.y2) - 8, C.red, 'left', true)

  // pegangan: tailwater
  const hx = X(0.96)
  const hy = Y(yt)
  ctx.fillStyle = C.orange
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(hx, hy, 8, 0, 2 * Math.PI)
  ctx.fill()
  ctx.stroke()

  const label =
    state === 'toe'
      ? t('Kedalaman hilir ≈ y₂: loncatan terbentuk tepat di kaki pintu', 'Tailwater depth ≈ y₂: the jump forms right at the toe of the gate')
      : state === 'drowned'
        ? t('Hilir lebih dalam dari y₂: loncatan TERTENGGELAM (energi kurang terdisipasi)', 'Tailwater deeper than y₂: the jump is SUBMERGED (less energy dissipated)')
        : t('Hilir lebih dangkal dari y₂: loncatan TERSAPU ke hilir', 'Tailwater shallower than y₂: the jump is SWEPT downstream')
  text(ctx, label, w / 2, 22, state === 'toe' ? C.green : C.red, 'center', true)
  text(ctx, t(`Fr₁ = ${num(jump.Fr1, 2)} · loncatan ${jump.kind} · Lj ≈ 6·y₂ = ${num(jump.Lj, 1)} m  — tarik titik oranye = kedalaman hilir`, `Fr₁ = ${num(jump.Fr1, 2)} · ${jump.kind} jump · Lj ≈ 6·y₂ = ${num(jump.Lj, 1)} m  — drag the orange point = tailwater depth`), w / 2, h - 40, C.mute, 'center')
  return {
    hit: (x, y) => Math.hypot(x - hx, y - hy) < 16,
    toDepth: (y) => (base - y) / sc,
    drag: 'yt',
  }
}
