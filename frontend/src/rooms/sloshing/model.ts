// Model Room Sloshing: setup, parameter per setup, dan query URL.
import { MOTIONS, type MotionKind } from '../../lab/ground'
import { t } from '../../i18n'
import { tuneL } from './physics'

export type Setup = 'meja' | 'gempa' | 'atap'

export const SETUPS: { id: Setup; label: string; hint: string }[] = [
  { id: 'meja', label: t('Tangki Digetarkan', 'Shaken Tank'), hint: t('tangki di atas meja getar harmonik: resonansi mode sloshing', 'tank on a harmonic shake table: resonance of the sloshing modes') },
  { id: 'gempa', label: t('Tangki saat Gempa', 'Tank in an Earthquake'), hint: t('tangki besar di tanah: tinggi gelombang vs freeboard, gaya impulsif dan konvektif', 'large tank on the ground: wave height vs freeboard, impulsive and convective forces') },
  { id: 'atap', label: t('Kolam di Atap Gedung', 'Rooftop Pool'), hint: t('air di atap gedung tinggi sebagai peredam (tuned liquid damper)', 'water on top of a tall building acting as a tuned liquid damper') },
]

/** Semua parameter numerik; tiap setup hanya memakai sebagian (lihat KEYS). */
export interface Params {
  L: number // panjang tangki searah getaran (m)
  h: number // kedalaman air (m)
  fb: number // freeboard: jarak muka air diam ke bibir tangki (m)
  z: number // rasio redaman sloshing
  f: number // frekuensi eksitasi (Hz)
  ug: number // amplitudo gerak meja/tanah (m)
  pga: number // percepatan puncak tanah (g)
  seed: number
  fs: number // frekuensi gedung dengan air beku (Hz)
  zs: number // rasio redaman gedung
  mu: number // massa air / massa modal gedung
}

export type Key = keyof Params

export const KEYS: Record<Setup, Key[]> = {
  meja: ['L', 'h', 'fb', 'z', 'f', 'ug'],
  gempa: ['L', 'h', 'fb', 'z', 'pga', 'seed'],
  atap: ['L', 'h', 'z', 'f', 'ug', 'fs', 'zs', 'mu'],
}

export interface Range {
  min: number
  max: number
  step: number
}

const NONE: Range = { min: 0, max: 0, step: 1 }

export const RANGES: Record<Setup, Record<Key, Range>> = {
  meja: {
    L: { min: 0.3, max: 3, step: 0.05 },
    h: { min: 0.05, max: 1.5, step: 0.01 },
    fb: { min: 0.02, max: 1, step: 0.01 },
    z: { min: 0, max: 0.1, step: 0.005 },
    f: { min: 0.05, max: 4, step: 0.01 },
    ug: { min: 0.001, max: 0.03, step: 0.001 },
    pga: NONE,
    seed: NONE,
    fs: NONE,
    zs: NONE,
    mu: NONE,
  },
  gempa: {
    L: { min: 4, max: 60, step: 0.5 },
    h: { min: 1, max: 15, step: 0.1 },
    fb: { min: 0.1, max: 3, step: 0.05 },
    z: { min: 0, max: 0.05, step: 0.005 },
    f: NONE,
    ug: NONE,
    pga: { min: 0.05, max: 0.8, step: 0.01 },
    seed: { min: 1, max: 99, step: 1 },
    fs: NONE,
    zs: NONE,
    mu: NONE,
  },
  atap: {
    L: { min: 2, max: 40, step: 0.1 },
    h: { min: 0.3, max: 5, step: 0.05 },
    fb: NONE,
    z: { min: 0, max: 0.2, step: 0.005 },
    f: { min: 0.05, max: 1.5, step: 0.005 },
    ug: { min: 0.001, max: 0.05, step: 0.001 },
    pga: NONE,
    seed: NONE,
    fs: { min: 0.1, max: 1, step: 0.01 },
    zs: { min: 0.005, max: 0.05, step: 0.005 },
    mu: { min: 0.005, max: 0.05, step: 0.001 },
  },
}

const BASE: Params = { L: 1, h: 0.3, fb: 0.15, z: 0.02, f: 0.5, ug: 0.005, pga: 0.3, seed: 7, fs: 0.25, zs: 0.01, mu: 0.02 }

export function defaults(s: Setup): Params {
  if (s === 'meja') return { ...BASE }
  if (s === 'gempa') return { ...BASE, L: 20, h: 6, fb: 0.5, z: 0.005 }
  // kolam yang sudah disetel ke frekuensi gedung
  return { ...BASE, L: Math.round(tuneL(1.5, 0.25) * 10) / 10, h: 1.5, z: 0.06, f: 0.25, ug: 0.005 }
}

export const DEFAULT_KIND: MotionKind = 'lunak'

// ---- URL (bagikan eksperimen) ----

export function parseQuery(q: string): { setup: Setup; params: Params; kind: MotionKind } {
  const sp = new URLSearchParams(q)
  const raw = sp.get('setup') as Setup | null
  const setup: Setup = raw && SETUPS.some((x) => x.id === raw) ? raw : 'meja'
  const params = defaults(setup)
  for (const key of KEYS[setup]) {
    if (!sp.has(key)) continue
    const v = Number(sp.get(key))
    const r = RANGES[setup][key]
    if (Number.isFinite(v)) params[key] = Math.min(r.max, Math.max(r.min, v))
  }
  const k = sp.get('kind') as MotionKind | null
  return { setup, params, kind: k && MOTIONS.some((m) => m.id === k) ? k : DEFAULT_KIND }
}

export function toQuery(setup: Setup, p: Params, kind: MotionKind): string {
  const sp = new URLSearchParams({ setup })
  for (const key of KEYS[setup]) sp.set(key, String(Number(p[key].toFixed(4))))
  if (setup === 'gempa') sp.set('kind', kind)
  return sp.toString()
}

/** Faktor pembesaran "bagus" (1, 2, 5, 10, …) supaya besaran `v` (m) tampil ± `px` piksel pada skala s (px/m). */
export function niceGain(v: number, s: number, px: number): number {
  if (!(v > 0)) return 1
  const want = px / (v * s)
  if (want <= 1.5) return 1
  const steps = [2, 5, 10, 20, 50, 100, 200, 500, 1000]
  let g = 1
  for (const k of steps) if (k <= want) g = k
  return g
}
