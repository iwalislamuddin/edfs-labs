import { useEffect, useMemo, useRef, useState } from 'react'
import { chart, fmt, type Series } from '../../lab/chart'
import { fitCanvas } from '../../lab/draw'
import { C } from '../../lab/theme'
import { Check, Segmented, Slider } from '../../ui/controls'
import {
  ARCH_LOADS,
  archDefaults,
  archInput,
  CABLE_KINDS,
  cableDefaults,
  cableInput,
  clampArch,
  clampCable,
  DIAGS,
  parseQuery,
  SHAPES,
  toQuery,
  type ArchP,
  type CableP,
  type Diag,
  type Tab,
} from './model'
import { archNumeric, archXs, extremes, measureCable, sampleXs, solveArch, solveCable } from './physics'
import { drawArch, drawCable, hitHandle, nearestArch, xFromScreen, type Layout } from './stage'

const unitOf = (d: Diag) => (d === 'M' ? 'kN·m' : 'kN')

export default function CableArchRoom({ query, onQuery }: { query: string; onQuery: (q: string) => void }) {
  const init = useMemo(() => parseQuery(query), []) // eslint-disable-line react-hooks/exhaustive-deps
  const [tab, setTab] = useState<Tab>(init.tab)
  const [cp, setCp] = useState<CableP>(init.cable)
  const [ap, setAp] = useState<ArchP>(init.arch)
  const [showCmp, setShowCmp] = useState(true)
  const [showMeas, setShowMeas] = useState(true)
  const [grabbing, setGrabbing] = useState(false)

  useEffect(() => onQuery(toQuery(tab, cp, ap)), [tab, cp, ap]) // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------------- kabel ---------------- */
  const cin = useMemo(() => cableInput(cp), [cp])
  const cab = useMemo(() => solveCable(cin), [cin])
  const cmp = useMemo(
    () => (cp.kind === 'berat' && showCmp ? solveCable({ ...cin, kind: 'merata', q: cab.W / cp.L }) : null),
    [cin, cab, cp.kind, cp.L, showCmp],
  )
  const meas = useMemo(() => measureCable(cab, cin), [cab, cin])

  /* ---------------- pelengkung ---------------- */
  const ain = useMemo(() => archInput(ap), [ap])
  const arch = useMemo(() => solveArch(ain), [ain])
  const axs = useMemo(() => archXs(ain, 120), [ain])
  const vals = useMemo(() => ({ N: axs.map(arch.N), V: axs.map(arch.V), M: axs.map(arch.M) }), [axs, arch])
  const num = useMemo(() => archNumeric(ain, axs), [ain, axs])
  const xsec = ap.xs * ap.L
  const secNum = useMemo(() => archNumeric(ain, [xsec]), [ain, xsec])
  const ext = useMemo(() => extremes(axs, vals.M, vals.N, vals.V), [axs, vals])
  const extNum = useMemo(() => (num ? extremes(axs, num.M, num.N, num.V) : null), [axs, num])
  const momentFree = Math.max(Math.abs(ext.Mmax), Math.abs(ext.Mmin)) < 1e-6 * Math.max(1, arch.H * ap.f)

  const live = useRef({ tab, cp, ap, cab, cmp, meas, showMeas, arch, axs, vals, num })
  live.current = { tab, cp, ap, cab, cmp, meas, showMeas, arch, axs, vals, num }
  const stageRef = useRef<HTMLCanvasElement>(null)
  const plotRef = useRef<HTMLCanvasElement>(null)
  const layout = useRef<Layout | null>(null)
  const drag = useRef<null | 'load' | 'sag' | 'sec'>(null)
  const dragIdx = useRef(0)

  useEffect(() => {
    let raf = 0
    const frame = () => {
      const L = live.current
      const c = stageRef.current
      if (c) {
        const { w, h, ctx } = fitCanvas(c)
        layout.current =
          L.tab === 'kabel'
            ? drawCable(ctx, w, h, { p: L.cp, cab: L.cab, cmp: L.cmp, meas: L.meas, showMeas: L.showMeas })
            : drawArch(ctx, w, h, { p: L.ap, arch: L.arch, xs: L.axs, vals: L.vals, diag: L.ap.diag })
      }
      const pc = plotRef.current
      if (pc) {
        const { w, h, ctx } = fitCanvas(pc)
        ctx.clearRect(0, 0, w, h)
        if (L.tab === 'kabel') plotCable(ctx, w, h, L.cp, L.cab, L.meas, L.showMeas)
        else plotArch(ctx, w, h, L.ap, L.axs, L.vals, L.num)
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [])

  /* ---------------- pointer ---------------- */
  const local = (e: React.PointerEvent) => {
    const r = (e.target as HTMLCanvasElement).getBoundingClientRect()
    return [e.clientX - r.left, e.clientY - r.top] as const
  }
  const hitTest = (x: number, y: number): 'load' | 'sag' | 'sec' | null => {
    const l = layout.current
    if (!l) return null
    const L = live.current
    const hl = hitHandle(l.loads, x, y)
    if (hl) {
      dragIdx.current = hl.i
      return 'load'
    }
    if (L.tab === 'kabel') return l.sag && hitHandle([l.sag], x, y) ? 'sag' : null
    const n = nearestArch(l, x, y)
    return n && n.dist < 16 ? 'sec' : null
  }
  const apply = (kind: 'load' | 'sag' | 'sec', x: number, y: number) => {
    const l = layout.current
    if (!l) return
    const L = live.current
    const xm = xFromScreen(l.view, x)
    if (L.tab === 'kabel') {
      if (kind === 'load') {
        const i = dragIdx.current
        setCp((o) => {
          const t = [...o.t] as CableP['t']
          t[i] = Math.round((xm / o.L) * 200) / 200
          return clampCable({ ...o, t })
        })
      } else {
        const yw = (l.view.oy - y) / l.view.sc
        setCp((o) => clampCable({ ...o, f: Math.round((o.d / 2 - yw) * 20) / 20 }))
      }
    } else if (kind === 'load') {
      setAp((o) => clampArch({ ...o, t: Math.round((xm / o.L) * 200) / 200 }))
    } else {
      setAp((o) => clampArch({ ...o, xs: Math.round((xm / o.L) * 200) / 200 }))
    }
  }
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const [x, y] = local(e)
    const k = hitTest(x, y)
    if (!k) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = k
    setGrabbing(true)
    apply(k, x, y)
  }
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const [x, y] = local(e)
    if (drag.current) return apply(drag.current, x, y)
    e.currentTarget.style.cursor = hitTest(x, y) ? 'grab' : 'default'
  }
  const onUp = () => {
    drag.current = null
    setGrabbing(false)
  }

  const setC = (key: 'L' | 'd' | 'f' | 'q' | 'w') => (v: number) => setCp((o) => clampCable({ ...o, [key]: v }))
  const setA = (key: 'L' | 'f' | 'q' | 'P' | 'xs') => (v: number) => setAp((o) => clampArch({ ...o, [key]: v }))
  const resetAll = () => {
    if (tab === 'kabel') setCp({ ...cableDefaults(), kind: cp.kind })
    else setAp({ ...archDefaults(), shape: ap.shape, load: ap.load })
  }

  const sec = {
    M: arch.M(xsec),
    N: arch.N(xsec),
    V: arch.V(xsec),
    y: arch.y(xsec),
    yt: arch.yt(xsec),
  }
  const iSec = 0 // secNum berisi satu titik
  const near0 = (v: number) => (Math.abs(v) < 1e-6 ? 0 : v)

  return (
    <div className="room">
      <div className="room-bar">
        <a href="#/" className="crumb">
          ← Lobby
        </a>
        <span className="crumb-path">
          Zone Statika &amp; Struktur › <b>Room Cable &amp; Arch</b>
        </span>
        <Segmented
          value={tab}
          options={[
            { id: 'kabel', label: 'Kabel', title: 'Kabel parabola, katenari, poligon funikular' },
            { id: 'arch', label: 'Pelengkung Tiga Sendi', title: 'Reaksi, H = M0/f, diagram N/V/M, garis tekan' },
          ]}
          onChange={setTab}
        />
        <button className="btn ghost sm" onClick={() => navigator.clipboard?.writeText(location.href)} title="Salin tautan eksperimen ini (parameter tersimpan di URL)">
          Salin tautan
        </button>
      </div>

      <div className="room-grid">
        <section className="stage-col">
          <div className="card stage-card">
            <canvas
              ref={stageRef}
              className={`stage ${grabbing ? 'grabbing' : ''}`}
              style={{ height: 480 }}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
            />
            <div className="stage-tip wide-only">
              {tab === 'kabel'
                ? cp.kind === 'terpusat'
                  ? 'Geser lingkaran oranye untuk memindah beban · tarik lingkaran biru di tengah kabel untuk mengubah sag f.'
                  : 'Tarik lingkaran biru di tengah kabel naik/turun untuk mengubah sag f — H berubah berbanding terbalik.'
                : ap.load === 'terpusat'
                  ? 'Geser beban P (oranye) · seret titik biru di pelengkung untuk memindah penampang yang dibaca.'
                  : 'Seret titik biru di sepanjang pelengkung untuk memindah penampang yang dibaca.'}
            </div>
            <div className="stage-live">
              {tab === 'kabel' ? (
                <>
                  <span>H = {fmt(cab.H, 2)} kN</span>
                  <span>
                    T maks = {fmt(cab.Tmax, 2)} kN ({cab.xTmax === 0 ? 'tumpuan A' : 'tumpuan B'})
                  </span>
                  <span>S = {fmt(cab.S, 3)} m</span>
                </>
              ) : (
                <>
                  <span>
                    penampang x = {fmt(xsec, 2)} m (y = {fmt(sec.y, 2)} m)
                  </span>
                  <span>
                    M = {fmt(near0(sec.M), 2)} kN·m · N = {fmt(sec.N, 2)} kN
                  </span>
                  <span>V = {fmt(near0(sec.V), 2)} kN</span>
                </>
              )}
            </div>
          </div>

          <div className="card plot-card">
            <div className="plot-head">
              <b>
                {tab === 'kabel'
                  ? 'Tarikan kabel T(x) sepanjang bentang'
                  : `Diagram ${ap.diag === 'tekan' ? 'M' : ap.diag}(x) sepanjang pelengkung (diukur horizontal dari A)`}
              </b>
              <span style={{ fontSize: 12, color: 'var(--mute)' }}>
                <span style={{ color: C.green, fontWeight: 700 }}>━</span> teori &nbsp; <span style={{ color: C.navy, fontWeight: 700 }}>●</span>{' '}
                {tab === 'kabel' ? 'terukur (frame2d)' : 'numerik (keseimbangan + strip)'}
              </span>
            </div>
            <canvas ref={plotRef} className="plot" />
          </div>
        </section>

        <aside className="side-col">
          {tab === 'kabel' ? (
            <>
              <div className="card">
                <h3>Beban</h3>
                <div style={{ marginBottom: 10 }}>
                  <Segmented value={cp.kind} options={CABLE_KINDS} onChange={(k) => setCp((o) => clampCable({ ...o, kind: k }))} />
                </div>
                <small className="slider-hint" style={{ display: 'block', marginBottom: 8 }}>
                  {cp.kind === 'merata' && 'q per meter horizontal (jembatan gantung dengan gelagar berat) → y = 4f·x(L−x)/L² (tumpuan sama tinggi).'}
                  {cp.kind === 'berat' && 'w per meter panjang kabel (kabel menggantung bebas) → y = a·cosh((x−x₀)/a), H = w·a.'}
                  {cp.kind === 'terpusat' && 'Tiap segmen lurus; kemiringan berubah di titik beban: H·(Δ kemiringan) = P.'}
                </small>
                {cp.kind === 'merata' && <Slider label="Beban merata" symbol="q" unit="kN/m" value={cp.q} min={1} max={50} step={0.5} onChange={setC('q')} />}
                {cp.kind === 'berat' && <Slider label="Berat kabel" symbol="w" unit="kN/m" value={cp.w} min={0.5} max={10} step={0.1} onChange={setC('w')} />}
                {cp.kind === 'terpusat' && (
                  <>
                    <div className="btn-row" style={{ marginTop: 0, marginBottom: 10 }}>
                      <span style={{ fontSize: 14 }}>Jumlah beban</span>
                      <Segmented
                        value={String(cp.n)}
                        options={['1', '2', '3'].map((n) => ({ id: n, label: n }))}
                        onChange={(v) => setCp((o) => clampCable({ ...o, n: Number(v) }))}
                      />
                    </div>
                    {Array.from({ length: cp.n }, (_, i) => (
                      <div key={i}>
                        <Slider
                          label={`Beban ${i + 1}`}
                          symbol={`P${i + 1}`}
                          unit="kN"
                          value={cp.P[i]}
                          min={10}
                          max={200}
                          step={5}
                          onChange={(v) =>
                            setCp((o) => {
                              const P = [...o.P] as CableP['P']
                              P[i] = v
                              return clampCable({ ...o, P })
                            })
                          }
                        />
                        <Slider
                          label={`Posisi ${i + 1}`}
                          symbol={`a${i + 1}`}
                          unit="m"
                          value={cp.t[i] * cp.L}
                          min={0.05 * cp.L}
                          max={0.95 * cp.L}
                          step={0.1}
                          onChange={(v) =>
                            setCp((o) => {
                              const t = [...o.t] as CableP['t']
                              t[i] = v / o.L
                              return clampCable({ ...o, t })
                            })
                          }
                        />
                      </div>
                    ))}
                  </>
                )}
              </div>

              <div className="card">
                <h3>Geometri</h3>
                <Slider label="Bentang" symbol="L" unit="m" value={cp.L} min={10} max={60} step={1} onChange={setC('L')} />
                <Slider label="Sag tengah bentang" symbol="f" unit="m" value={cp.f} min={Math.max(0.5, 0.04 * cp.L)} max={0.4 * cp.L} step={0.05} onChange={setC('f')} hint="jarak vertikal talibusur–kabel di x = L/2" />
                <Slider label="Beda tinggi tumpuan" symbol="d" unit="m" value={cp.d} min={-0.4 * cp.L} max={0.4 * cp.L} step={0.5} onChange={setC('d')} hint="B lebih tinggi dari A bila d > 0" />
                <div className="btn-row">
                  {cp.kind === 'berat' && <Check label="Bandingkan parabola (sag sama)" checked={showCmp} onChange={setShowCmp} />}
                  <Check label="Titik terukur" checked={showMeas} onChange={setShowMeas} />
                  <button className="btn ghost sm" onClick={resetAll}>
                    Atur ulang
                  </button>
                </div>
              </div>

              <div className="card">
                <h3>Teori vs terukur</h3>
                <table className="readout">
                  <thead>
                    <tr>
                      <th />
                      <th>Teori</th>
                      <th>frame2d</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      ['H', cab.H, meas?.H, 'kN'],
                      ['V_A', cab.VA, meas?.VA, 'kN'],
                      ['V_B', cab.VB, meas?.VB, 'kN'],
                      ['T maks', cab.Tmax, meas?.Tmax, 'kN'],
                      ['Panjang kabel S', cab.S, meas?.S, 'm'],
                    ].map(([n, t, m, u]) => (
                      <tr key={n as string}>
                        <th>{n}</th>
                        <td>
                          {fmt(t as number, 3)} <small>{u}</small>
                        </td>
                        <td>{m === undefined || m === null ? '—' : fmt(m as number, 3)}</td>
                      </tr>
                    ))}
                    <tr>
                      <th>Titik terendah</th>
                      <td>
                        x = {fmt(cab.xLow, 2)} <small>m</small>
                      </td>
                      <td>—</td>
                    </tr>
                    {cp.kind === 'berat' && (
                      <tr>
                        <th>a = H/w</th>
                        <td>
                          {fmt(cab.a, 2)} <small>m</small>
                        </td>
                        <td>—</td>
                      </tr>
                    )}
                    {cmp && (
                      <tr>
                        <th>H parabola (q = wS/L)</th>
                        <td>
                          {fmt(cmp.H, 3)} <small>kN</small>
                        </td>
                        <td>
                          {fmt(((cmp.H - cab.H) / cab.H) * 100, 2)} <small>%</small>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
                <small className="slider-hint" style={{ marginTop: 6 }}>
                  frame2d: kabel dimodelkan sebagai rantai batang (EA besar, EI ≈ 0) berbentuk kurva teori dengan tumpuan sendi dan beban di simpul; gaya
                  aksial = tarikan, reaksi = H, V. Panjang S dari poligon 1500 titik.
                  {cp.kind === 'berat' && ' Untuk katenari, beban simpul ≈ berat busur → selisih kecil dari diskretisasi (40 batang).'}
                </small>
              </div>

              <div className="card">
                <h3>Rumus kunci</h3>
                <p style={{ fontSize: 13, margin: 0, color: 'var(--mute)', lineHeight: 1.6 }}>
                  {cp.kind === 'merata' && 'H = qL²/(8f) · V = qL/2 ∓ H·d/L · T = H√(1+y′²) · S = ∫√(1+y′²)dx'}
                  {cp.kind === 'berat' && 'y = a[cosh((x−x₀)/a) − cosh(x₀/a)] · H = w·a · T = w(y − y₀) = H·cosh((x−x₀)/a) · S = a[sinh((L−x₀)/a)+sinh(x₀/a)]'}
                  {cp.kind === 'terpusat' && 'H = M₀(L/2)/f · y = d·x/L − M₀(x)/H · V_A = V_A⁰ − H·d/L · T = H/cosθ'}
                </p>
              </div>
            </>
          ) : (
            <>
              <div className="card">
                <h3>Pelengkung</h3>
                <div style={{ marginBottom: 10 }}>
                  <Segmented value={ap.shape} options={SHAPES} onChange={(s) => setAp((o) => clampArch({ ...o, shape: s }))} />
                </div>
                <Slider label="Bentang" symbol="L" unit="m" value={ap.L} min={8} max={48} step={1} onChange={setA('L')} />
                <Slider label="Tinggi pelengkung" symbol="f" unit="m" value={ap.f} min={0.1 * ap.L} max={0.45 * ap.L} step={0.1} onChange={setA('f')} hint="tumpuan sendi A, B setinggi sama; sendi C di puncak (x = L/2)" />
              </div>

              <div className="card">
                <h3>Beban</h3>
                <div style={{ marginBottom: 10 }}>
                  <Segmented value={ap.load} options={ARCH_LOADS} onChange={(b) => setAp((o) => clampArch({ ...o, load: b }))} />
                </div>
                {ap.load !== 'terpusat' ? (
                  <Slider label="Beban merata" symbol="q" unit="kN/m" value={ap.q} min={2} max={60} step={1} onChange={setA('q')} hint="per meter horizontal" />
                ) : (
                  <>
                    <Slider label="Beban terpusat" symbol="P" unit="kN" value={ap.P} min={10} max={300} step={5} onChange={setA('P')} />
                    <Slider label="Posisi beban" symbol="a" unit="m" value={ap.t * ap.L} min={0.03 * ap.L} max={0.97 * ap.L} step={0.1} onChange={(v) => setAp((o) => clampArch({ ...o, t: v / o.L }))} />
                  </>
                )}
                <Slider label="Penampang yang dibaca" symbol="x" unit="m" value={xsec} min={0.02 * ap.L} max={0.98 * ap.L} step={0.1} onChange={(v) => setA('xs')(v / ap.L)} />
                <div className="btn-row">
                  <button className="btn ghost sm" onClick={resetAll}>
                    Atur ulang
                  </button>
                </div>
              </div>

              <div className="card">
                <h3>Tampilan</h3>
                <Segmented value={ap.diag} options={DIAGS} onChange={(d) => setAp((o) => ({ ...o, diag: d }))} />
                <small className="slider-hint" style={{ display: 'block', marginTop: 8 }}>
                  {ap.diag === 'tekan'
                    ? 'Garis tekan = poligon funikular beban dengan gaya horizontal H, lewat A, C, B. Jarak vertikalnya ke sumbu pelengkung = M/H.'
                    : `Diagram ${ap.diag} digambar tegak lurus sumbu${ap.diag === 'M' ? ', di sisi serat tertarik' : ''} (hijau = positif, oranye = negatif; N tekan = negatif).`}
                </small>
                {momentFree && (
                  <p className="note ok" style={{ margin: '8px 0 0', fontSize: 13.5, color: C.green, fontWeight: 600 }}>
                    Momen nol di semua penampang: garis tekan berimpit dengan sumbu pelengkung (parabola + beban merata penuh) → pelengkung hanya menerima gaya
                    normal tekan.
                  </p>
                )}
              </div>

              <div className="card">
                <h3>Teori vs numerik</h3>
                <table className="readout">
                  <thead>
                    <tr>
                      <th />
                      <th>Teori</th>
                      <th>Numerik</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(
                      [
                        ['H (= M₀(L/2)/f)', arch.H, num?.Ax, 'kN'],
                        ['V_A', arch.VA, num?.Ay, 'kN'],
                        ['V_B', arch.VB, num?.By, 'kN'],
                        ['M maks (+)', near0(ext.Mmax), extNum ? near0(extNum.Mmax) : undefined, 'kN·m'],
                        ['M min (−)', near0(ext.Mmin), extNum ? near0(extNum.Mmin) : undefined, 'kN·m'],
                        ['N tekan maks', ext.Nmin, extNum?.Nmin, 'kN'],
                        ['|V| maks', ext.Vabs, extNum?.Vabs, 'kN'],
                      ] as [string, number, number | undefined, string][]
                    ).map(([n, t, m, u]) => (
                      <tr key={n}>
                        <th>{n}</th>
                        <td>
                          {fmt(t, 3)} <small>{u}</small>
                        </td>
                        <td>{m === undefined ? '—' : fmt(m, 3)}</td>
                      </tr>
                    ))}
                    <tr>
                      <th colSpan={3} style={{ paddingTop: 8, color: C.navy }}>
                        Penampang x = {fmt(xsec, 2)} m
                      </th>
                    </tr>
                    {(
                      [
                        ['M', near0(sec.M), secNum ? near0(secNum.M[iSec]) : undefined, 'kN·m'],
                        ['N', sec.N, secNum?.N[iSec], 'kN'],
                        ['V', near0(sec.V), secNum ? near0(secNum.V[iSec]) : undefined, 'kN'],
                      ] as [string, number, number | undefined, string][]
                    ).map(([n, t, m, u]) => (
                      <tr key={n}>
                        <th>{n}</th>
                        <td>
                          {fmt(t, 3)} <small>{u}</small>
                        </td>
                        <td>{m === undefined ? '—' : fmt(m, 3)}</td>
                      </tr>
                    ))}
                    <tr>
                      <th>Garis tekan − sumbu (M/H)</th>
                      <td>
                        {fmt(sec.yt - sec.y, 3)} <small>m</small>
                      </td>
                      <td>{secNum && num ? fmt(secNum.M[iSec] / num.Ax, 3) : '—'}</td>
                    </tr>
                  </tbody>
                </table>
                <small className="slider-hint" style={{ marginTop: 6 }}>
                  Numerik: empat reaksi dari ΣFx, ΣFy, ΣM_A, dan M = 0 di sendi C (beban merata diintegrasi per jalur), lalu N, V, M tiap penampang dari
                  benda bebas sebelah kiri — tanpa rumus H = M₀/f. M positif = serat bawah (dalam) tertarik; N tarik +.
                </small>
              </div>

              <div className="card">
                <h3>Rumus kunci</h3>
                <p style={{ fontSize: 13, margin: 0, color: 'var(--mute)', lineHeight: 1.6 }}>H = M₀(L/2)/f · M(x) = M₀(x) − H·y(x) · V = V₀cosφ − H·sinφ · N = −(V₀sinφ + H·cosφ) · garis tekan y_t = M₀/H</p>
              </div>
            </>
          )}
        </aside>
      </div>
    </div>
  )
}

/* ---------------- grafik ---------------- */
function plotCable(ctx: CanvasRenderingContext2D, w: number, h: number, p: CableP, cab: ReturnType<typeof solveCable>, meas: ReturnType<typeof measureCable>, showMeas: boolean) {
  const xs = sampleXs(p.L, 200, cab.verts.slice(1, -1).map((v) => v[0]))
  const pts = xs.map((x) => [x, cab.T(x)] as [number, number])
  const tMax = Math.max(...pts.map((q) => q[1]), cab.Tmax)
  const series: Series[] = [{ pts, color: C.green, label: 'T(x)', width: 2.5 }]
  chart(ctx, 0, 0, w, h, {
    x: [0, p.L],
    y: [0, tMax * 1.15],
    xlabel: 'x (m)',
    ylabel: 'T (kN)',
    series,
    hmarks: [{ v: cab.H, color: C.mute, label: `H = ${fmt(cab.H, 1)}` }],
    dots: showMeas && meas ? meas.seg.map((s) => ({ x: s.x, y: s.T, color: C.navy, r: 3.5 })) : [],
  })
}

function plotArch(ctx: CanvasRenderingContext2D, w: number, h: number, p: ArchP, xs: number[], vals: { N: number[]; V: number[]; M: number[] }, num: ReturnType<typeof archNumeric>) {
  const q: 'N' | 'V' | 'M' = p.diag === 'tekan' ? 'M' : p.diag
  const arr = vals[q]
  const lo = Math.min(0, ...arr)
  const hi = Math.max(0, ...arr)
  const pad = Math.max(1e-6, (hi - lo) * 0.12, q === 'M' ? 1 : 1)
  const dots = num
    ? xs
        .map((x, i) => ({ x, y: num[q][i], color: C.navy, r: 3 }))
        .filter((_, i) => i % 4 === 0)
    : []
  chart(ctx, 0, 0, w, h, {
    x: [0, p.L],
    y: [lo - pad, hi + pad],
    xlabel: 'x (m)',
    ylabel: `${q} (${unitOf(q)})`,
    series: [{ pts: xs.map((x, i) => [x, arr[i]] as [number, number]), color: C.green, label: `${q}(x)`, width: 2.5 }],
    vmarks: [
      { v: p.xs * p.L, color: C.navy, label: 'penampang' },
      { v: p.L / 2, color: C.line, label: 'C' },
    ],
    hmarks: [{ v: 0, color: C.mute }],
    dots,
  })
}
