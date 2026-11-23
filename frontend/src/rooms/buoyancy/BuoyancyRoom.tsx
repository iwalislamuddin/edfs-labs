import { useEffect, useMemo, useRef, useState } from 'react'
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
      const dt = Math.min(0.04, (now - last) / 1000)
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
      ? 'Tarik benda naik-turun: gaya tangan = W − Fb. Lepas untuk melihat benda mencari sarat kesetimbangan (bila "Lepaskan" aktif).'
      : 'Tarik lambung untuk memiringkannya (berputar terhadap G). Lepas: benda menggoyang kembali tegak, mengambang miring (loll), atau terguling.'

  return (
    <div className="room">
      <div className="room-bar">
        <a href="#/" className="crumb">
          ← Lobby
        </a>
        <span className="crumb-path">
          Zone Fluida › <b>Room Buoyancy</b>
        </span>
        <Segmented value={setup} options={SETUPS.map((x) => ({ id: x.id, label: x.label, title: x.hint }))} onChange={changeSetup} />
        <button
          className="btn ghost sm"
          onClick={() => navigator.clipboard?.writeText(location.href)}
          title="Salin tautan eksperimen ini (parameter tersimpan di URL)"
        >
          Salin tautan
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
              <b>{setup === 'archimedes' ? 'Gaya apung terhadap sarat' : 'Lengan penegak GZ terhadap sudut miring'}</b>
              <span style={{ color: 'var(--mute)', fontSize: 13 }}>
                {setup === 'archimedes' ? 'garis = rumus · hijau = integral tekanan' : 'hijau = integral tekanan · putus-putus = rumus teori'}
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
            <h3>{setup === 'archimedes' ? 'Rumus vs integral tekanan' : 'Rumus vs integral tekanan (GM, GZ)'}</h3>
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
      <span>Fluida</span>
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
        <h3>Benda</h3>
        <div style={{ marginBottom: 12 }}>
          <Segmented value={p.sh} options={ARCH_SHAPES} onChange={onShape} />
        </div>
        <Slider label={p.sh === 'lingkaran' ? 'Diameter' : 'Lebar'} symbol="B" unit="m" value={p.B} {...RANGES.B} onChange={set('B')} />
        {p.sh !== 'lingkaran' && <Slider label="Tinggi" symbol="H" unit="m" value={p.H} {...RANGES.H} onChange={set('H')} />}
        <label className="check" style={{ marginBottom: 10, display: 'flex', justifyContent: 'space-between' }}>
          <span>Bahan</span>
          <select className="speed" value={match ? String(match.rho) : ''} onChange={(e) => e.target.value && setMany({ rb: Number(e.target.value) })}>
            {!match && <option value="">ρ = {fmt(p.rb, 0)}</option>}
            {MATERIALS.map((m) => (
              <option key={m.label} value={m.rho}>
                {m.label} ({m.rho})
              </option>
            ))}
          </select>
        </label>
        <Slider label="Rapat massa bahan" symbol="ρb" unit="kg/m³" value={p.rb} {...RANGES.rb} onChange={set('rb')} />
        {p.sh === 'berongga' && <Slider label="Tebal dinding" symbol="t" unit="m" value={p.tw} {...RANGES.tw} onChange={set('tw')} hint="Rongga berisi udara (massa diabaikan)" />}
        <Slider label="Beban tambahan di atas" symbol="P" unit="kN/m" value={p.P} {...RANGES.P} onChange={set('P')} />
      </div>
      <div className="card">
        <h3>Fluida & gerak</h3>
        <FluidSelect value={p.rho} onChange={set('rho')} />
        <Slider label="Rapat massa fluida" symbol="ρ" unit="kg/m³" value={p.rho} {...RANGES.rho} onChange={set('rho')} />
        <Slider label="Gravitasi" symbol="g" unit="m/s²" value={p.g} {...RANGES.g} onChange={set('g')} hint="Bumi 9,81 · Bulan 1,62 — sarat tidak berubah" />
        <div style={{ marginBottom: 10 }}>
          <Check label="Lepaskan (benda bergerak mencari kesetimbangan)" checked={p.free === 1} onChange={(v) => setMany({ free: v ? 1 : 0 })} />
        </div>
        <div className="btn-row" style={{ marginTop: 0 }}>
          <button className="btn ghost sm" onClick={onSettle}>
            Ke kesetimbangan
          </button>
          <button className="btn ghost sm" onClick={onSink}>
            Tekan ke dasar
          </button>
          <button className="btn ghost sm" onClick={onLift}>
            Angkat ke udara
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
        <h3>Penampang</h3>
        <div style={{ marginBottom: 12 }}>
          <Segmented value={p.ss} options={STAB_SHAPES} onChange={onShape} />
        </div>
        <Slider label={p.ss === 'lingkaran' ? 'Diameter' : 'Lebar'} symbol="B" unit="m" value={p.Bs} {...RANGES.Bs} onChange={set('Bs')} />
        {p.ss !== 'lingkaran' && <Slider label="Tinggi" symbol="H" unit="m" value={p.Hs} {...RANGES.Hs} onChange={set('Hs')} />}
        {p.ss === 'trapesium' && <Slider label="Lebar dasar / lebar atas" symbol="bb/B" unit="" value={p.tp} {...RANGES.tp} onChange={set('tp')} />}
        <Slider label="Rapat massa relatif lambung (luas terendam)" symbol="s" unit="" value={p.s} {...RANGES.s} onChange={set('s')} hint="s = berat lambung ÷ berat air yang dipindahkan bila penuh" />
        <Slider label="Pusat berat dari lunas" symbol="KG" unit="m" value={p.kg} {...RANGES.kg} onChange={set('kg')} />
        <div className="btn-row" style={{ marginTop: 0, marginBottom: 12 }}>
          <button className="btn ghost sm" onClick={onG}>
            G di titik berat penampang
          </button>
        </div>
        <FluidSelect value={p.rho} onChange={set('rho')} />
      </div>
      <div className="card">
        <h3>Beban samping (uji miring)</h3>
        <Slider label="Berat beban ÷ berat lambung" symbol="P/W" unit="" value={p.lp} {...RANGES.lp} onChange={set('lp')} />
        <Slider label="Posisi mendatar (× B/2)" symbol="x" unit="" value={p.lx} {...RANGES.lx} onChange={set('lx')} />
        <Slider label="Tinggi dari lunas (× H)" symbol="z" unit="" value={p.lz} {...RANGES.lz} onChange={set('lz')} />
      </div>
      <div className="card">
        <h3>Sudut miring</h3>
        <Slider label="Sudut miring (+ = ke kanan)" symbol="φ" unit="°" value={p.ph} {...RANGES.ph} onChange={setPhi} />
        <div style={{ marginBottom: 10 }}>
          <Check label="Lepaskan (goyang menuju kesetimbangan)" checked={p.free === 1} onChange={(v) => setMany({ free: v ? 1 : 0 })} />
        </div>
        <div className="btn-row" style={{ marginTop: 0 }}>
          <button className="btn ghost sm" onClick={() => setPhi(0)}>
            Tegak
          </button>
          <button className="btn ghost sm" onClick={() => setPhi(15)}>
            Miring 15°
          </button>
          <button className="btn ghost sm" onClick={() => setPhi(60)}>
            Miring 60°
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
            ['Berat total W', m.W / kN, null, 'kN/m'],
            ['Gaya apung maks (terbenam penuh)', m.Fmax / kN, FmaxMeas / kN, 'kN/m'],
            ['Rapat massa rata-rata ρ̄/ρ', sRel, null, '', 3],
            ['Reaksi dasar N = W − Fb', (m.W - m.Fmax) / kN, (m.W - FmaxMeas) / kN, 'kN/m'],
          ]}
          first="Rumus"
          second="Integrasi"
        />
        <p style={{ fontSize: 13, margin: '8px 0 0' }}>
          <b style={{ color: 'var(--red, #b5452f)' }}>Tenggelam:</b> berat melebihi gaya apung maksimum ρ·g·A — benda diam di dasar bak. Kurangi beban atau
          pakai rongga (kotak berongga) agar ρ̄ &lt; ρ.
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
    ['Berat total W (benda + beban)', m.W / kN, null, 'kN/m'],
    ['Rapat massa rata-rata ρ̄/ρ', sRel, null, '', 3],
    ['Sarat d* (Fb = W)', dEq, dMeas, 'm', 3],
    ['Gaya apung Fb pada d*', (p.rho * p.g * sec.A) / kN, pl.Fy / kN, 'kN/m'],
    ['Muncul di atas air f = H − d*', H - dEq, H - dMeas, 'm', 3],
    ['Fraksi terendam A/Apenuh', sec.A / m.Afull, null, '', 3],
    ['Pusat apung KB (dari dasar)', sec.yB, null, 'm', 3],
    ['Garis kerja Fb (x dari sumbu)', 0, pl.Fy > 0 ? pl.M / pl.Fy : null, 'm', 4],
    ['Beban tambahan maks. sebelum tenggelam', Pmax, (FmaxMeas - m.Wb) / kN, 'kN/m'],
    ['Periode angguk T (massa tambah ½ρB²)', Tn, null, 's', 2],
  ]
  return (
    <>
      <Readout rows={rows} first="Rumus" second="Integrasi" />
      <p style={{ fontSize: 13, margin: '8px 0 0' }}>
        {Math.abs(m.W - m.Fmax) / m.Fmax < 0.003 ? (
          <>
            <b style={{ color: 'var(--orange)' }}>Melayang:</b> ρ̄ ≈ ρ — benda hampir netral, sedikit saja berubah ia naik atau turun.
          </>
        ) : (
          <>
            Mengapung: <code>Fb = W</code> pada sarat <code>d*</code>; selisih beban sampai tenggelam {fmt(Pmax - p.P, 2)} kN/m lagi.
          </>
        )}
      </p>
      <small className="slider-hint" style={{ marginTop: 6 }}>
        Kolom kanan: tekanan ρ·g·(muka air − y) dijumlahkan pada sisi penampang yang basah, Σ p·n·ds (bukan dari rumus volume); sarat dicari
        sampai gaya tegaknya = W. Per 1 m panjang tegak lurus gambar.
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
    ['Sarat d', th.d, dMeas, 'm', 3],
    ['KB (pusat apung dari lunas)', th.KB, KBm, 'm', 3],
    ['BM = I/V', th.BM, gmMeas + KG - KBm, 'm', 3],
    ['KM = KB + BM', th.KM, gmMeas + KG, 'm', 3],
    ['KG (gabungan dengan beban)', KG, null, 'm', 3],
    ['GM = KM − KG', th.GM, gmMeas, 'm', 3],
    ['Periode goyang Tφ = 2π·k/√(g·GM)', Troll, null, 's', 2],
  ]
  if (p.lp > 0) rows.push(['Sudut miring setimbang φ', listTh, s.roots.length ? s.phiS : null, '°', 2])
  rows.push([`GZ pada φ = ${fmt(p.ph, 0)}° (${wallOK ? 'sisi tegak' : 'linear'})`, gzTh, hs.GZ, 'm', 3])
  rows.push([`Momen penegak W·GZ pada φ = ${fmt(p.ph, 0)}°`, (Wt * gzTh) / 1e3, (Wt * hs.GZ) / 1e3, 'kN·m/m', 1])
  rows.push(['GZ maksimum', null, s.roots.length ? s.gmax.gz : null, 'm', 3])
  rows.push(['  pada sudut', null, s.roots.length ? s.gmax.deg : null, '°', 1])
  rows.push(['Sudut hilang stabilitas φv (+)', null, s.vPlus, '°', 1])
  if (s.vMinus !== null && Math.abs(s.vMinus + (s.vPlus ?? 0)) > 0.5) rows.push(['Sudut hilang stabilitas φv (−)', null, s.vMinus, '°', 1])
  return (
    <>
      <Readout rows={rows} first="Rumus" second="Integrasi" />
      <p style={{ fontSize: 13, margin: '8px 0 0' }}>
        {th.GM > 0 ? (
          <>
            <b style={{ color: 'var(--green)' }}>Stabil di posisi tegak:</b> M di atas G sejauh GM = {fmt(th.GM, 3)} m.
          </>
        ) : (
          <>
            <b style={{ color: 'var(--orange)' }}>GM &lt; 0:</b> tegak tidak stabil —{' '}
            {s.roots.length && Math.abs(s.phiS) < 90 ? <>benda miring ke sudut loll ≈ {fmt(Math.abs(s.phiS), 1)}°.</> : <>benda terguling.</>}
          </>
        )}
      </p>
      <small className="slider-hint" style={{ marginTop: 6 }}>
        Kolom kanan: pada tiap sudut, muka air dicari sampai luas terendam = berat ÷ ρg, lalu gaya &amp; momen tekanan dijumlahkan pada sisi
        yang basah; lengan GZ = momen terhadap G ÷ gaya apung. GM terukur = kemiringan GZ di φ = 0. Rumus sisi tegak berlaku bila dek tidak
        tenggelam dan lunas tidak muncul (persegi).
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
        <b>Prinsip Archimedes:</b> gaya apung = berat fluida yang dipindahkan, <code>Fb = ρ·g·V terendam</code>, bekerja ke atas melalui pusat
        berat volume terendam (pusat apung B).
      </>,
      <>
        <b>Kesetimbangan:</b> benda mengapung pada sarat d* tempat Fb(d*) = W. Untuk balok persegi <code>d*/H = ρ̄/ρ</code> (rapat massa relatif).
      </>,
      <>
        <b>Mengapung, melayang, tenggelam:</b> ρ̄ &lt; ρ mengapung, ρ̄ ≈ ρ melayang, ρ̄ &gt; ρ tenggelam. ρ̄ dihitung dari berat total (termasuk
        beban dan rongga) dibagi volume penuh benda.
      </>,
      <>
        <b>Mengapa baja bisa mengapung:</b> yang dihitung adalah volume terendam keseluruhan lambung, bukan volume bahannya. Kotak berongga tipis
        punya ρ̄ jauh di bawah ρ air.
      </>,
    )
    tryThis.push('Pilih Balok + Kayu jati: d*/H = 0,65. Naikkan beban P sedikit demi sedikit — lihat sarat naik, lalu "Beban maks." di tabel.')
    tryThis.push('Pilih Air laut atau Raksa: sarat berkurang menurut ρ̄/ρ; benda baja pun mengapung di raksa.')
    tryThis.push('Kotak berongga baja: tebalkan dinding t sampai ρ̄ melewati ρ — benda tiba-tiba tenggelam.')
    tryThis.push('Tarik benda ke bawah (matikan "Lepaskan" untuk menahan): gaya tangan = Fb − W, naik sampai benda terbenam penuh lalu konstan.')
    tryThis.push('Ubah gravitasi: W dan Fb sama-sama ∝ g, sarat tetap — hanya periode angguk yang berubah.')
  } else {
    concept.push(
      <>
        <b>Metasentrum:</b> untuk sudut miring kecil garis kerja gaya apung memotong sumbu simetri di M. Jarak <code>BM = I/V</code>
        (inersia garis air ÷ volume terendam). Stabil bila M di atas G: <code>GM = KB + BM − KG &gt; 0</code>.
      </>,
      <>
        <b>Lengan penegak:</b> bila miring φ, momen penegak = <code>W·GZ</code>, dengan GZ = jarak mendatar antara garis kerja berat (lewat G) dan
        gaya apung (lewat B). Kurva GZ(φ) menentukan stabilitas besar: GZ maks., sudut hilang stabilitas, dan energi (luas di bawah kurva).
      </>,
      <>
        <b>Rumus sisi tegak</b> (ponton): <code>GZ = sinφ·(GM + ½·BM·tan²φ)</code>, berlaku sampai dek menyentuh air atau lunas muncul. Silinder
        berpusat G: <code>GZ = (R − KG)·sinφ</code> — lurus, tanpa batas.
      </>,
      <>
        <b>Beban samping</b> menggeser G ke samping dan menaikkannya: kapal miring ke sudut <code>tanφ ≈ xg/GM</code> (prinsip uji miring/inclining
        test yang dipakai untuk mencari KG kapal).
      </>,
    )
    tryThis.push('Ponton bawaan: naikkan KG sampai GM &lt; 0 (≈ 3,1 m untuk lambung B = 6 m) lalu lepaskan dari 0 — benda menggoyang ke sudut loll.')
    tryThis.push('Beri beban samping P/W = 0,1 di x = 0,8: bandingkan sudut miring setimbang rumus xg/GM dengan integral di tabel.')
    tryThis.push('Pilih Katamaran: BM sangat besar (dua lambung berjauhan) tetapi GZ lenyap cepat begitu dek menyentuh air.')
    tryThis.push('Silinder: GM = R − KG di semua sarat. Geser KG di atas R — silinder tak punya posisi tegak stabil.')
    tryThis.push('Lambung V penuh dengan G di titik berat penampang: bandingkan GM dengan ponton setinggi sama.')
    if (p.lp > 0) tryThis.push('Matikan "Lepaskan" lalu geser sudut φ: baca GZ & momen penegak di tabel pada sudut itu.')
  }
  return (
    <div className="notes">
      <div className="card">
        <h3>Catatan konsep</h3>
        <ul>
          {concept.map((c, i) => (
            <li key={i}>{c}</li>
          ))}
        </ul>
      </div>
      <div className="card">
        <h3>Coba ini</h3>
        <ol>
          {tryThis.map((c, i) => (
            <li key={i}>{c}</li>
          ))}
        </ol>
      </div>
    </div>
  )
}
