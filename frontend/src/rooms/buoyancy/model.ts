// Model Room Buoyancy: setup, parameter, rentang slider, turunan geometri/massa, query URL.
import { t } from '../../i18n'
import { heightOf, hullArea, sectionAt, solidArea, type Dim, type Pt, type Shape } from './buoy'

export type Setup = 'archimedes' | 'stabilitas'

export interface Params {
  g: number
  /** rapat massa fluida kg/m³ */
  rho: number
  // --- Archimedes ---
  sh: Shape
  B: number
  H: number
  /** rapat massa bahan benda kg/m³ */
  rb: number
  /** tebal dinding kotak berongga (m) */
  tw: number
  /** beban tambahan di atas benda (kN per m panjang) */
  P: number
  // --- Stabilitas ---
  ss: Shape
  Bs: number
  Hs: number
  /** trapesium: lebar dasar / lebar atas */
  tp: number
  /** rapat massa relatif rata-rata lambung = luas terendam / luas penampang tertutup */
  s: number
  /** tinggi pusat berat lambung dari lunas (m) */
  kg: number
  /** beban samping: berat relatif terhadap berat lambung, posisi mendatar (−1…1 × B/2), tinggi (× H) */
  lp: number
  lx: number
  lz: number
  /** sudut miring (derajat, + = ke kanan) */
  ph: number
  /** 1 = dilepas (dinamika jalan), 0 = ditahan */
  free: number
}

export const SETUPS: { id: Setup; label: string; hint: string }[] = [
  { id: 'archimedes', label: 'Archimedes', hint: t('Fb = ρ·g·V terendam, sarat, ketinggian muncul, beban tambahan', 'Fb = ρ·g·V submerged, draft, freeboard, added load') },
  { id: 'stabilitas', label: t('Stabilitas', 'Stability'), hint: t('B, M, G, GM = KB + BM − KG, kurva lengan penegak GZ(φ), terguling', 'B, M, G, GM = KB + BM − KG, righting-arm curve GZ(φ), capsizing') },
]

export const ARCH_SHAPES: { id: Shape; label: string; title: string }[] = [
  { id: 'persegi', label: t('Balok', 'Block'), title: t('penampang persegi panjang padat', 'solid rectangular section') },
  { id: 'lingkaran', label: t('Silinder', 'Cylinder'), title: t('silinder horizontal (penampang lingkaran)', 'horizontal cylinder (circular section)') },
  { id: 'segitiga', label: t('Prisma V', 'V prism'), title: t('prisma segitiga, puncak di bawah', 'triangular prism, apex at the bottom') },
  { id: 'berongga', label: t('Kotak berongga', 'Hollow box'), title: t('kotak berdinding tipis berisi udara (seperti lambung baja)', 'thin-walled box filled with air (like a steel hull)') },
]
export const STAB_SHAPES: { id: Shape; label: string; title: string }[] = [
  { id: 'persegi', label: t('Ponton', 'Pontoon'), title: t('ponton persegi panjang', 'rectangular pontoon') },
  { id: 'trapesium', label: t('Trapesium', 'Trapezoid'), title: t('lambung bentuk V terpotong, melebar ke atas', 'truncated V hull, widening upward') },
  { id: 'segitiga', label: t('Lambung V', 'V hull'), title: t('lambung V penuh: puncak di lunas', 'full V hull: apex at the keel') },
  { id: 'lingkaran', label: t('Silinder', 'Cylinder'), title: t('penampang lingkaran', 'circular section') },
  { id: 'katamaran', label: t('Katamaran', 'Catamaran'), title: t('dua lambung ramping dihubungkan dek', 'two slender hulls joined by a deck') },
]

export const MATERIALS: { label: string; rho: number }[] = [
  { label: t('Gabus', 'Cork'), rho: 240 },
  { label: t('Kayu pinus', 'Pine wood'), rho: 500 },
  { label: t('Kayu jati', 'Teak wood'), rho: 650 },
  { label: t('Es', 'Ice'), rho: 917 },
  { label: t('Aluminium', 'Aluminium'), rho: 2700 },
  { label: t('Beton', 'Concrete'), rho: 2400 },
  { label: t('Baja', 'Steel'), rho: 7850 },
]
export const FLUIDS: { label: string; rho: number }[] = [
  { label: t('Air tawar', 'Fresh water'), rho: 1000 },
  { label: t('Air laut', 'Seawater'), rho: 1025 },
  { label: t('Minyak', 'Oil'), rho: 850 },
  { label: t('Bensin', 'Petrol'), rho: 720 },
  { label: t('Gliserin', 'Glycerin'), rho: 1260 },
  { label: t('Raksa', 'Mercury'), rho: 13600 },
]

/** Bak Archimedes: lebar dan kedalaman air (m). */
export const TANK_W = 9
export const TANK_H = 4

export const DEFAULTS: Params = {
  g: 9.81,
  rho: 1000,
  sh: 'persegi',
  B: 2,
  H: 1.5,
  rb: 600,
  tw: 0.1,
  P: 0,
  ss: 'persegi',
  Bs: 6,
  Hs: 2.4,
  tp: 0.5,
  s: 0.5,
  kg: 1.2,
  lp: 0,
  lx: 0.6,
  lz: 1,
  ph: 0,
  free: 1,
}

export interface Range {
  min: number
  max: number
  step: number
}
type Num = { [K in keyof Params]: Params[K] extends number ? K : never }[keyof Params]

export const RANGES: Record<Num, Range> = {
  g: { min: 1, max: 25, step: 0.01 },
  rho: { min: 500, max: 14000, step: 5 },
  B: { min: 0.5, max: 4, step: 0.05 },
  H: { min: 0.3, max: 3, step: 0.05 },
  rb: { min: 100, max: 8000, step: 10 },
  tw: { min: 0.01, max: 0.6, step: 0.005 },
  P: { min: 0, max: 100, step: 0.5 },
  Bs: { min: 1, max: 12, step: 0.1 },
  Hs: { min: 0.5, max: 6, step: 0.05 },
  tp: { min: 0.1, max: 1, step: 0.05 },
  s: { min: 0.1, max: 0.9, step: 0.01 },
  kg: { min: 0, max: 10, step: 0.01 },
  lp: { min: 0, max: 0.6, step: 0.01 },
  lx: { min: -1, max: 1, step: 0.01 },
  lz: { min: 0.3, max: 2.5, step: 0.05 },
  ph: { min: -180, max: 180, step: 1 },
  free: { min: 0, max: 1, step: 1 },
}

export const KEYS: Record<Setup, (keyof Params)[]> = {
  archimedes: ['g', 'rho', 'sh', 'B', 'H', 'rb', 'tw', 'P', 'free'],
  stabilitas: ['rho', 'ss', 'Bs', 'Hs', 'tp', 's', 'kg', 'lp', 'lx', 'lz', 'ph', 'free'],
}

const clamp = (v: number, r: Range) => Math.min(r.max, Math.max(r.min, v))

export function clampParams(p: Params): Params {
  const o = { ...p }
  for (const k of Object.keys(RANGES) as Num[]) o[k] = clamp(o[k], RANGES[k])
  if (o.sh === 'lingkaran') o.H = o.B
  if (o.ss === 'lingkaran') o.Hs = o.Bs
  o.tw = Math.min(o.tw, 0.49 * Math.min(o.B, o.H))
  // lambung + beban harus tetap mengapung (luas terendam < luas penampang)
  o.lp = Math.min(o.lp, 0.95 / o.s - 1)
  o.kg = Math.min(o.kg, 1.4 * (o.ss === 'lingkaran' ? o.Bs : o.Hs))
  return o
}

/** Nilai bawaan stabilitas saat berganti bentuk (kg = kira-kira pusat berat). */
export function stabDefaults(ss: Shape, old: Params): Params {
  switch (ss) {
    case 'persegi':
      return { ...old, ss, Bs: 6, Hs: 2.4, s: 0.5, kg: 1.2 }
    case 'trapesium':
      return { ...old, ss, Bs: 6, Hs: 2.4, tp: 0.5, s: 0.5, kg: 1.0 }
    case 'segitiga':
      return { ...old, ss, Bs: 4, Hs: 3, s: 0.4, kg: 1.0 }
    case 'lingkaran':
      return { ...old, ss, Bs: 4, Hs: 4, s: 0.5, kg: 1.4 }
    default:
      return { ...old, ss, Bs: 8, Hs: 2.5, s: 0.3, kg: 1.4 }
  }
}

export function archDefaults(sh: Shape, old: Params): Params {
  switch (sh) {
    case 'persegi':
      return { ...old, sh, B: 2, H: 1.5, rb: 600 }
    case 'lingkaran':
      return { ...old, sh, B: 2, H: 2, rb: 600 }
    case 'segitiga':
      return { ...old, sh, B: 2.4, H: 2, rb: 500 }
    default:
      return { ...old, sh, B: 2, H: 1.5, rb: 7850, tw: 0.05 }
  }
}

// ---------- turunan ----------

export const archDim = (p: Params): Dim => ({ shape: p.sh, B: p.B, H: p.sh === 'lingkaran' ? p.B : p.H, tp: 1 })
export const stabDim = (p: Params): Dim => ({ shape: p.ss, B: p.Bs, H: p.ss === 'lingkaran' ? p.Bs : p.Hs, tp: p.tp })

export interface ArchModel {
  dim: Dim
  /** massa benda per m (kg/m), berat benda dan berat total (N/m) */
  m: number
  Wb: number
  W: number
  /** tinggi pusat berat benda (tanpa beban) */
  yG: number
  /** tinggi pusat berat gabungan benda + beban (beban di atas benda) */
  yGt: number
  /** gaya apung maksimum (terbenam penuh) N/m */
  Fmax: number
  /** luas penampang terendam penuh */
  Afull: number
}

export function archModel(p: Params): ArchModel {
  const dim = archDim(p)
  const H = heightOf(dim)
  const Afull = hullArea(dim)
  const m = p.rb * solidArea(dim, p.tw)
  const Wb = m * p.g
  const W = Wb + p.P * 1e3
  const yG = sectionAt(dim, H).yB
  const yGt = W > 0 ? (Wb * yG + p.P * 1e3 * H) / W : yG
  return { dim, m, Wb, W, yG, yGt, Fmax: p.rho * p.g * Afull, Afull }
}

export interface StabModel {
  dim: Dim
  /** luas penampang tertutup, luas terendam lambung, luas terendam total (lambung + beban) */
  Ah: number
  Adh: number
  Ad: number
  /** pusat berat gabungan (koordinat badan) dan posisi beban */
  G: Pt
  load: Pt
}

export function stabModel(p: Params): StabModel {
  const dim = stabDim(p)
  const Ah = hullArea(dim)
  const Adh = p.s * Ah
  const Ad = Adh * (1 + p.lp)
  const xl = (p.lx * p.Bs) / 2
  const zl = p.lz * heightOf(dim)
  return { dim, Ah, Adh, Ad, G: [(p.lp * xl) / (1 + p.lp), (p.kg + p.lp * zl) / (1 + p.lp)], load: [xl, zl] }
}

export function parseQuery(q: string): { setup: Setup; params: Params } {
  const sp = new URLSearchParams(q)
  const rs = sp.get('setup') as Setup | null
  const setup: Setup = rs && SETUPS.some((x) => x.id === rs) ? rs : 'archimedes'
  const p: Params = { ...DEFAULTS }
  const pick = (key: 'sh' | 'ss', list: { id: Shape }[]) => {
    const v = sp.get(key) as Shape | null
    if (v && list.some((x) => x.id === v)) p[key] = v
  }
  if (setup === 'archimedes') {
    pick('sh', ARCH_SHAPES)
    if (p.sh !== DEFAULTS.sh) Object.assign(p, archDefaults(p.sh, p))
  } else {
    pick('ss', STAB_SHAPES)
    if (p.ss !== DEFAULTS.ss) Object.assign(p, stabDefaults(p.ss, p))
  }
  for (const key of KEYS[setup]) {
    if (typeof DEFAULTS[key] !== 'number' || !sp.has(key)) continue
    const v = Number(sp.get(key))
    if (Number.isFinite(v)) (p as unknown as Record<string, number>)[key] = v
  }
  return { setup, params: clampParams(p) }
}

export function toQuery(setup: Setup, p: Params): string {
  const sp = new URLSearchParams({ setup })
  for (const key of KEYS[setup]) {
    const v = p[key]
    sp.set(key, typeof v === 'number' ? String(Math.round(v * 1e4) / 1e4) : v)
  }
  return sp.toString()
}
