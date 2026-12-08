// Parameter Room Cable & Arch, rentang slider, dan penyimpanan di URL hash.
import { t } from '../../i18n'
import type { ArchIn, ArchShape, CableIn, CableKind, Loading } from './physics'

export type Tab = 'kabel' | 'arch'
export type ArchLoad = 'merata' | 'setengah' | 'terpusat'
export type Diag = 'tekan' | 'N' | 'V' | 'M'

export interface CableP {
  kind: CableKind
  L: number
  d: number
  f: number
  q: number
  w: number
  n: number // jumlah beban terpusat (1–3)
  P: [number, number, number]
  t: [number, number, number] // posisi sebagai fraksi bentang (tetap saat L berubah)
}

export interface ArchP {
  shape: ArchShape
  load: ArchLoad
  L: number
  f: number
  q: number
  P: number
  t: number // posisi beban terpusat (fraksi bentang)
  xs: number // penampang yang diamati (fraksi bentang)
  diag: Diag
}

export const CABLE_KINDS: { id: CableKind; label: string; title: string }[] = [
  { id: 'merata', label: t('Merata → parabola', 'Uniform → parabola'), title: t('Beban merata per satuan panjang horizontal → kabel berbentuk parabola', 'Load uniform per unit horizontal length → parabolic cable') },
  { id: 'berat', label: t('Berat sendiri → katenari', 'Self-weight → catenary'), title: t('Berat per satuan panjang kabel → kurva katenari (cosh)', 'Weight per unit cable length → catenary curve (cosh)') },
  { id: 'terpusat', label: t('Terpusat → poligon', 'Point loads → polygon'), title: t('Beban terpusat → poligon funikular (segmen lurus)', 'Point loads → funicular polygon (straight segments)') },
]
export const ARCH_LOADS: { id: ArchLoad; label: string; title: string }[] = [
  { id: 'merata', label: t('Merata penuh', 'Full uniform'), title: t('q per satuan panjang horizontal di seluruh bentang', 'q per unit horizontal length over the whole span') },
  { id: 'setengah', label: t('Merata setengah', 'Half uniform'), title: t('q hanya di setengah bentang kiri', 'q on the left half of the span only') },
  { id: 'terpusat', label: t('Terpusat P', 'Point load P'), title: t('Satu beban terpusat vertikal yang bisa digeser', 'A single vertical point load that can be moved') },
]
export const SHAPES: { id: ArchShape; label: string }[] = [
  { id: 'parabola', label: t('Parabola', 'Parabola') },
  { id: 'lingkaran', label: t('Busur lingkaran', 'Circular arc') },
]
export const DIAGS: { id: Diag; label: string }[] = [
  { id: 'tekan', label: t('Garis tekan', 'Thrust line') },
  { id: 'N', label: 'N' },
  { id: 'V', label: 'V' },
  { id: 'M', label: 'M' },
]

export const cableDefaults = (): CableP => ({
  kind: 'merata',
  L: 30,
  d: 0,
  f: 4,
  q: 10,
  w: 2,
  n: 3,
  P: [60, 100, 40],
  t: [0.25, 0.5, 0.78],
})
export const archDefaults = (): ArchP => ({ shape: 'parabola', load: 'merata', L: 24, f: 6, q: 20, P: 120, t: 0.3, xs: 0.25, diag: 'tekan' })

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export function clampCable(p: CableP): CableP {
  const L = clamp(p.L, 10, 60)
  return {
    kind: p.kind,
    L,
    d: clamp(p.d, -0.4 * L, 0.4 * L),
    f: clamp(p.f, Math.max(0.5, 0.04 * L), 0.4 * L),
    q: clamp(p.q, 1, 50),
    w: clamp(p.w, 0.5, 10),
    n: clamp(Math.round(p.n), 1, 3),
    P: p.P.map((v) => clamp(v, 10, 200)) as CableP['P'],
    t: p.t.map((v) => clamp(v, 0.05, 0.95)) as CableP['t'],
  }
}
export function clampArch(p: ArchP): ArchP {
  const L = clamp(p.L, 8, 48)
  return {
    ...p,
    L,
    f: clamp(p.f, 0.1 * L, 0.45 * L),
    q: clamp(p.q, 2, 60),
    P: clamp(p.P, 10, 300),
    t: clamp(p.t, 0.03, 0.97),
    xs: clamp(p.xs, 0.02, 0.98),
  }
}

export function cableInput(p: CableP): CableIn {
  const pts = Array.from({ length: p.n }, (_, i) => ({ a: p.t[i] * p.L, P: p.P[i] }))
  return { kind: p.kind, L: p.L, d: p.d, f: p.f, q: p.q, w: p.w, pts }
}
export function archLoading(p: ArchP): Loading {
  if (p.load === 'terpusat') return { L: p.L, q: 0, c1: 0, c2: 0, pts: [{ a: p.t * p.L, P: p.P }] }
  return { L: p.L, q: p.q, c1: 0, c2: p.load === 'merata' ? p.L : p.L / 2, pts: [] }
}
export function archInput(p: ArchP): ArchIn {
  return { shape: p.shape, L: p.L, f: p.f, load: archLoading(p) }
}

/* ---------------- URL hash ---------------- */
const num = (q: URLSearchParams, k: string, d: number) => {
  const v = q.get(k)
  const n = v === null || v === '' ? NaN : Number(v)
  return Number.isFinite(n) ? n : d
}
const pick = <T extends string>(v: string | null, ok: readonly T[], d: T): T => (ok.includes(v as T) ? (v as T) : d)

export function parseQuery(query: string): { tab: Tab; cable: CableP; arch: ArchP } {
  const q = new URLSearchParams(query)
  const cd = cableDefaults()
  const ad = archDefaults()
  const cable = clampCable({
    kind: pick(q.get('k'), ['merata', 'berat', 'terpusat'] as const, cd.kind),
    L: num(q, 'L', cd.L),
    d: num(q, 'd', cd.d),
    f: num(q, 'f', cd.f),
    q: num(q, 'q', cd.q),
    w: num(q, 'w', cd.w),
    n: num(q, 'n', cd.n),
    P: [num(q, 'p1', cd.P[0]), num(q, 'p2', cd.P[1]), num(q, 'p3', cd.P[2])],
    t: [num(q, 't1', cd.t[0]), num(q, 't2', cd.t[1]), num(q, 't3', cd.t[2])],
  })
  const arch = clampArch({
    shape: pick(q.get('s'), ['parabola', 'lingkaran'] as const, ad.shape),
    load: pick(q.get('b'), ['merata', 'setengah', 'terpusat'] as const, ad.load),
    L: num(q, 'aL', ad.L),
    f: num(q, 'af', ad.f),
    q: num(q, 'aq', ad.q),
    P: num(q, 'aP', ad.P),
    t: num(q, 'at', ad.t),
    xs: num(q, 'xs', ad.xs),
    diag: pick(q.get('dg'), ['tekan', 'N', 'V', 'M'] as const, ad.diag),
  })
  return { tab: pick(q.get('tab'), ['kabel', 'arch'] as const, 'kabel'), cable, arch }
}

const r2 = (v: number) => String(Math.round(v * 100) / 100)
const r3 = (v: number) => String(Math.round(v * 1000) / 1000)

/** Hanya parameter tab aktif yang dituliskan, supaya tautan tetap pendek. */
export function toQuery(tab: Tab, c: CableP, a: ArchP): string {
  const q = new URLSearchParams()
  q.set('tab', tab)
  if (tab === 'kabel') {
    q.set('k', c.kind)
    q.set('L', r2(c.L))
    q.set('d', r2(c.d))
    q.set('f', r2(c.f))
    if (c.kind === 'merata') q.set('q', r2(c.q))
    if (c.kind === 'berat') q.set('w', r2(c.w))
    if (c.kind === 'terpusat') {
      q.set('n', String(c.n))
      for (let i = 0; i < c.n; i++) {
        q.set(`p${i + 1}`, r2(c.P[i]))
        q.set(`t${i + 1}`, r3(c.t[i]))
      }
    }
  } else {
    q.set('s', a.shape)
    q.set('b', a.load)
    q.set('aL', r2(a.L))
    q.set('af', r2(a.f))
    if (a.load !== 'terpusat') q.set('aq', r2(a.q))
    else {
      q.set('aP', r2(a.P))
      q.set('at', r3(a.t))
    }
    q.set('xs', r3(a.xs))
    q.set('dg', a.diag)
  }
  return q.toString()
}
