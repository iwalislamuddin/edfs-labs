// Grafik Room Crane Stability.
import { chart, type Series } from '../../lab/chart'
import { C } from '../../lab/theme'
import { t as tr } from '../../i18n'
import { mobile, outriggers, tower, towerAllow } from './crane'
import { mobileFlat, mobileOf, towerOf, type Params, type Tab } from './model'
import { LEG } from './stage'

type Ctx = CanvasRenderingContext2D
export interface ChartIn { tab: Tab; p: Params }

export function drawChart(ctx: Ctx, w: number, h: number, { tab, p }: ChartIn) {
  ctx.fillStyle = C.bg
  ctx.fillRect(0, 0, w, h)
  if (tab === 'mobile') {
    const tipC: [number, number][] = []
    const rat: [number, number][] = []
    const flat: [number, number][] = []
    for (let phi = 82; phi >= 10; phi -= 1) {
      const o = mobile(mobileOf(p, phi))
      tipC.push([o.R, o.Wtip])
      rat.push([o.R, o.rated])
      if (p.tilt > 0) flat.push([o.R, mobile({ ...mobileOf(p, phi), tilt: 0 }).rated])
    }
    const now = mobile(mobileOf(p))
    const hi = Math.max(p.W * 1.25, Math.min(400, now.Wtip * 2.2), 50)
    const clip = (a: [number, number][]) => a.filter((q) => Number.isFinite(q[1]) && q[1] <= hi)
    const series: Series[] = [
      { pts: clip(tipC), color: C.red, label: tr('beban guling', 'tipping load'), width: 2, dash: [6, 4] },
      { pts: clip(rat), color: C.navy, label: tr('kapasitas izin 85%', 'rated capacity 85%'), width: 2.6 },
    ]
    if (p.tilt > 0) series.push({ pts: clip(flat), color: C.mute, label: tr('izin di tanah datar', 'rated on level ground'), width: 1.6, dash: [3, 3] })
    chart(ctx, 0, 0, w, h, {
      x: [0, Math.max(10, p.L + 2)], y: [0, hi], xlabel: tr('radius kerja R (m)', 'working radius R (m)'), ylabel: tr('beban (kN)', 'load (kN)'), series,
      vmarks: [{ v: p.sx / 2, color: C.mute, label: tr('outrigger', 'outrigger') }],
      dots: [{ x: now.R, y: p.W, color: p.W > now.rated ? C.red : '#2f9e6b', r: 6 }],
    })
    return
  }
  if (tab === 'tower') {
    const t = towerOf(p)
    const fs: [number, number][] = []
    const kern: [number, number][] = []
    const hi = Math.max(130, p.tw * 1.2)
    for (let r = 3; r <= t.Lj + 1e-9; r += 0.5) {
      const a = towerAllow(t, r, 1 / 3), k = towerAllow(t, r, 1 / 6)
      if (a <= hi) fs.push([r, a])
      if (k <= hi) kern.push([r, k])
    }
    const now = tower(t)
    chart(ctx, 0, 0, w, h, {
      x: [0, t.Lj], y: [0, hi], xlabel: tr('radius troli r (m)', 'trolley radius r (m)'), ylabel: tr('beban izin (kN)', 'allowable load (kN)'),
      series: [
        { pts: fs, color: C.red, label: tr('FS guling = 1,5', 'overturning FS = 1.5'), width: 2, dash: [6, 4] },
        { pts: kern, color: C.navy, label: tr('tanpa angkat (e = B/6)', 'no uplift (e = B/6)'), width: 2.6 },
      ],
      dots: [{ x: t.r, y: t.W, color: now.fs < 1.5 ? C.red : now.state === 'angkat' ? C.orange : '#2f9e6b', r: 6 }],
    })
    return
  }
  const mo = mobile(mobileFlat(p))
  const cols: [number, number][][] = [[], [], [], []]
  let ok = true
  for (let a = 0; a <= 360; a += 3) {
    const o = outriggers(mo.N, mo.Mc, a, p.sx, p.sy)
    if (o.state === 'guling') { ok = false; continue }
    o.R.forEach((R, j) => cols[j].push([a, R]))
  }
  const now = outriggers(mo.N, mo.Mc, p.psi, p.sx, p.sy)
  const lim = p.qa * p.pad * p.pad
  const hi = Math.max(lim * 1.15, ...cols.flat().map((q) => q[1] * 1.1), 10)
  chart(ctx, 0, 0, w, h, {
    x: [0, 360], y: [0, hi], xlabel: tr('sudut putar boom ψ (°; 0 = ke depan)', 'boom slew angle ψ (°; 0 = over the front)'), ylabel: tr('reaksi outrigger (kN)', 'outrigger reaction (kN)'),
    series: cols.map((pts, j) => ({ pts, color: LEG[j], label: `R${j + 1}`, width: 2.3 })),
    hmarks: [{ v: lim, color: C.red, label: tr('izin tanah × luas pelat', 'allowable × pad area') }],
    vmarks: [{ v: p.psi, color: C.mute }],
    dots: ok || now.state !== 'guling' ? now.R.map((R, j) => ({ x: p.psi, y: R, color: LEG[j], r: 4.5 })) : [],
  })
}
