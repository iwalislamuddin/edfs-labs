import { useEffect, useMemo, useRef, useState } from 'react'
import { t } from '../../i18n'
import { fmt } from '../../lab/chart'
import { fitCanvas } from '../../lab/draw'
import { Check, Segmented, Slider } from '../../ui/controls'
import {
  bisect,
  draftFor,
  gzAt,
  gzCurve,
  gzLinear,
  gzMax,
  gzWallSided,
  heelState,
  heightOf,
  outline,
  pressureLoad,
  sectionAt,
  stabilityTheory,
  stableRoots,
  vanishing,
  wallSidedLimit,
} from './buoy'
import { drawChart, type ArchCurves, type StabCurves } from './charts'
import {
  archDefaults,
  archModel,
  ARCH_SHAPES,
  clampParams,
  FLUIDS,
  MATERIALS,
  parseQuery,
  RANGES,
  SETUPS,
  stabDefaults,
  stabModel,
  STAB_SHAPES,
  TANK_H,
  toQuery,
  type Params,
  type Setup,
} from './model'
import { drawArch, drawHeel, toWorld, type Layout } from './stage'

const rad = (d: number) => (d * Math.PI) / 180
const deg = (r: number) => (r * 180) / Math.PI

// ---------- perhitungan memo ----------

function computeArch(p: Params) {
  const m = archModel(p)
  const out = outline(m.dim)
  const H = heightOf(m.dim)
  const xmax = H * 1.25
  const th: [number, number][] = []
  for (let i = 0; i <= 100; i++) {
    const d = (xmax * i) / 100
    th.push([d, p.rho * p.g * sectionAt(m.dim, d).A])
  }
  const meas: [number, number][] = []
  for (let i = 1; i <= 12; i++) {
    const d = (xmax * i) / 12
    meas.push([d, pressureLoad(out, d, p.rho, p.g, 4).Fy])
  }
  const floats = m.W < m.Fmax * (1 - 1e-9)
  const dEq = floats ? draftFor(m.dim, m.W / (p.rho * p.g)) : null
  const dMeas = floats ? bisect((d) => pressureLoad(out, d, p.rho, p.g, 6).Fy - m.W, 0, H) : null
  const FmaxMeas = pressureLoad(out, H + 1, p.rho, p.g, 4).Fy
  const curves: ArchCurves = { H, W: m.W, Fmax: m.Fmax, dEq, th, meas }
  return { m, out, H, dEq, dMeas, FmaxMeas, curves }
}

function computeStab(p: Params) {
  const m = stabModel(p)
  const out = outline(m.dim)
  const th = stabilityTheory(m.dim, m.Ad, m.G[1])
  const gz = gzCurve(out, m.G, m.Ad, p.rho, p.g)
  const roots = stableRoots(gz)
  // perhalus akar terdekat dengan integral tekanan penuh
  let phiS = roots.length ? roots[0] : 180
  if (roots.length) {
    const f = (x: number) => heelState(out, m.G, rad(x), m.Ad, p.rho, p.g, 4).GZ
    const a = Math.floor(phiS)
    if (f(a) <= 0 && f(a + 1) > 0) phiS = bisect(f, a, a + 1)
  }
  const vPlus = roots.length ? vanishing(gz, phiS, 1) : null
  const vMinus = roots.length ? vanishing(gz, phiS, -1) : null
  const gmax = roots.length ? gzMax(gz, phiS, vPlus ?? 180) : { gz: 0, deg: 0 }
  const hs = rad(0.5)
  const gmMeas =
    (heelState(out, m.G, hs, m.Ad, p.rho, p.g, 4).GZ - heelState(out, m.G, -hs, m.Ad, p.rho, p.g, 4).GZ) / (2 * Math.sin(hs))
  const up = heelState(out, m.G, 0, m.Ad, p.rho, p.g, 4)
  const curves: StabCurves = {
    gz,
    th,
    xg: m.G[0],
    wallLimit: wallSidedLimit(m.dim, th.d),
    sym: Math.abs(m.G[0]) < 1e-12,
  }
  return { m, out, th, gz, roots, phiS, vPlus, vMinus, gmax, gmMeas, up, curves }
}

export default function BuoyancyRoom({ query, onQuery }: { query: string; onQuery: (q: string) => void }) {
  const init = useMemo(() => parseQuery(query), []) // eslint-disable-line react-hooks/exhaustive-deps
  const [setup, setSetup] = useState<Setup>(init.setup)
  const [p, setP] = useState<Params>(init.params)
  const [grabbing, setGrabbing] = useState(false)

  useEffect(() => onQuery(toQuery(setup, p)), [setup, p]) // eslint-disable-line react-hooks/exhaustive-deps

  // ---- Archimedes: kurva & kesetimbangan ----
  const archKey = [p.sh, p.B, p.H, p.rb, p.tw, p.P, p.rho, p.g].join(',')
  const arch = useMemo(() => computeArch(p), [archKey]) // eslint-disable-line react-hooks/exhaustive-deps

  // ---- Stabilitas: kurva GZ(φ) ----
  const stabKey = [p.ss, p.Bs, p.Hs, p.tp, p.s, p.kg, p.lp, p.lx, p.lz, p.rho, p.g].join(',')
  const stab = useMemo(() => (setup === 'stabilitas' ? computeStab(p) : null), [setup, stabKey]) // eslint-disable-line react-hooks/exhaustive-deps

  // ---- keadaan dinamis (di luar React agar mulus) ----
  const sim = useRef({
    d: arch.dMeas ?? TANK_H, // sarat benda (Archimedes)
    v: 0,
    phi: rad(init.params.ph), // sudut miring (rad)
    w: 0,
    dragging: false,
    off: 0, // offset pegangan vertikal (Archimedes)
    a0: 0, // sudut pegangan awal (Stabilitas)
    phi0: 0,
  })
  const live = useRef({ setup, p, arch, stab })
  live.current = { setup, p, arch, stab }
  const stageRef = useRef<HTMLCanvasElement>(null)
  const plotRef = useRef<HTMLCanvasElement>(null)
  const layout = useRef<Layout | null>(null)

  useEffect(() => {
    let raf = 0
    let last = performance.now()
    const t0 = last
    const frame = (now: number) => {
      const dt = Math.max(0, Math.min(0.04, (now - last) / 1000))
      last = now
      const L = live.current
      const S = sim.current
      // --- dinamika ---
      if (!S.dragging && L.p.free) {
        if (L.setup === 'archimedes') {
          const { m } = L.arch
          const mass = m.W / L.p.g + 0.5 * L.p.rho * L.p.B * L.p.B
          const c = 2 * 0.3 * Math.sqrt(L.p.rho * L.p.g * L.p.B * mass)
          const n = Math.max(1, Math.ceil(dt / 0.002))
          const hh = dt / n
          for (let i = 0; i < n; i++) {
            const Fb = L.p.rho * L.p.g * sectionAt(m.dim, S.d).A
            S.v += ((m.W - Fb - c * S.v) / mass) * hh
            S.d += S.v * hh
            if (S.d > TANK_H) {
              S.d = TANK_H
              S.v = Math.min(S.v, 0)
            }
            if (S.d < -0.8) {
              S.d = -0.8
              S.v = Math.max(S.v, 0)
            }
          }
        } else if (L.stab) {
          const dim = L.stab.m.dim
          const B = dim.B
          const H = heightOf(dim)
          const k2 = ((B * B + H * H) / 12) * 1.2
          const GM = L.stab.th.GM
          const wn = Math.sqrt(L.p.g * Math.max(Math.abs(GM), 0.3)) / Math.sqrt(k2)
          const c = 2 * 0.12 * wn
          if (GM < 0 && Math.abs(S.phi) < 1e-3 && Math.abs(S.w) < 1e-3) S.w = 0.01 // goyangan kecil di kesetimbangan tak stabil
          const n = Math.max(1, Math.ceil(dt / 0.004))
          const hh = dt / n
          for (let i = 0; i < n; i++) {
            const gz = gzAt(L.stab.gz, deg(S.phi))
            S.w += (-(L.p.g * gz) / k2 - c * S.w) * hh
            S.phi += S.w * hh
            if (S.phi > Math.PI) S.phi -= 2 * Math.PI
            if (S.phi <= -Math.PI) S.phi += 2 * Math.PI
          }
        }
      }
      // --- gambar ---
      const t = (now - t0) / 1e3
      const c = stageRef.current
      if (c) {
        const { w, h, ctx } = fitCanvas(c)
        layout.current =
          L.setup === 'archimedes'
            ? drawArch(ctx, w, h, { p: L.p, d: S.d, t, held: S.dragging || !L.p.free })
            : drawHeel(ctx, w, h, { p: L.p, phi: S.phi, t })
      }
      const pc = plotRef.current
      if (pc) {
        const { w, h, ctx } = fitCanvas(pc)
        drawChart(ctx, w, h, {
          setup: L.setup,
          p: L.p,
          arch: L.arch.curves,
          stab: L.stab?.curves ?? null,
          live: { d: S.d, deg: deg(S.phi) },
        })
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [])

  const set = (key: keyof Params) => (val: number) => setP((old) => clampParams({ ...old, [key]: val }))
  const setMany = (o: Partial<Params>) => setP((old) => clampParams({ ...old, ...o }))
  const setPhi = (degv: number) => {
    sim.current.phi = rad(degv)
    sim.current.w = 0
    setMany({ ph: Math.round(degv) })
  }

  // ---- pointer ----
  const local = (e: React.PointerEvent) => {
    const r = (e.target as HTMLCanvasElement).getBoundingClientRect()
    return [e.clientX - r.left, e.clientY - r.top] as const
  }
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const l = layout.current
    if (!l) return
    const [x, y] = local(e)
    if (!l.hit(x, y)) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const S = sim.current
    S.dragging = true
    S.v = 0
    S.w = 0
    if (setup === 'archimedes') {
      const [, wz] = toWorld(l.view, x, y)
      S.off = wz + S.d
    } else if (l.pivot) {
      S.a0 = Math.atan2(-(y - l.pivot[1]), x - l.pivot[0])
      S.phi0 = S.phi
    }
    setGrabbing(true)
  }
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const l = layout.current
    if (!l) return
    const [x, y] = local(e)
    const S = sim.current
    if (!S.dragging) {
      e.currentTarget.style.cursor = l.hit(x, y) ? 'grab' : 'default'
      return
    }
    if (setup === 'archimedes') {
      const [, wz] = toWorld(l.view, x, y)
      S.d = Math.min(TANK_H, Math.max(-0.8, S.off - wz))
    } else if (l.pivot) {
      const a = Math.atan2(-(y - l.pivot[1]), x - l.pivot[0])
      let dA = a - S.a0
      while (dA > Math.PI) dA -= 2 * Math.PI
      while (dA < -Math.PI) dA += 2 * Math.PI
      let ph = S.phi0 - dA
      while (ph > Math.PI) ph -= 2 * Math.PI
      while (ph <= -Math.PI) ph += 2 * Math.PI
      S.phi = ph
    }
  }
  const onUp = () => {
    const S = sim.current
    if (!S.dragging) return
    S.dragging = false
    setGrabbing(false)
    if (setup === 'stabilitas') setMany({ ph: Math.round(deg(S.phi)) })
  }

  const changeSetup = (s: Setup) => {
    setSetup(s)
    sim.current.dragging = false
  }

  const tip =
    setup === 'archimedes'
      ? t('Tarik benda naik-turun: gaya tangan = W − Fb. Lepas untuk melihat benda mencari sarat kesetimbangan (bila "Lepaskan" aktif).', 'Drag the body up and down: hand force = W − Fb. Release to watch it find its equilibrium draft (when "Release" is on).')
      : t('Tarik lambung untuk memiringkannya (berputar terhadap G). Lepas: benda menggoyang kembali tegak, mengambang miring (loll), atau terguling.', 'Drag the hull to heel it (rotates about G). Release: the body rocks back upright, floats at an angle of loll, or capsizes.')

  return (
    <div className="room">
      <div className="room-bar">
        <a href="#/" className="crumb">
          ← Lobby
        </a>
        <span className="crumb-path">
          Zone {t('Fluida', 'Fluids')} › <b>Room Buoyancy</b>
        </span>
        <Segmented value={setup} options={SETUPS.map((x) => ({ id: x.id, label: x.label, title: x.hint }))} onChange={changeSetup} />
        <button
          className="btn ghost sm"
          onClick={() => navigator.clipboard?.writeText(location.href)}
          title={t('Salin tautan eksperimen ini (parameter tersimpan di URL)', 'Copy the link to this experiment (parameters are stored in the URL)')}
        >
          {t('Salin tautan', 'Copy link')}
        </button>
      </div>

      <div className="room-grid">
        <section className="stage-col">
          <div className="card stage-card">
            <canvas
              ref={stageRef}
              className={`stage ${grabbing ? 'grabbing' : ''}`}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
            />
            <div className="stage-tip wide-only">{tip}</div>
          </div>
          <div className="card plot-card">
            <div className="plot-head">
              <b>{setup === 'archimedes' ? t('Gaya apung terhadap sarat', 'Buoyant force vs draft') : t('Lengan penegak GZ terhadap sudut miring', 'Righting arm GZ vs heel angle')}</b>
              <span style={{ color: 'var(--mute)', fontSize: 13 }}>
                {setup === 'archimedes' ? t('garis = rumus · hijau = integral tekanan', 'line = formula · green = pressure integral') : t('hijau = integral tekanan · putus-putus = rumus teori', 'green = pressure integral · dashed = theory formula')}
              </span>
            </div>
            <canvas ref={plotRef} className="plot" />
          </div>
        </section>

        <aside className="side-col">
          {setup === 'archimedes' ? (
            <ArchPanel
              p={p}
              set={set}
              setMany={setMany}
              onSettle={() => {
                sim.current.d = arch.dMeas ?? TANK_H
                sim.current.v = 0
              }}
              onSink={() => {
                sim.current.d = TANK_H
                sim.current.v = 0
              }}
              onLift={() => {
                sim.current.d = -0.6
                sim.current.v = 0
              }}
              onShape={(sh) => {
                setP((o) => clampParams(archDefaults(sh, o)))
              }}
            />
          ) : (
            <StabPanel p={p} set={set} setMany={setMany} setPhi={setPhi} onShape={(sh) => setP((o) => clampParams(stabDefaults(sh, o)))} onG={() => stab && setMany({ kg: Math.round(centroidY(stab) * 100) / 100 })} />
          )}
          <div className="card">
            <h3>{setup === 'archimedes' ? t('Rumus vs integral tekanan', 'Formula vs pressure integral') : t('Rumus vs integral tekanan (GM, GZ)', 'Formula vs pressure integral (GM, GZ)')}</h3>
            {setup === 'archimedes' ? <ArchTable p={p} a={arch} /> : stab && <StabTable p={p} s={stab} />}
          </div>
        </aside>
      </div>

      <Notes setup={setup} p={p} />
    </div>
  )
}

/** Tinggi pusat berat penampang tertutup (lambung homogen). */
function centroidY(s: { m: { dim: Parameters<typeof sectionAt>[0] } }) {
  return sectionAt(s.m.dim, heightOf(s.m.dim)).yB
}

// ---------- panel kontrol ----------

type SetFn = (key: keyof Params) => (v: number) => void

function FluidSelect({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const match = FLUIDS.find((f) => f.rho === value)
  return (
    <label className="check" style={{ marginBottom: 10, display: 'flex', justifyContent: 'space-between' }}>
      <span>{t('Fluida', 'Fluid')}</span>
      <select className="speed" value={match ? String(match.rho) : ''} onChange={(e) => e.target.value && onChange(Number(e.target.value))}>
        {!match && <option value="">ρ = {fmt(value, 0)}</option>}
        {FLUIDS.map((f) => (
          <option key={f.label} value={f.rho}>
            {f.label} ({f.rho})
          </option>
        ))}
      </select>
    </label>
  )
}

function ArchPanel({
  p,
  set,
  setMany,
  onSettle,
  onSink,
  onLift,
  onShape,
}: {
  p: Params
  set: SetFn
  setMany: (o: Partial<Params>) => void
  onSettle: () => void
  onSink: () => void
  onLift: () => void
  onShape: (s: Params['sh']) => void
}) {
  const match = MATERIALS.find((m) => m.rho === p.rb)
  return (
    <>
      <div className="card">
        <h3>{t('Benda', 'Body')}</h3>
        <div style={{ marginBottom: 12 }}>
          <Segmented value={p.sh} options={ARCH_SHAPES} onChange={onShape} />
        </div>
        <Slider label={p.sh === 'lingkaran' ? t('Diameter', 'Diameter') : t('Lebar', 'Width')} symbol="B" unit="m" value={p.B} {...RANGES.B} onChange={set('B')} />
        {p.sh !== 'lingkaran' && <Slider label={t('Tinggi', 'Height')} symbol="H" unit="m" value={p.H} {...RANGES.H} onChange={set('H')} />}
        <label className="check" style={{ marginBottom: 10, display: 'flex', justifyContent: 'space-between' }}>
          <span>{t('Bahan', 'Material')}</span>
          <select className="speed" value={match ? String(match.rho) : ''} onChange={(e) => e.target.value && setMany({ rb: Number(e.target.value) })}>
            {!match && <option value="">ρ = {fmt(p.rb, 0)}</option>}
            {MATERIALS.map((m) => (
              <option key={m.label} value={m.rho}>
                {m.label} ({m.rho})
              </option>
            ))}
          </select>
        </label>
        <Slider label={t('Rapat massa bahan', 'Material density')} symbol="ρb" unit="kg/m³" value={p.rb} {...RANGES.rb} onChange={set('rb')} />
        {p.sh === 'berongga' && <Slider label={t('Tebal dinding', 'Wall thickness')} symbol="t" unit="m" value={p.tw} {...RANGES.tw} onChange={set('tw')} hint={t('Rongga berisi udara (massa diabaikan)', 'The cavity is filled with air (mass neglected)')} />}
        <Slider label={t('Beban tambahan di atas', 'Added load on top')} symbol="P" unit="kN/m" value={p.P} {...RANGES.P} onChange={set('P')} />
      </div>
      <div className="card">
        <h3>{t('Fluida & gerak', 'Fluid & motion')}</h3>
        <FluidSelect value={p.rho} onChange={set('rho')} />
        <Slider label={t('Rapat massa fluida', 'Fluid density')} symbol="ρ" unit="kg/m³" value={p.rho} {...RANGES.rho} onChange={set('rho')} />
        <Slider label={t('Gravitasi', 'Gravity')} symbol="g" unit="m/s²" value={p.g} {...RANGES.g} onChange={set('g')} hint={t('Bumi 9,81 · Bulan 1,62 — sarat tidak berubah', 'Earth 9.81 · Moon 1.62 — draft does not change')} />
        <div style={{ marginBottom: 10 }}>
          <Check label={t('Lepaskan (benda bergerak mencari kesetimbangan)', 'Release (body moves to find equilibrium)')} checked={p.free === 1} onChange={(v) => setMany({ free: v ? 1 : 0 })} />
        </div>
        <div className="btn-row" style={{ marginTop: 0 }}>
          <button className="btn ghost sm" onClick={onSettle}>
            {t('Ke kesetimbangan', 'To equilibrium')}
          </button>
          <button className="btn ghost sm" onClick={onSink}>
            {t('Tekan ke dasar', 'Push to bottom')}
          </button>
          <button className="btn ghost sm" onClick={onLift}>
            {t('Angkat ke udara', 'Lift into air')}
          </button>
        </div>
      </div>
    </>
  )
}

function StabPanel({
  p,
  set,
  setMany,
  setPhi,
  onShape,
  onG,
}: {
  p: Params
  set: SetFn
  setMany: (o: Partial<Params>) => void
  setPhi: (d: number) => void
  onShape: (s: Params['ss']) => void
  onG: () => void
}) {
  return (
    <>
      <div className="card">
        <h3>{t('Penampang', 'Section')}</h3>
        <div style={{ marginBottom: 12 }}>
          <Segmented value={p.ss} options={STAB_SHAPES} onChange={onShape} />
        </div>
        <Slider label={p.ss === 'lingkaran' ? t('Diameter', 'Diameter') : t('Lebar', 'Width')} symbol="B" unit="m" value={p.Bs} {...RANGES.Bs} onChange={set('Bs')} />
        {p.ss !== 'lingkaran' && <Slider label={t('Tinggi', 'Height')} symbol="H" unit="m" value={p.Hs} {...RANGES.Hs} onChange={set('Hs')} />}
        {p.ss === 'trapesium' && <Slider label={t('Lebar dasar / lebar atas', 'Base width / top width')} symbol="bb/B" unit="" value={p.tp} {...RANGES.tp} onChange={set('tp')} />}
        <Slider label={t('Rapat massa relatif lambung (luas terendam)', 'Relative hull density (submerged area)')} symbol="s" unit="" value={p.s} {...RANGES.s} onChange={set('s')} hint={t('s = berat lambung ÷ berat air yang dipindahkan bila penuh', 's = hull weight ÷ weight of water displaced when full')} />
        <Slider label={t('Pusat berat dari lunas', 'Centre of gravity above keel')} symbol="KG" unit="m" value={p.kg} {...RANGES.kg} onChange={set('kg')} />
        <div className="btn-row" style={{ marginTop: 0, marginBottom: 12 }}>
          <button className="btn ghost sm" onClick={onG}>
            {t('G di titik berat penampang', 'G at section centroid')}
          </button>
        </div>
        <FluidSelect value={p.rho} onChange={set('rho')} />
      </div>
      <div className="card">
        <h3>{t('Beban samping (uji miring)', 'Side load (inclining test)')}</h3>
        <Slider label={t('Berat beban ÷ berat lambung', 'Load weight ÷ hull weight')} symbol="P/W" unit="" value={p.lp} {...RANGES.lp} onChange={set('lp')} />
        <Slider label={t('Posisi mendatar (× B/2)', 'Horizontal position (× B/2)')} symbol="x" unit="" value={p.lx} {...RANGES.lx} onChange={set('lx')} />
        <Slider label={t('Tinggi dari lunas (× H)', 'Height above keel (× H)')} symbol="z" unit="" value={p.lz} {...RANGES.lz} onChange={set('lz')} />
      </div>
      <div className="card">
        <h3>{t('Sudut miring', 'Heel angle')}</h3>
        <Slider label={t('Sudut miring (+ = ke kanan)', 'Heel angle (+ = to the right)')} symbol="φ" unit="°" value={p.ph} {...RANGES.ph} onChange={setPhi} />
        <div style={{ marginBottom: 10 }}>
          <Check label={t('Lepaskan (goyang menuju kesetimbangan)', 'Release (rock toward equilibrium)')} checked={p.free === 1} onChange={(v) => setMany({ free: v ? 1 : 0 })} />
        </div>
        <div className="btn-row" style={{ marginTop: 0 }}>
          <button className="btn ghost sm" onClick={() => setPhi(0)}>
            {t('Tegak', 'Upright')}
          </button>
          <button className="btn ghost sm" onClick={() => setPhi(15)}>
            {t('Miring 15°', 'Heel 15°')}
          </button>
          <button className="btn ghost sm" onClick={() => setPhi(60)}>
            {t('Miring 60°', 'Heel 60°')}
          </button>
        </div>
      </div>
    </>
  )
}

// ---------- tabel ----------

type Row = [string, number | null, number | null, string, number?]

function Readout({ rows, first, second }: { rows: Row[]; first: string; second: string }) {
  return (
    <table className="readout">
      <thead>
        <tr>
          <th />
          <th>{first}</th>
          <th>{second}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([lab, a, b, u, d = 2]) => (
          <tr key={lab}>
            <th>{lab}</th>
            <td>
              {a === null ? '—' : fmt(a, d)} <small>{u}</small>
            </td>
            <td>{b === null ? '—' : fmt(b, d)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function ArchTable({ p, a }: { p: Params; a: ReturnType<typeof computeArch> }) {
  const { m, dEq, dMeas, H, out, FmaxMeas } = a
  const kN = 1e3
  const sRel = m.W / (p.rho * p.g * m.Afull)
  if (dEq === null || dMeas === null) {
    return (
      <>
        <Readout
          rows={[
            [t('Berat total W', 'Total weight W'), m.W / kN, null, 'kN/m'],
            [t('Gaya apung maks (terbenam penuh)', 'Max buoyant force (fully submerged)'), m.Fmax / kN, FmaxMeas / kN, 'kN/m'],
            [t('Rapat massa rata-rata ρ̄/ρ', 'Mean relative density ρ̄/ρ'), sRel, null, '', 3],
            [t('Reaksi dasar N = W − Fb', 'Bottom reaction N = W − Fb'), (m.W - m.Fmax) / kN, (m.W - FmaxMeas) / kN, 'kN/m'],
          ]}
          first={t('Rumus', 'Formula')}
          second={t('Integrasi', 'Integration')}
        />
        <p style={{ fontSize: 13, margin: '8px 0 0' }}>
          <b style={{ color: 'var(--red, #b5452f)' }}>{t('Tenggelam:', 'Sunk:')}</b>{' '}
          {t('berat melebihi gaya apung maksimum ρ·g·A — benda diam di dasar bak. Kurangi beban atau pakai rongga (kotak berongga) agar ρ̄ < ρ.', 'weight exceeds the maximum buoyant force ρ·g·A — the body rests on the tank bottom. Reduce the load or use a cavity (hollow box) so that ρ̄ < ρ.')}
        </p>
      </>
    )
  }
  const sec = sectionAt(m.dim, dEq)
  const pl = pressureLoad(out, dMeas, p.rho, p.g, 6)
  const mass = m.W / p.g + 0.5 * p.rho * p.B * p.B
  const Tn = sec.w > 0 ? 2 * Math.PI * Math.sqrt(mass / (p.rho * p.g * sec.w)) : null
  const Pmax = (m.Fmax - m.Wb) / kN
  const rows: Row[] = [
    [t('Berat total W (benda + beban)', 'Total weight W (body + load)'), m.W / kN, null, 'kN/m'],
    [t('Rapat massa rata-rata ρ̄/ρ', 'Mean relative density ρ̄/ρ'), sRel, null, '', 3],
    [t('Sarat d* (Fb = W)', 'Draft d* (Fb = W)'), dEq, dMeas, 'm', 3],
    [t('Gaya apung Fb pada d*', 'Buoyant force Fb at d*'), (p.rho * p.g * sec.A) / kN, pl.Fy / kN, 'kN/m'],
    [t('Muncul di atas air f = H − d*', 'Freeboard f = H − d*'), H - dEq, H - dMeas, 'm', 3],
    [t('Fraksi terendam A/Apenuh', 'Submerged fraction A/Afull'), sec.A / m.Afull, null, '', 3],
    [t('Pusat apung KB (dari dasar)', 'Centre of buoyancy KB (from bottom)'), sec.yB, null, 'm', 3],
    [t('Garis kerja Fb (x dari sumbu)', 'Line of action of Fb (x from axis)'), 0, pl.Fy > 0 ? pl.M / pl.Fy : null, 'm', 4],
    [t('Beban tambahan maks. sebelum tenggelam', 'Max added load before sinking'), Pmax, (FmaxMeas - m.Wb) / kN, 'kN/m'],
    [t('Periode angguk T (massa tambah ½ρB²)', 'Heave period T (added mass ½ρB²)'), Tn, null, 's', 2],
  ]
  return (
    <>
      <Readout rows={rows} first={t('Rumus', 'Formula')} second={t('Integrasi', 'Integration')} />
      <p style={{ fontSize: 13, margin: '8px 0 0' }}>
        {Math.abs(m.W - m.Fmax) / m.Fmax < 0.003 ? (
          <>
            <b style={{ color: 'var(--orange)' }}>{t('Melayang:', 'Neutrally buoyant:')}</b>{' '}
            {t('ρ̄ ≈ ρ — benda hampir netral, sedikit saja berubah ia naik atau turun.', 'ρ̄ ≈ ρ — the body is almost neutral; the slightest change makes it rise or sink.')}
          </>
        ) : (
          <>
            {t('Mengapung:', 'Floating:')} <code>Fb = W</code> {t('pada sarat', 'at draft')} <code>d*</code>
            {t(`; selisih beban sampai tenggelam ${fmt(Pmax - p.P, 2)} kN/m lagi.`, `; remaining load margin before sinking: ${fmt(Pmax - p.P, 2)} kN/m.`)}
          </>
        )}
      </p>
      <small className="slider-hint" style={{ marginTop: 6 }}>
        {t('Kolom kanan: tekanan ρ·g·(muka air − y) dijumlahkan pada sisi penampang yang basah, Σ p·n·ds (bukan dari rumus volume); sarat dicari sampai gaya tegaknya = W. Per 1 m panjang tegak lurus gambar.', 'Right column: the pressure ρ·g·(water level − y) is summed over the wetted side of the section, Σ p·n·ds (not from a volume formula); the draft is found until the vertical force = W. Per 1 m of length perpendicular to the drawing.')}
      </small>
    </>
  )
}

type StabMemo = NonNullable<ReturnType<typeof computeStab>>

function StabTable({ p, s }: { p: Params; s: StabMemo }) {
  const { m, th, gmMeas, up } = s
  const KG = m.G[1]
  const KBm = up.B[1] + KG
  const dMeas = up.yw + KG
  const phi = rad(p.ph)
  const hs = heelState(s.out, m.G, phi, m.Ad, p.rho, p.g, 6)
  const lim = wallSidedLimit(m.dim, th.d)
  const wallOK = lim !== null && Math.abs(Math.tan(phi)) <= lim
  const gzTh = wallOK ? gzWallSided(th, phi, m.G[0]) : gzLinear(th.GM, phi, m.G[0])
  const Wt = p.rho * p.g * m.Ad
  const k2 = ((m.dim.B ** 2 + heightOf(m.dim) ** 2) / 12) * 1.2
  const Troll = th.GM > 0 ? (2 * Math.PI * Math.sqrt(k2)) / Math.sqrt(p.g * th.GM) : null
  const listTh = th.GM > 0 ? deg(Math.atan(m.G[0] / th.GM)) : null
  const rows: Row[] = [
    [t('Sarat d', 'Draft d'), th.d, dMeas, 'm', 3],
    [t('KB (pusat apung dari lunas)', 'KB (centre of buoyancy above keel)'), th.KB, KBm, 'm', 3],
    ['BM = I/V', th.BM, gmMeas + KG - KBm, 'm', 3],
    ['KM = KB + BM', th.KM, gmMeas + KG, 'm', 3],
    [t('KG (gabungan dengan beban)', 'KG (combined with load)'), KG, null, 'm', 3],
    ['GM = KM − KG', th.GM, gmMeas, 'm', 3],
    [t('Periode goyang Tφ = 2π·k/√(g·GM)', 'Roll period Tφ = 2π·k/√(g·GM)'), Troll, null, 's', 2],
  ]
  if (p.lp > 0) rows.push([t('Sudut miring setimbang φ', 'Equilibrium heel angle φ'), listTh, s.roots.length ? s.phiS : null, '°', 2])
  rows.push([t(`GZ pada φ = ${fmt(p.ph, 0)}° (${wallOK ? 'sisi tegak' : 'linear'})`, `GZ at φ = ${fmt(p.ph, 0)}° (${wallOK ? 'wall-sided' : 'linear'})`), gzTh, hs.GZ, 'm', 3])
  rows.push([t(`Momen penegak W·GZ pada φ = ${fmt(p.ph, 0)}°`, `Righting moment W·GZ at φ = ${fmt(p.ph, 0)}°`), (Wt * gzTh) / 1e3, (Wt * hs.GZ) / 1e3, 'kN·m/m', 1])
  rows.push([t('GZ maksimum', 'Maximum GZ'), null, s.roots.length ? s.gmax.gz : null, 'm', 3])
  rows.push([t('  pada sudut', '  at angle'), null, s.roots.length ? s.gmax.deg : null, '°', 1])
  rows.push([t('Sudut hilang stabilitas φv (+)', 'Angle of vanishing stability φv (+)'), null, s.vPlus, '°', 1])
  if (s.vMinus !== null && Math.abs(s.vMinus + (s.vPlus ?? 0)) > 0.5) rows.push([t('Sudut hilang stabilitas φv (−)', 'Angle of vanishing stability φv (−)'), null, s.vMinus, '°', 1])
  return (
    <>
      <Readout rows={rows} first={t('Rumus', 'Formula')} second={t('Integrasi', 'Integration')} />
      <p style={{ fontSize: 13, margin: '8px 0 0' }}>
        {th.GM > 0 ? (
          <>
            <b style={{ color: 'var(--green)' }}>{t('Stabil di posisi tegak:', 'Stable when upright:')}</b>{' '}
            {t(`M di atas G sejauh GM = ${fmt(th.GM, 3)} m.`, `M lies above G by GM = ${fmt(th.GM, 3)} m.`)}
          </>
        ) : (
          <>
            <b style={{ color: 'var(--orange)' }}>GM &lt; 0:</b> {t('tegak tidak stabil', 'upright is unstable')} —{' '}
            {s.roots.length && Math.abs(s.phiS) < 90 ? <>{t(`benda miring ke sudut loll ≈ ${fmt(Math.abs(s.phiS), 1)}°.`, `the body heels to an angle of loll ≈ ${fmt(Math.abs(s.phiS), 1)}°.`)}</> : <>{t('benda terguling.', 'the body capsizes.')}</>}
          </>
        )}
      </p>
      <small className="slider-hint" style={{ marginTop: 6 }}>
        {t('Kolom kanan: pada tiap sudut, muka air dicari sampai luas terendam = berat ÷ ρg, lalu gaya & momen tekanan dijumlahkan pada sisi yang basah; lengan GZ = momen terhadap G ÷ gaya apung. GM terukur = kemiringan GZ di φ = 0. Rumus sisi tegak berlaku bila dek tidak tenggelam dan lunas tidak muncul (persegi).', 'Right column: at each angle the waterline is found until the submerged area = weight ÷ ρg, then the pressure force & moment are summed over the wetted side; arm GZ = moment about G ÷ buoyant force. Measured GM = slope of GZ at φ = 0. The wall-sided formula holds while the deck is not immersed and the keel does not emerge (rectangle).')}
      </small>
    </>
  )
}

// ---------- catatan ----------

function Notes({ setup, p }: { setup: Setup; p: Params }) {
  const concept: React.ReactNode[] = []
  const tryThis: React.ReactNode[] = []
  if (setup === 'archimedes') {
    concept.push(
      <>
        <b>{t('Prinsip Archimedes:', 'Archimedes principle:')}</b>{' '}
        {t('gaya apung = berat fluida yang dipindahkan,', 'buoyant force = weight of the fluid displaced,')} <code>Fb = ρ·g·V {t('terendam', 'submerged')}</code>
        {t(', bekerja ke atas melalui pusat berat volume terendam (pusat apung B).', ', acting upward through the centroid of the submerged volume (centre of buoyancy B).')}
      </>,
      <>
        <b>{t('Kesetimbangan:', 'Equilibrium:')}</b> {t('benda mengapung pada sarat d* tempat Fb(d*) = W. Untuk balok persegi', 'the body floats at the draft d* where Fb(d*) = W. For a rectangular block')}{' '}
        <code>d*/H = ρ̄/ρ</code> {t('(rapat massa relatif).', '(relative density).')}
      </>,
      <>
        <b>{t('Mengapung, melayang, tenggelam:', 'Floating, neutrally buoyant, sinking:')}</b>{' '}
        {t('ρ̄ < ρ mengapung, ρ̄ ≈ ρ melayang, ρ̄ > ρ tenggelam. ρ̄ dihitung dari berat total (termasuk beban dan rongga) dibagi volume penuh benda.', 'ρ̄ < ρ floats, ρ̄ ≈ ρ is neutrally buoyant, ρ̄ > ρ sinks. ρ̄ is computed from the total weight (including load and cavity) divided by the full volume of the body.')}
      </>,
      <>
        <b>{t('Mengapa baja bisa mengapung:', 'Why steel can float:')}</b>{' '}
        {t('yang dihitung adalah volume terendam keseluruhan lambung, bukan volume bahannya. Kotak berongga tipis punya ρ̄ jauh di bawah ρ air.', 'what counts is the submerged volume of the whole hull, not the volume of the material. A thin hollow box has ρ̄ far below the density of water.')}
      </>,
    )
    tryThis.push(t('Pilih Balok + Kayu jati: d*/H = 0,65. Naikkan beban P sedikit demi sedikit — lihat sarat naik, lalu "Beban maks." di tabel.', 'Choose Block + Teak wood: d*/H = 0.65. Increase the load P gradually — watch the draft rise, then the "Max added load" in the table.'))
    tryThis.push(t('Pilih Air laut atau Raksa: sarat berkurang menurut ρ̄/ρ; benda baja pun mengapung di raksa.', 'Choose Seawater or Mercury: the draft decreases according to ρ̄/ρ; even a steel body floats on mercury.'))
    tryThis.push(t('Kotak berongga baja: tebalkan dinding t sampai ρ̄ melewati ρ — benda tiba-tiba tenggelam.', 'Steel hollow box: thicken the wall t until ρ̄ exceeds ρ — the body suddenly sinks.'))
    tryThis.push(t('Tarik benda ke bawah (matikan "Lepaskan" untuk menahan): gaya tangan = Fb − W, naik sampai benda terbenam penuh lalu konstan.', 'Pull the body down (turn off "Release" to hold it): hand force = Fb − W, rising until the body is fully submerged and then constant.'))
    tryThis.push(t('Ubah gravitasi: W dan Fb sama-sama ∝ g, sarat tetap — hanya periode angguk yang berubah.', 'Change gravity: W and Fb are both ∝ g, so the draft stays the same — only the heave period changes.'))
  } else {
    concept.push(
      <>
        <b>{t('Metasentrum:', 'Metacentre:')}</b>{' '}
        {t('untuk sudut miring kecil garis kerja gaya apung memotong sumbu simetri di M. Jarak', 'for small heel angles the line of action of the buoyant force intersects the axis of symmetry at M. The distance')}{' '}
        <code>BM = I/V</code> {t('(inersia garis air ÷ volume terendam). Stabil bila M di atas G:', '(waterplane inertia ÷ submerged volume). Stable when M is above G:')}{' '}
        <code>GM = KB + BM − KG &gt; 0</code>.
      </>,
      <>
        <b>{t('Lengan penegak:', 'Righting arm:')}</b> {t('bila miring φ, momen penegak =', 'when heeled by φ, the righting moment =')} <code>W·GZ</code>,{' '}
        {t('dengan GZ = jarak mendatar antara garis kerja berat (lewat G) dan gaya apung (lewat B). Kurva GZ(φ) menentukan stabilitas besar: GZ maks., sudut hilang stabilitas, dan energi (luas di bawah kurva).', 'where GZ = horizontal distance between the lines of action of the weight (through G) and the buoyant force (through B). The GZ(φ) curve governs large-angle stability: maximum GZ, angle of vanishing stability, and energy (area under the curve).')}
      </>,
      <>
        <b>{t('Rumus sisi tegak', 'Wall-sided formula')}</b> {t('(ponton):', '(pontoon):')} <code>GZ = sinφ·(GM + ½·BM·tan²φ)</code>,{' '}
        {t('berlaku sampai dek menyentuh air atau lunas muncul. Silinder berpusat G:', 'valid until the deck touches the water or the keel emerges. Cylinder centred at G:')} <code>GZ = (R − KG)·sinφ</code>{' '}
        {t('— lurus, tanpa batas.', '— linear, with no limit.')}
      </>,
      <>
        <b>{t('Beban samping', 'Side load')}</b> {t('menggeser G ke samping dan menaikkannya: kapal miring ke sudut', 'shifts G sideways and raises it: the ship heels to an angle')}{' '}
        <code>tanφ ≈ xg/GM</code> {t('(prinsip uji miring/inclining test yang dipakai untuk mencari KG kapal).', '(the principle of the inclining test used to find the ship’s KG).')}
      </>,
    )
    tryThis.push(t('Ponton bawaan: naikkan KG sampai GM < 0 (≈ 3,1 m untuk lambung B = 6 m) lalu lepaskan dari 0 — benda menggoyang ke sudut loll.', 'Default pontoon: raise KG until GM < 0 (≈ 3.1 m for a hull with B = 6 m) then release from 0 — the body rocks to the angle of loll.'))
    tryThis.push(t('Beri beban samping P/W = 0,1 di x = 0,8: bandingkan sudut miring setimbang rumus xg/GM dengan integral di tabel.', 'Apply a side load P/W = 0.1 at x = 0.8: compare the equilibrium heel angle from the formula xg/GM with the integral in the table.'))
    tryThis.push(t('Pilih Katamaran: BM sangat besar (dua lambung berjauhan) tetapi GZ lenyap cepat begitu dek menyentuh air.', 'Choose Catamaran: BM is very large (two widely spaced hulls) but GZ vanishes quickly once the deck touches the water.'))
    tryThis.push(t('Silinder: GM = R − KG di semua sarat. Geser KG di atas R — silinder tak punya posisi tegak stabil.', 'Cylinder: GM = R − KG at every draft. Move KG above R — the cylinder has no stable upright position.'))
    tryThis.push(t('Lambung V penuh dengan G di titik berat penampang: bandingkan GM dengan ponton setinggi sama.', 'Full V hull with G at the section centroid: compare GM with a pontoon of the same height.'))
    if (p.lp > 0) tryThis.push(t('Matikan "Lepaskan" lalu geser sudut φ: baca GZ & momen penegak di tabel pada sudut itu.', 'Turn off "Release" then move the angle φ: read GZ & the righting moment in the table at that angle.'))
  }
  return (
    <div className="notes">
      <div className="card">
        <h3>{t('Catatan konsep', 'Concept notes')}</h3>
        <ul>
          {concept.map((c, i) => (
            <li key={i}>{c}</li>
          ))}
        </ul>
      </div>
      <div className="card">
        <h3>{t('Coba ini', 'Try this')}</h3>
        <ol>
          {tryThis.map((c, i) => (
            <li key={i}>{c}</li>
          ))}
        </ol>
      </div>
    </div>
  )
}
