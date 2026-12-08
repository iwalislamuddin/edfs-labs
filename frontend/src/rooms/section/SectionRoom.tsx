import { useEffect, useMemo, useRef, useState } from 'react'
import { t } from '../../i18n'
import { fitCanvas } from '../../lab/draw'
import { Check, Segmented, Slider } from '../../ui/controls'
import { drawChart } from './charts'
import { buildParts, clampParams, defaults, DIM_LABEL, loadScale, parseQuery, RANGES, SETUPS, SHAPES, toQuery, withLoads, type Params, type Setup, type Shape } from './model'
import {
  extremes,
  gridScan,
  hull,
  inside,
  kern,
  partProps,
  plastic,
  props,
  Q,
  resultantPoint,
  rotated,
  sigma,
  stressPlane,
  tauAt,
  width,
  type Part,
  type Props,
} from './section'
import { drawStage, fmt, toWorld, type Layout } from './stage'

const wrap90 = (d: number) => {
  let x = ((((d + 90) % 180) + 180) % 180) - 90
  if (x <= -90) x += 180
  return x
}

export default function SectionRoom({ query, onQuery }: { query: string; onQuery: (q: string) => void }) {
  const init = useMemo(() => parseQuery(query), []) // eslint-disable-line react-hooks/exhaustive-deps
  const [setup, setSetup] = useState<Setup>(init.setup)
  const [shape, setShape] = useState<Shape>(init.shape)
  const [p, setP] = useState<Params>(init.params)
  const [grabbing, setGrabbing] = useState(false)

  useEffect(() => onQuery(toQuery(setup, shape, p)), [setup, shape, p]) // eslint-disable-line react-hooks/exhaustive-deps

  const dimKey = SHAPES.find((s) => s.id === shape)!.dims.map((k) => p[k]).join(',')
  const parts = useMemo(() => buildParts(shape, p), [shape, dimKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const pr = useMemo(() => props(parts), [parts])
  const pl = useMemo(() => plastic(parts), [parts])

  const live = useRef({ setup, p, parts, pr, yp: pl.yp })
  live.current = { setup, p, parts, pr, yp: pl.yp }
  const stageRef = useRef<HTMLCanvasElement>(null)
  const plotRef = useRef<HTMLCanvasElement>(null)
  const layout = useRef<Layout | null>(null)
  const dragging = useRef(false)

  useEffect(() => {
    let raf = 0
    const frame = () => {
      const L = live.current
      const c = stageRef.current
      if (c) {
        const { w, h, ctx } = fitCanvas(c)
        layout.current = drawStage(ctx, w, h, L)
      }
      const pc = plotRef.current
      if (pc) {
        const { w, h, ctx } = fitCanvas(pc)
        drawChart(ctx, w, h, L.setup, L.p, L.parts, L.pr)
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [])

  const changeSetup = (s: Setup) => {
    setSetup(s)
    setP((old) => {
      const d = defaults(s, shape)
      for (const k of SHAPES.find((x) => x.id === shape)!.dims) d[k] = old[k]
      d.fy = old.fy
      return clampParams(shape, withLoads(s, shape, d))
    })
  }
  const changeShape = (s: Shape) => {
    setShape(s)
    setP((old) => clampParams(s, withLoads(setup, s, { ...defaults(setup, s), th: old.th, fy: old.fy, cut: old.cut, kern: old.kern })))
  }
  const set = (key: keyof Params) => (val: number) => setP((old) => clampParams(shape, { ...old, [key]: val }))
  const setMany = (o: Partial<Params>) => setP((old) => clampParams(shape, { ...old, ...o }))

  // ---- pointer ----
  const local = (e: React.PointerEvent) => {
    const r = (e.target as HTMLCanvasElement).getBoundingClientRect()
    return [e.clientX - r.left, e.clientY - r.top] as const
  }
  const canDrag = () => live.current.setup !== 'lentur' || Math.abs(live.current.p.N) > 1e-9
  const apply = (x: number, y: number) => {
    const l = layout.current
    if (!l) return
    const L = live.current
    if (L.setup === 'properti') {
      const a = Math.atan2(-(y - l.centroid[1]), x - l.centroid[0])
      const th = wrap90(Math.round(((a * 180) / Math.PI) * 2) / 2)
      setP((old) => (old.th === th ? old : { ...old, th }))
    } else if (L.setup === 'lentur') {
      const [wx, wy] = toWorld(l, x, y)
      const N = L.p.N
      // titik tangkap N di (wx, wy): Mx = −N·ey, My = −N·ex (kN·m)
      const r = (v: number) => Math.round(v * 2) / 2
      setMany({ Mx: r((-N * (wy - L.pr.yc)) / 1e3), My: r((-N * (wx - L.pr.xc)) / 1e3) })
    } else {
      const [, wy] = toWorld(l, x, y)
      const c = Math.min(1, Math.max(0, (wy - L.pr.ymin) / (L.pr.ymax - L.pr.ymin)))
      setP((old) => ({ ...old, cut: Math.round(c * 400) / 400 }))
    }
  }
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!layout.current || !canDrag()) return
    e.currentTarget.setPointerCapture(e.pointerId)
    dragging.current = true
    setGrabbing(true)
    const [x, y] = local(e)
    apply(x, y)
  }
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const [x, y] = local(e)
    if (!dragging.current) {
      e.currentTarget.style.cursor = canDrag() ? (live.current.setup === 'geser' ? 'ns-resize' : 'grab') : 'default'
      return
    }
    apply(x, y)
  }
  const onUp = () => {
    dragging.current = false
    setGrabbing(false)
  }

  const dims = SHAPES.find((s) => s.id === shape)!.dims
  const ls = loadScale(shape, p)
  const H = pr.ymax - pr.ymin
  const hasFlange = shape === 'wf' || shape === 'tee' || shape === 'kanal' || shape === 'zee'
  const tip =
    setup === 'properti'
      ? t('Tarik di mana saja untuk memutar sumbu u. Oranye = sumbu utama, putus-putus hijau = elips inersia.', 'Drag anywhere to rotate the u-axis. Orange = principal axes, dashed green = inertia ellipse.')
      : setup === 'lentur'
        ? Math.abs(p.N) > 1e-9
          ? t('Tarik titik tangkap N: momen Mx = −N·ey, My = −N·ex. Oranye = inti penampang (kern).', 'Drag the point of application of N: moments Mx = −N·ey, My = −N·ex. Orange = section kern.')
          : t('N = 0: lentur murni, garis netral melewati titik berat. Beri N untuk menggeser titik tangkap.', 'N = 0: pure bending, the neutral axis passes through the centroid. Apply N to shift the point of application.')
        : t('Tarik naik-turun untuk memindah potongan. Arsir oranye = luas di atas potongan (untuk Q).', 'Drag up/down to move the cut. Orange hatching = area above the cut (for Q).')

  return (
    <div className="room">
      <div className="room-bar">
        <a href="#/" className="crumb">
          ← Lobby
        </a>
        <span className="crumb-path">
          Zone {t('Material & Elemen', 'Materials & Elements')} › <b>Room Section</b>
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
              <b>
                {setup === 'properti'
                  ? t('Momen inersia terhadap sumbu yang diputar (lingkaran Mohr inersia)', 'Moment of inertia about the rotated axis (Mohr’s circle of inertia)')
                  : setup === 'lentur'
                    ? t('Distribusi tegangan normal tegak lurus garis netral', 'Normal stress distribution perpendicular to the neutral axis')
                    : t('Lebar b, momen pertama Q, dan tegangan geser τ sepanjang tinggi', 'Width b, first moment Q, and shear stress τ over the height')}
              </b>
              <span style={{ color: 'var(--mute)', fontSize: 13 }}>
                {setup === 'properti'
                  ? t('Iu + Iv selalu konstan; Iuv = 0 di sumbu utama', 'Iu + Iv is always constant; Iuv = 0 on the principal axes')
                  : setup === 'lentur'
                    ? t('σ linear: bidang tegangan', 'linear σ: stress plane')
                    : 'τ = V·Q / (I·b)'}
              </span>
            </div>
            <canvas ref={plotRef} className="plot" />
          </div>
          {setup === 'properti' && (
            <div className="card">
              <h3>{t('Tabel Steiner (sumbu sejajar) terhadap sumbu berat', 'Parallel-axis (Steiner) table about the centroidal axis')}</h3>
              <SteinerTable parts={parts} pr={pr} />
            </div>
          )}
        </section>

        <aside className="side-col">
          <div className="card">
            <h3>{t('Penampang', 'Section')}</h3>
            <div style={{ marginBottom: 12 }}>
              <Segmented value={shape} options={SHAPES.map((x) => ({ id: x.id, label: x.label }))} onChange={changeShape} />
            </div>
            {dims.map((k) => {
              const [lab, sym] = DIM_LABEL[k]!
              return <Slider key={k} label={lab} symbol={sym} unit="mm" value={p[k]} {...RANGES[k]} onChange={set(k)} />
            })}
            <div className="btn-row" style={{ marginTop: 0 }}>
              <button className="btn ghost sm" onClick={() => changeShape(shape)}>
                {t('Ukuran bawaan', 'Default size')}
              </button>
            </div>
          </div>

          {setup === 'properti' && (
            <div className="card">
              <h3>{t('Sumbu putar & material', 'Rotated axis & material')}</h3>
              <Slider label={t('Sudut sumbu u (berlawanan jarum jam)', 'Angle of u-axis (counter-clockwise)')} symbol="θ" unit="°" value={p.th} {...RANGES.th} onChange={set('th')} />
              <div className="btn-row" style={{ marginTop: 0, marginBottom: 12 }}>
                <button className="btn ghost sm" onClick={() => set('th')(Math.round(pr.thP * 2) / 2)}>
                  {t('Ke sumbu utama', 'To principal axis')}
                </button>
                <button className="btn ghost sm" onClick={() => set('th')(0)}>
                  θ = 0
                </button>
              </div>
              <Slider label={t('Tegangan leleh', 'Yield stress')} symbol="fy" unit="MPa" value={p.fy} {...RANGES.fy} onChange={set('fy')} hint={t('BJ 37: 240 · BJ 41: 250 · BJ 50: 290 · BJ 55: 410', 'BJ 37: 240 · BJ 41: 250 · BJ 50: 290 · BJ 55: 410 (Indonesian steel grades)')} />
            </div>
          )}

          {setup === 'lentur' && (
            <div className="card">
              <h3>{t('Beban pada penampang', 'Loads on the section')}</h3>
              <div className="btn-row" style={{ marginTop: 0, marginBottom: 12 }}>
                <button className="btn ghost sm" onClick={() => setMany({ N: 0, Mx: ls.M, My: 0 })} title={t('Mx saja', 'Mx only')}>
                  {t('Lentur murni', 'Pure bending')}
                </button>
                <button className="btn ghost sm" onClick={() => setMany({ N: -ls.N, Mx: 0, My: 0 })}>
                  {t('Tekan sentris', 'Concentric compression')}
                </button>
                <button
                  className="btn ghost sm"
                  title={t('N tekan tepat di sudut atas inti: serat bawah σ = 0', 'Compressive N exactly at the top corner of the kern: bottom fibre σ = 0')}
                  onClick={() => {
                    const k = kern(pr, hull(parts))
                    const top = k.reduce((a, b) => (b[1] > a[1] ? b : a), k[0])
                    const N = -ls.N
                    setMany({ N, Mx: (-N * (top[1] - pr.yc)) / 1e3, My: (-N * (top[0] - pr.xc)) / 1e3 })
                  }}
                >
                  {t('N di tepi inti', 'N at kern edge')}
                </button>
                <button className="btn ghost sm" onClick={() => setMany({ N: -ls.N / 2, Mx: ls.M / 2, My: Math.round(ls.M * 2) / 10 })}>
                  {t('Dua arah', 'Biaxial')}
                </button>
              </div>
              <Slider label={t('Gaya aksial (tarik +)', 'Axial force (tension +)')} symbol="N" unit="kN" value={p.N} {...RANGES.N} onChange={set('N')} />
              <Slider label={t('Momen terhadap x (atas tertekan +)', 'Moment about x (top in compression +)')} symbol="Mx" unit="kN·m" value={p.Mx} {...RANGES.Mx} onChange={set('Mx')} />
              <Slider label={t('Momen terhadap y (kanan tertekan +)', 'Moment about y (right in compression +)')} symbol="My" unit="kN·m" value={p.My} {...RANGES.My} onChange={set('My')} />
              <div style={{ marginBottom: 10 }}>
                <Check label={t('Tampilkan inti penampang (kern)', 'Show section kern')} checked={!!p.kern} onChange={(v) => set('kern')(v ? 1 : 0)} />
              </div>
              <Slider label={t('Tegangan leleh (pembanding)', 'Yield stress (reference)')} symbol="fy" unit="MPa" value={p.fy} {...RANGES.fy} onChange={set('fy')} />
            </div>
          )}

          {setup === 'geser' && (
            <div className="card">
              <h3>{t('Gaya lintang & potongan', 'Shear force & cut')}</h3>
              <Slider label={t('Gaya lintang vertikal', 'Vertical shear force')} symbol="V" unit="kN" value={p.V} {...RANGES.V} onChange={set('V')} />
              <Slider
                label={t('Posisi potongan dari serat bawah', 'Cut position from bottom fibre')}
                symbol="y"
                unit="mm"
                value={p.cut * H}
                min={0}
                max={Math.round(H * 10) / 10}
                step={Math.max(0.1, Math.round(H / 4) / 100)}
                onChange={(v) => set('cut')(v / H)}
              />
              <div className="btn-row" style={{ marginTop: 0 }}>
                <button className="btn ghost sm" onClick={() => set('cut')((pr.yc - pr.ymin) / H)}>
                  {t('Di garis netral', 'At neutral axis')}
                </button>
                {hasFlange && (
                  <button className="btn ghost sm" onClick={() => set('cut')((H - p.tf - 1e-3) / H)} title={t('tepat di bawah sayap atas (di badan)', 'just below the top flange (in the web)')}>
                    {t('Badan di bawah sayap', 'Web below flange')}
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="card">
            <h3>{setup === 'properti' ? t('Rumus vs grid', 'Formula vs grid') : setup === 'lentur' ? t('Tegangan & keseimbangan', 'Stress & equilibrium') : t('Tegangan geser', 'Shear stress')}</h3>
            {setup === 'properti' && <PropsTable parts={parts} pr={pr} p={p} />}
            {setup === 'lentur' && <NormalTable parts={parts} pr={pr} p={p} />}
            {setup === 'geser' && <ShearTable parts={parts} pr={pr} p={p} shape={shape} />}
          </div>
        </aside>
      </div>

      <Notes setup={setup} shape={shape} pr={pr} parts={parts} />
    </div>
  )
}

// ---------- tabel ----------

const E3 = 1e3
const E6 = 1e6
type Row = [string, number | null, number | null, string, number?]

function Readout({ rows, second, first = t('Rumus', 'Formula') }: { rows: Row[]; second: string; first?: string }) {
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
        {rows.map(([lab, a, b, u, d = 1]) => (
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

function SteinerTable({ parts, pr }: { parts: Part[]; pr: Props }) {
  let sA = 0
  let sAy = 0
  let sI0 = 0
  let sAd = 0
  const rows = parts.map((q, k) => {
    const pp = partProps(q)
    const d = pp.cy - pr.yc
    sA += pp.A
    sAy += pp.A * (pp.cy - pr.ymin)
    sI0 += pp.Ix0
    sAd += pp.A * d * d
    return (
      <tr key={k}>
        <th>
          {k + 1}. {q.name} {q.sign < 0 && <small>{t('(lubang)', '(void)')}</small>}
        </th>
        <td>{fmt(pp.A, 0)}</td>
        <td>{fmt(pp.cy - pr.ymin)}</td>
        <td>{fmt((pp.A * (pp.cy - pr.ymin)) / E3, 1)}</td>
        <td>{fmt(pp.Ix0 / E6, 3)}</td>
        <td>{fmt(d)}</td>
        <td>{fmt((pp.A * d * d) / E6, 3)}</td>
      </tr>
    )
  })
  return (
    <div style={{ overflowX: 'auto' }}>
      <table className="readout">
        <thead>
          <tr>
            <th>{t('Bagian', 'Part')}</th>
            <th>
              Aᵢ <small>mm²</small>
            </th>
            <th>
              yᵢ <small>mm</small>
            </th>
            <th>
              Aᵢyᵢ <small>10³mm³</small>
            </th>
            <th>
              I₀ᵢ <small>10⁶mm⁴</small>
            </th>
            <th>
              dᵢ = yᵢ − ȳ <small>mm</small>
            </th>
            <th>
              Aᵢdᵢ² <small>10⁶mm⁴</small>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows}
          <tr>
            <th>
              <b>Σ</b>
            </th>
            <td>{fmt(sA, 0)}</td>
            <td>—</td>
            <td>{fmt(sAy / E3, 1)}</td>
            <td>{fmt(sI0 / E6, 3)}</td>
            <td>—</td>
            <td>{fmt(sAd / E6, 3)}</td>
          </tr>
        </tbody>
      </table>
      <small className="slider-hint" style={{ marginTop: 6 }}>
        ȳ = ΣAᵢyᵢ / ΣAᵢ = {fmt(sAy / E3, 1)}·10³ / {fmt(sA, 0)} = <b>{fmt(sAy / sA)} mm</b> {t('dari serat bawah', 'from the bottom fibre')} · Ix = ΣI₀ᵢ + ΣAᵢdᵢ² ={' '}
        {fmt(sI0 / E6, 3)} + {fmt(sAd / E6, 3)} = <b>{fmt(pr.Ix / E6, 3)}·10⁶ mm⁴</b>
      </small>
    </div>
  )
}

function PropsTable({ parts, pr, p }: { parts: Part[]; pr: Props; p: Params }) {
  const g = useMemo(() => gridScan(parts, 600), [parts])
  const pl = plastic(parts)
  const r = rotated(pr, p.th)
  const gr = { Iu: 0, Iuv: 0 }
  {
    const t = (2 * p.th * Math.PI) / 180
    const avg = (g.Ix + g.Iy) / 2
    const d = (g.Ix - g.Iy) / 2
    gr.Iu = avg + d * Math.cos(t) - g.Ixy * Math.sin(t)
    gr.Iuv = d * Math.sin(t) + g.Ixy * Math.cos(t)
  }
  const Smin = Math.min(pr.Sxt, pr.Sxb)
  const rows: Row[] = [
    [t('Luas A', 'Area A'), pr.A, g.A, 'mm²', 0],
    [t('x̄ dari kiri', 'x̄ from left'), pr.xc - pr.xmin, g.xc - pr.xmin, 'mm'],
    [t('ȳ dari bawah', 'ȳ from bottom'), pr.yc - pr.ymin, g.yc - pr.ymin, 'mm'],
    ['Ix', pr.Ix / E6, g.Ix / E6, '10⁶mm⁴', 3],
    ['Iy', pr.Iy / E6, g.Iy / E6, '10⁶mm⁴', 3],
    ['Ixy', pr.Ixy / E6, g.Ixy / E6, '10⁶mm⁴', 3],
    [`Iu (θ = ${fmt(p.th)}°)`, r.Iu / E6, gr.Iu / E6, '10⁶mm⁴', 3],
    ['Iuv', r.Iuv / E6, gr.Iuv / E6, '10⁶mm⁴', 3],
    [t('I1 (maks)', 'I1 (max)'), pr.I1 / E6, null, '10⁶mm⁴', 3],
    ['I2 (min)', pr.I2 / E6, null, '10⁶mm⁴', 3],
    [t('θp sumbu 1', 'θp axis 1'), pr.thP, null, '°'],
    [t('Sx atas = Ix/c atas', 'Sx top = Ix/c top'), pr.Sxt / E3, null, '10³mm³'],
    [t('Sx bawah', 'Sx bottom'), pr.Sxb / E3, null, '10³mm³'],
    ['Sy (min)', Math.min(pr.Syl, pr.Syr) / E3, null, '10³mm³'],
    ['rx = √(Ix/A)', pr.rx, null, 'mm'],
    ['ry = √(Iy/A)', pr.ry, null, 'mm'],
    [t('Zx plastis', 'Zx plastic'), pl.Zx / E3, null, '10³mm³'],
    [t('Zy plastis', 'Zy plastic'), pl.Zy / E3, null, '10³mm³'],
    [t('Faktor bentuk Zx/Sx', 'Shape factor Zx/Sx'), pl.Zx / Smin, null, '', 3],
    [t('Momen leleh fy·Sx', 'Yield moment fy·Sx'), (p.fy * Smin) / E6, null, 'kN·m'],
    [t('Momen plastis fy·Zx', 'Plastic moment fy·Zx'), (p.fy * pl.Zx) / E6, null, 'kN·m'],
  ]
  return (
    <>
      <Readout rows={rows} second={t('Grid 600²', 'Grid 600²')} />
      <small className="slider-hint" style={{ marginTop: 6 }}>
        {t(
          'Kolom kanan: penampang dipotong menjadi 600 × 600 kotak kecil dan dijumlahkan seperti di kertas milimeter. Selisih kecil muncul di pelat tipis yang hanya terisi sebagian kotak. Lentur tak simetris (Ixy ≠ 0) memakai Ix, Iy, Ixy terhadap sumbu berat.',
          'Right column: the section is cut into 600 × 600 small cells and summed like on graph paper. Small differences appear in thin plates that only partly fill a cell. Unsymmetric bending (Ixy ≠ 0) uses Ix, Iy, Ixy about the centroidal axes.',
        )}
      </small>
    </>
  )
}

function NormalTable({ parts, pr, p }: { parts: Part[]; pr: Props; p: Params }) {
  const pl = stressPlane(pr, p.N, p.Mx, p.My)
  const hl = hull(parts)
  const ex = extremes(pl, pr, hl)
  // resultan ∫σ dA, momennya, dengan grid (pengukuran)
  const res = useMemo(() => {
    const n = 300
    const hx = (pr.xmax - pr.xmin) / n
    const hy = (pr.ymax - pr.ymin) / n
    let N = 0
    let Sy = 0
    let Sx = 0
    let At = 0
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const x = pr.xmin + (i + 0.5) * hx
        const y = pr.ymin + (j + 0.5) * hy
        if (inside(parts, x, y) <= 0) continue
        const s = sigma(pl, pr, x, y) * hx * hy
        N += s
        Sy += s * (y - pr.yc)
        Sx += s * (x - pr.xc)
        if (s > 0) At += hx * hy
      }
    return { N: N / 1e3, Mx: -Sy / 1e6, My: -Sx / 1e6, At }
  }, [parts, pr, pl.s0, pl.a, pl.b]) // eslint-disable-line react-hooks/exhaustive-deps
  const rp = resultantPoint(pr, p.N, p.Mx, p.My)
  const k = kern(pr, hl)
  let inKern: boolean | null = null
  if (rp && k.length > 2) {
    inKern = true
    for (let i = 0; i < k.length; i++) {
      const [x1, y1] = k[i]
      const [x2, y2] = k[(i + 1) % k.length]
      if ((x2 - x1) * (rp.y - y1) - (y2 - y1) * (rp.x - x1) < -1e-9) inKern = false
    }
  }
  const rows: Row[] = [
    ['N', p.N, res.N, 'kN'],
    ['Mx', p.Mx, res.Mx, 'kN·m', 2],
    ['My', p.My, res.My, 'kN·m', 2],
    ['N/A', pl.s0, null, 'MPa', 2],
    [t('Mx/Sx (serat atas)', 'Mx/Sx (top fibre)'), (-p.Mx * E6) / pr.Sxt, null, 'MPa', 2],
    [t('σ maks (tarik +)', 'σ max (tension +)'), ex.max.s, null, 'MPa', 2],
    [t('σ min (tekan −)', 'σ min (compression −)'), ex.min.s, null, 'MPa', 2],
    [t('|σ| maks / fy', '|σ| max / fy'), Math.max(Math.abs(ex.max.s), Math.abs(ex.min.s)) / p.fy, null, '', 3],
    [t('Luas tertarik', 'Tension area'), res.At, null, 'mm²', 0],
  ]
  if (rp) {
    rows.push([t('ex (titik tangkap N)', 'ex (point of application of N)'), rp.x - pr.xc, null, 'mm'])
    rows.push(['ey', rp.y - pr.yc, null, 'mm'])
  }
  return (
    <>
      <Readout rows={rows} first={t('Beban / rumus', 'Load / formula')} second="∫σ dA" />
      {inKern !== null && (
        <p style={{ fontSize: 13, margin: '8px 0 0' }}>
          {t('Titik tangkap N', 'Point of application of N')} <b>{inKern ? t('di dalam', 'inside') : t('di luar', 'outside')}</b>{' '}
          {t('inti penampang', 'the section kern')} →{' '}
          {inKern
            ? t(`seluruh penampang ${p.N < 0 ? 'tertekan' : 'tertarik'}.`, `the whole section is in ${p.N < 0 ? 'compression' : 'tension'}.`)
            : t('sebagian penampang berganti tanda (garis netral memotong penampang).', 'part of the section changes sign (the neutral axis cuts the section).')}
        </p>
      )}
      <small className="slider-hint" style={{ marginTop: 6 }}>
        {t('Kolom kanan: tegangan dijumlahkan di 300 × 300 kotak — resultannya harus kembali ke beban (keseimbangan). Rumus umum:', 'Right column: stress summed over 300 × 300 cells — the resultants must return the applied loads (equilibrium). General formula:')}{' '}
        σ = N/A + a·x + b·y {t('dengan', 'with')} [Iy Ixy; Ixy Ix]·[a; b] = −[My; Mx].
      </small>
    </>
  )
}

function ShearTable({ parts, pr, p, shape }: { parts: Part[]; pr: Props; p: Params; shape: Shape }) {
  const V = p.V * 1e3
  const yCut = pr.ymin + p.cut * (pr.ymax - pr.ymin)
  const q = Q(parts, pr, yCut)
  const tNA = tauAt(parts, pr, V, pr.yc)
  const tCut = tauAt(parts, pr, V, yCut)
  const meas = useMemo(() => {
    const n = 3000
    const dy = (pr.ymax - pr.ymin) / n
    let sum = 0
    let tmax = 0
    let web = 0
    const tf = shape === 'wf' || shape === 'kanal' || shape === 'zee' || shape === 'tee' ? p.tf : 0
    const top = pr.ymax - tf
    const bot = shape === 'tee' ? pr.ymin : pr.ymin + tf
    for (let k = 0; k < n; k++) {
      const y = pr.ymin + (k + 0.5) * dy
      const t = tauAt(parts, pr, V, y)
      const f = t * width(parts, y) * dy
      sum += f
      tmax = Math.max(tmax, Math.abs(t))
      if (tf > 0 && y > bot && y < top) web += f
    }
    return { sum, tmax, web: tf > 0 ? web : null }
  }, [parts, pr, V, shape, p.tf])
  const tavg = V / pr.A
  const rows: Row[] = [
    [t('τ rata-rata V/A', 'Average τ V/A'), tavg, null, 'MPa', 3],
    [t('τ di garis netral', 'τ at neutral axis'), tNA, null, 'MPa', 3],
    [t('τ maks', 'τ max'), meas.tmax * Math.sign(V || 1), null, 'MPa', 3],
    [t('τ maks / (V/A)', 'τ max / (V/A)'), V ? meas.tmax / Math.abs(tavg) : 0, null, '', 3],
    [t('Potongan: b', 'Cut: b'), width(parts, yCut), null, 'mm'],
    [t('Potongan: luas di atas', 'Cut: area above'), q.Aab, null, 'mm²', 0],
    [t('Potongan: Q = A′·ȳ′', 'Cut: Q = A′·ȳ′'), q.Qx / E3, null, '10³mm³'],
    [t('Potongan: τ = VQ/(Ib)', 'Cut: τ = VQ/(Ib)'), tCut, null, 'MPa', 3],
    [t('Aliran geser q = τ·b', 'Shear flow q = τ·b'), tCut * width(parts, yCut), null, 'N/mm'],
    ['∫τ·b dy', V / E3, meas.sum / E3, 'kN', 2],
  ]
  if (meas.web !== null) rows.push([t('Bagian V dipikul badan', 'Share of V carried by web'), null, (meas.web / (V || 1)) * 100, '%', 1])
  return (
    <>
      <Readout rows={rows} first={t('Rumus / beban', 'Formula / load')} second={t('Integrasi', 'Integration')} />
      <small className="slider-hint" style={{ marginTop: 6 }}>
        {t('∫τ·b dy sepanjang tinggi harus sama dengan V.', '∫τ·b dy over the height must equal V.')}{' '}
        {Math.abs(pr.Ixy) > 1e-6 * pr.Ix && t('Ixy ≠ 0: dipakai rumus umum τ·b = V(Iy·Qx − Ixy·Qy)/(IxIy − Ixy²).', 'Ixy ≠ 0: the general formula τ·b = V(Iy·Qx − Ixy·Qy)/(IxIy − Ixy²) is used.')}
      </small>
    </>
  )
}

// ---------- catatan ----------

function Notes({ setup, shape, pr, parts }: { setup: Setup; shape: Shape; pr: Props; parts: Part[] }) {
  const concept: React.ReactNode[] = []
  const tryThis: React.ReactNode[] = []
  if (setup === 'properti') {
    const pl = plastic(parts)
    concept.push(
      <>
        <b>{t('Titik berat', 'Centroid')}</b>{' '}
        {t(
          'ȳ = ΣAᵢyᵢ/ΣAᵢ: rata-rata letak luas. Lubang dihitung sebagai luas negatif. Semua lentur elastis tanpa gaya aksial berputar di sumbu yang melewati titik ini.',
          'ȳ = ΣAᵢyᵢ/ΣAᵢ: the area-weighted average position. Voids count as negative area. All elastic bending without axial force rotates about the axis through this point.',
        )}
      </>,
      <>
        <b>{t('Momen inersia', 'Moment of inertia')}</b>{' '}
        {t(
          'Ix = ∫y² dA mengukur seberapa jauh luas tersebar dari sumbu. Teorema Steiner:',
          'Ix = ∫y² dA measures how far the area is spread from the axis. Parallel-axis (Steiner) theorem:',
        )}{' '}
        <code>Ix = ΣI₀ᵢ + ΣAᵢdᵢ²</code> —{' '}
        {t(
          'suku Ad² biasanya mendominasi, itulah mengapa sayap WF yang jauh dari garis netral sangat efektif.',
          'the Ad² term usually dominates, which is why WF flanges far from the neutral axis are so effective.',
        )}
      </>,
      <>
        <b>{t('Sumbu utama:', 'Principal axes:')}</b>{' '}
        {t(
          'memutar sumbu mengubah Iu dan Iuv seperti tegangan di lingkaran Mohr:',
          'rotating the axes changes Iu and Iuv just like stresses on Mohr’s circle:',
        )}{' '}
        <code>tan 2θp = −2Ixy/(Ix − Iy)</code>.{' '}
        {t(
          'Penampang simetris punya Ixy = 0, jadi sumbu simetri adalah sumbu utama. Siku dan Z tidak.',
          'A symmetric section has Ixy = 0, so the axis of symmetry is a principal axis. Angles and Z-sections do not.',
        )}
      </>,
      <>
        <b>{t('Elastis vs plastis:', 'Elastic vs plastic:')}</b>{' '}
        {t(
          'S = I/c menentukan momen leleh pertama fy·S; Z = ΣA·|y − yp| menentukan momen plastis fy·Z. Faktor bentuk saat ini',
          'S = I/c gives the first-yield moment fy·S; Z = ΣA·|y − yp| gives the plastic moment fy·Z. The current shape factor is',
        )}{' '}
        {fmt(pl.Zx / Math.min(pr.Sxt, pr.Sxb), 3)}{' '}
        {t('(persegi 1,5; WF ≈ 1,1–1,15; lingkaran 1,7).', '(rectangle 1.5; WF ≈ 1.1–1.15; circle 1.7).')}
      </>,
    )
    tryThis.push(
      t(
        'Pilih I / WF, perbesar tf: Ix naik cepat karena luas sayap dikali d². Perbesar tw: Ix hampir tidak berubah.',
        'Choose I / WF and increase tf: Ix rises quickly because the flange area is multiplied by d². Increase tw: Ix barely changes.',
      ),
    )
    tryThis.push(
      t(
        'Pilih Siku L lalu tekan "Ke sumbu utama": Iu = I1 dan Iuv = 0. Siku sama kaki (b = h) selalu 45°.',
        'Choose Angle L, then press "To principal axis": Iu = I1 and Iuv = 0. An equal-leg angle (b = h) is always at 45°.',
      ),
    )
    tryThis.push(
      t(
        'Pilih T: garis netral plastis (titik-titik abu) tidak sama dengan garis netral elastis — luas atas = luas bawah, bukan momen.',
        'Choose T: the plastic neutral axis (grey dots) differs from the elastic one — upper area = lower area, not moment.',
      ),
    )
    tryThis.push(
      t(
        'Bandingkan Pipa dengan bulat pejal (t = D/2) bermassa sama: rongga memindahkan luas ke tepi → I lebih besar per kg baja.',
        'Compare Pipe with a solid round bar (t = D/2) of equal mass: the hollow moves area to the edge → larger I per kg of steel.',
      ),
    )
    if (shape === 'zee')
      tryThis.push(
        t(
          'Penampang Z: titik berat di tengah badan, tetapi Ixy besar — balok gording Z melendut miring bila tidak diikat.',
          'Z-section: the centroid is at mid-web, but Ixy is large — a Z purlin deflects sideways if not restrained.',
        ),
      )
  } else if (setup === 'lentur') {
    concept.push(
      <>
        <b>{t('Lentur sederhana', 'Simple bending')}</b>{' '}
        {t(
          'σ = −M·y/I (Mx positif menekan serat atas). Tegangan linear, nol di garis netral yang melewati titik berat bila N = 0.',
          'σ = −M·y/I (positive Mx compresses the top fibre). Stress is linear, zero at the neutral axis, which passes through the centroid when N = 0.',
        )}
      </>,
      <>
        <b>{t('Aksial + lentur:', 'Axial + bending:')}</b>{' '}
        {t(
          'N menggeser garis netral sejajar. Gaya N di titik eksentris (ex, ey) setara dengan N sentris + Mx = −N·ey + My = −N·ex.',
          'N shifts the neutral axis in parallel. A force N at an eccentric point (ex, ey) is equivalent to a concentric N + Mx = −N·ey + My = −N·ex.',
        )}
      </>,
      <>
        <b>{t('Lentur dua arah / tak simetris:', 'Biaxial / unsymmetric bending:')}</b>{' '}
        {t('bila Ixy ≠ 0 (siku, Z) garis netral', 'when Ixy ≠ 0 (angle, Z) the neutral axis is')}{' '}
        <i>{t('tidak', 'not')}</i>{' '}
        {t(
          'tegak lurus bidang momen; tegangan dihitung dengan Ix, Iy, Ixy atau dengan sumbu utama.',
          'perpendicular to the plane of the moment; stress is computed with Ix, Iy, Ixy or with the principal axes.',
        )}
      </>,
      <>
        <b>{t('Inti penampang (kern):', 'Section kern:')}</b>{' '}
        {t(
          'bila N tekan berada di dalam daerah oranye, seluruh penampang tertekan — syarat klasik pondasi tanpa tarik, kolom pasangan bata, dan beton prategang. Persegi: belah ketupat sepertiga tengah (b/6, h/6).',
          'if compressive N lies inside the orange region, the whole section is in compression — the classic condition for no-tension foundations, masonry columns and prestressed concrete. Rectangle: middle-third rhombus (b/6, h/6).',
        )}
      </>,
    )
    tryThis.push(
      t(
        'Tekan "Tekan sentris" lalu tarik titik N keluar perlahan: garis netral masuk penampang tepat saat titik keluar inti.',
        'Press "Concentric compression", then slowly drag the N point outward: the neutral axis enters the section exactly when the point leaves the kern.',
      ),
    )
    tryThis.push(
      t(
        'Tekan "N di tepi inti": serat bawah σ = 0 persis, σ atas = 2·N/A.',
        'Press "N at kern edge": bottom fibre σ = 0 exactly, top σ = 2·N/A.',
      ),
    )
    tryThis.push(
      t(
        'Pilih Siku L, beri Mx saja: garis netral miring dan tegangan maks bukan di serat paling atas.',
        'Choose Angle L and apply Mx only: the neutral axis is inclined and the maximum stress is not at the topmost fibre.',
      ),
    )
    tryThis.push(
      t(
        'Beri N tarik: inti tetap sama, tetapi kini seluruh penampang tertarik bila titik di dalam inti.',
        'Apply tensile N: the kern stays the same, but now the whole section is in tension when the point is inside the kern.',
      ),
    )
  } else {
    concept.push(
      <>
        <b>{t('Geser lentur', 'Flexural shear')}</b>{' '}
        {t(
          'τ = V·Q/(I·b): Q = A′·ȳ′ adalah momen pertama luas di atas potongan terhadap garis netral, b lebar potongan. τ nol di serat luar (Q = 0) dan biasanya maksimum di garis netral.',
          'τ = V·Q/(I·b): Q = A′·ȳ′ is the first moment of the area above the cut about the neutral axis, b is the width at the cut. τ is zero at the outer fibres (Q = 0) and usually maximum at the neutral axis.',
        )}
      </>,
      <>
        <b>{t('Persegi', 'Rectangle')}</b>{' '}
        {t(
          'τmaks = 1,5·V/A (parabola), lingkaran 4/3·V/A, pipa tipis ≈ 2·V/A. Rata-rata V/A selalu meremehkan geser maksimum.',
          'τmax = 1.5·V/A (parabola), circle 4/3·V/A, thin pipe ≈ 2·V/A. The average V/A always underestimates the maximum shear.',
        )}
      </>,
      <>
        <b>WF:</b>{' '}
        {t(
          'di pertemuan sayap–badan b melompat dari bf ke tw sehingga τ melompat bf/tw kali. Badan memikul hampir seluruh V — dasar rumus praktis τ ≈ V/(h·tw).',
          'at the flange–web junction b jumps from bf to tw, so τ jumps by a factor bf/tw. The web carries almost all of V — the basis of the practical formula τ ≈ V/(h·tw).',
        )}
      </>,
      <>
        <b>{t('Batas rumus:', 'Limits of the formula:')}</b>{' '}
        {t(
          'τ di sini adalah rata-rata selebar potongan horizontal. Di sayap tipis aliran geser sebenarnya mengalir mendatar (q = τ·t), dan pada kanal C resultannya memunculkan pusat geser di luar badan (lanjutan).',
          'τ here is the average across the width of the horizontal cut. In thin flanges the shear flow actually runs horizontally (q = τ·t), and in a C-channel its resultant produces a shear centre outside the web (future work).',
        )}
      </>,
    )
    tryThis.push(
      t(
        'Pilih Persegi, potong di garis netral: τ/(V/A) = 1,5 persis. Geser potongan ke tepi: τ → 0.',
        'Choose Rectangle and cut at the neutral axis: τ/(V/A) = 1.5 exactly. Move the cut to the edge: τ → 0.',
      ),
    )
    tryThis.push(
      t(
        'Pilih I / WF, tekan "Badan di bawah sayap": τ melompat dibanding tepat di dalam sayap. Lihat % V yang dipikul badan.',
        'Choose I / WF, press "Web below flange": τ jumps compared with just inside the flange. Check the % of V carried by the web.',
      ),
    )
    tryThis.push(t('Pilih Pipa, kecilkan t: τmaks/(V/A) mendekati 2.', 'Choose Pipe and reduce t: τmax/(V/A) approaches 2.'))
    tryThis.push(
      t(
        'Bandingkan T dengan WF: garis netral T dekat sayap sehingga τ maks bergeser ke atas.',
        'Compare T with WF: the T neutral axis is close to the flange, so the maximum τ shifts upward.',
      ),
    )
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
