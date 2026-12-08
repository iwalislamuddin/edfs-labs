// Grafik Room Soil Stress (di bawah panggung).
import { t } from '../../i18n'
import { chart, type Dot, type Series } from '../../lab/chart'
import { C } from '../../lab/theme'
import { sigApprox, sigmaEff, sigmaZ, type LoadSpec, type Profile } from './stress'
import type { Params, Tab } from './model'

type Ctx = CanvasRenderingContext2D
export interface ChartIn {
  tab: Tab
  P: Profile
  p: Params
  spec: LoadSpec
}

export function drawChart(ctx: Ctx, w: number, h: number, i: ChartIn) {
  ctx.fillStyle = C.bg
  ctx.fillRect(0, 0, w, h)
  const split = w > 560
  const wl = split ? w * 0.5 : w
  if (i.tab === 'efektif') {
    // σ′ di kedalaman z terhadap kedalaman muka air
    const pts: [number, number][] = []
    for (let k = 0; k <= 60; k++) {
      const zw = (k / 60) * 15
      pts.push([zw, sigmaEff({ ...i.P, zw }, i.p.z)])
    }
    const ymax = Math.max(...pts.map((q) => q[1])) * 1.1
    const dots: Dot[] = [{ x: i.p.zw, y: sigmaEff(i.P, i.p.z), color: C.red, r: 5 }]
    chart(ctx, 0, 0, w, h, {
      x: [0, 15],
      y: [0, ymax],
      xlabel: t('kedalaman muka air tanah zw (m)', 'groundwater depth zw (m)'),
      ylabel: t(`σ′ pada z = ${i.p.z} m (kPa)`, `σ′ at z = ${i.p.z} m (kPa)`),
      series: [{ pts, color: C.green, label: 'σ′(zw)', width: 2.5 }],
      vmarks: [{ v: i.p.z, color: C.mute, label: 'z' }],
      dots,
    })
    return
  }
  const { spec, p } = i
  const zmax = 12
  const mk = (f: (z: number) => number | null): [number, number][] => {
    const o: [number, number][] = []
    for (let k = 0; k <= 120; k++) {
      const z = 0.05 + (k / 120) * (zmax - 0.05)
      const v = f(z)
      if (v !== null) o.push([z, v])
    }
    return o
  }
  const ex = mk((z) => sigmaZ(spec, 0, z))
  const s1: Series[] = [{ pts: ex, color: C.navy, label: t('eksak (Boussinesq)', 'exact (Boussinesq)'), width: 2.5 }]
  const ap = sigApprox(spec, 1)
  if (ap !== null) s1.push({ pts: mk((z) => sigApprox(spec, z)), color: C.orange, label: t('sebaran 2:1', '2:1 spread'), width: 2, dash: [6, 4] })
  const ymax = Math.max(...ex.map((q) => q[1]), 1) * 1.1
  chart(ctx, 0, 0, wl, h, {
    x: [0, zmax],
    y: [0, ymax],
    xlabel: t('kedalaman z di bawah sumbu (m)', 'depth z below axis (m)'),
    ylabel: t('Δσz di sumbu (kPa)', 'Δσz on axis (kPa)'),
    series: s1,
    vmarks: [{ v: p.zp, color: C.mute, label: 'z' }],
    dots: [{ x: p.zp, y: sigmaZ(spec, 0, p.zp), color: C.red, r: 5 }],
  })
  if (!split) return
  const xr = 10
  const horiz: [number, number][] = []
  for (let k = 0; k <= 160; k++) {
    const x = -xr + (k / 160) * 2 * xr
    horiz.push([x, sigmaZ(spec, x, p.zp)])
  }
  const s2: Series[] = [{ pts: horiz, color: C.navy, label: t(`eksak z = ${p.zp} m`, `exact z = ${p.zp} m`), width: 2.5 }]
  const a = sigApprox(spec, p.zp)
  if (a !== null) {
    const hw = (spec.B + p.zp) / 2
    s2.push({ pts: [[-hw, 0], [-hw, a], [hw, a], [hw, 0]], color: C.orange, label: t('2:1 (rata)', '2:1 (uniform)'), width: 2, dash: [6, 4] })
  }
  const ymax2 = Math.max(...horiz.map((q) => q[1]), a ?? 0, 1) * 1.1
  chart(ctx, wl, 0, w - wl, h, { x: [-xr, xr], y: [0, ymax2], xlabel: t('jarak lateral x (m)', 'lateral distance x (m)'), ylabel: t(`Δσz pada z = ${p.zp} m (kPa)`, `Δσz at z = ${p.zp} m (kPa)`), series: s2 })
}
