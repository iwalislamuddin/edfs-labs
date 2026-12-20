// Model Room Hysteresis: setup + parameter (tersimpan di URL).
import { MOTIONS, type MotionKind } from '../../lab/ground'
import type { HystModel, HystParams } from '../../lab/hysteresis'
import { t } from '../../i18n'

export type Setup = 'siklik' | 'redaman' | 'gempa'
export type Axis = 'vd' | 'mt'

export interface Params {
  model: HystModel
  alpha: number // rasio kekakuan pasca-leleh
  kappa: number // faktor jepit
  muMax: number // amplitudo maksimum protokol siklik (× Δy)
  mu: number // daktilitas loop stabil (setup redaman)
  ax: Axis // sumbu kurva: V–Δ atau M–θ
  rec: MotionKind
  pga: number // g
  seed: number
  T: number // s
  z: number // redaman viskos
  R: number // faktor reduksi kekuatan Fe/Fy
}

export const SETUPS: { id: Setup; label: string; hint: string }[] = [
  { id: 'siklik', label: t('Uji Siklik', 'Cyclic Test'), hint: t('kolom kantilever didorong aktuator bolak-balik dengan amplitudo bertahap', 'a cantilever column pushed back and forth by an actuator with stepped amplitudes') },
  { id: 'redaman', label: t('Redaman Ekivalen', 'Equivalent Damping'), hint: t('luas satu loop stabil → rasio redaman viskos ekivalen ξeq', 'area of one stable loop → equivalent viscous damping ratio ξeq') },
  { id: 'gempa', label: t('Saat Gempa', 'Under Earthquake'), hint: t('SDOF inelastis di atas tanah bergempa: loop geser dasar–simpangan atap dan neraca energi', 'inelastic SDOF on shaking ground: base shear–roof displacement loops and energy balance') },
]

export const MODELS: { id: HystModel; label: string; hint: string }[] = [
  { id: 'elastic', label: t('Elastis', 'Elastic'), hint: t('bolak-balik di garis yang sama — tidak ada energi terdisipasi', 'goes back and forth on the same line — no energy dissipated') },
  { id: 'bilinear', label: 'Bilinear', hint: t('baja daktail: loop gemuk, kekakuan bongkar = kekakuan awal (α = 0 → elastis–plastis sempurna)', 'ductile steel: fat loops, unloading stiffness = initial stiffness (α = 0 → elastic–perfectly plastic)') },
  { id: 'takeda', label: 'Takeda', hint: t('beton bertulang: kekakuan bongkar menurun dengan daktilitas, beban ulang menuju puncak terdahulu', 'reinforced concrete: unloading stiffness degrades with ductility, reloading aims at the previous peak') },
  { id: 'pinching', label: t('Pinching', 'Pinching'), hint: t('dinding geser / sambungan / kayu: loop "terjepit" di tengah saat retak menutup dan tulangan slip', 'shear walls / connections / timber: loops "pinched" in the middle as cracks close and bars slip') },
]

export interface Range {
  min: number
  max: number
  step: number
}

type NumKey = Exclude<keyof Params, 'model' | 'ax' | 'rec'>
export const RANGES: Record<NumKey, Range> = {
  alpha: { min: 0, max: 0.2, step: 0.01 },
  kappa: { min: 0.1, max: 0.9, step: 0.05 },
  muMax: { min: 2, max: 10, step: 1 },
  mu: { min: 1, max: 10, step: 0.1 },
  pga: { min: 0.05, max: 1, step: 0.01 },
  seed: { min: 1, max: 999, step: 1 },
  T: { min: 0.1, max: 3, step: 0.01 },
  z: { min: 0, max: 0.1, step: 0.005 },
  R: { min: 1, max: 8, step: 0.1 },
}

export const defaults = (): Params => ({
  model: 'takeda',
  alpha: 0.03,
  kappa: 0.35,
  muMax: 6,
  mu: 4,
  ax: 'vd',
  rec: 'keras',
  pga: 0.4,
  seed: 1,
  T: 0.6,
  z: 0.05,
  R: 4,
})

/** Benda uji: kolom kantilever tinggi L, geser leleh Vy, simpangan leleh Δy. */
export const COL_L = 3 // m
export const VY = 200 // kN
export const DY = 0.02 // m
/** Massa SDOF saat gempa (ton). */
export const MASS_T = 100
/** Degradasi kekakuan bongkar Takeda (eksponen). */
export const BETA = 0.4
/** Siklus per amplitudo pada protokol. */
export const REPS = 2
/** Getaran bebas setelah rekaman (s). */
export const TAIL = 3

/** Parameter histeresis benda uji (satuan kN, m). */
export const specimen = (p: Params): HystParams => ({ model: p.model, k: VY / DY, Fy: VY, alpha: p.alpha, beta: BETA, kappa: p.kappa })

export function parseQuery(q: string): { setup: Setup; params: Params } {
  const sp = new URLSearchParams(q)
  const raw = sp.get('setup') as Setup | null
  const setup: Setup = raw && SETUPS.some((x) => x.id === raw) ? raw : 'siklik'
  const d = defaults()
  const num = (key: NumKey) => {
    const v = Number(sp.get(key))
    if (!sp.has(key) || !Number.isFinite(v)) return d[key]
    return Math.min(RANGES[key].max, Math.max(RANGES[key].min, v))
  }
  const model = sp.get('model') as HystModel | null
  const rec = sp.get('rec') as MotionKind | null
  return {
    setup,
    params: {
      model: model && MODELS.some((m) => m.id === model) ? model : d.model,
      alpha: num('alpha'),
      kappa: num('kappa'),
      muMax: Math.round(num('muMax')),
      mu: num('mu'),
      ax: sp.get('ax') === 'mt' ? 'mt' : 'vd',
      rec: rec && MOTIONS.some((m) => m.id === rec) ? rec : d.rec,
      pga: num('pga'),
      seed: Math.round(num('seed')),
      T: num('T'),
      z: num('z'),
      R: num('R'),
    },
  }
}

export function toQuery(setup: Setup, p: Params): string {
  const sp = new URLSearchParams({ setup, model: p.model, alpha: String(p.alpha), ax: p.ax })
  if (p.model === 'pinching') sp.set('kappa', String(p.kappa))
  if (setup === 'siklik') {
    sp.set('muMax', String(p.muMax))
  } else if (setup === 'redaman') {
    sp.set('mu', String(p.mu))
  } else {
    for (const k of ['rec', 'pga', 'seed', 'T', 'z', 'R'] as const) sp.set(k, String(p[k]))
  }
  return sp.toString()
}
