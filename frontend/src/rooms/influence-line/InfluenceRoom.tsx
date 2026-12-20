import { useEffect, useMemo, useRef, useState } from 'react'
import { chart, fmt } from '../../lab/chart'
import { fitCanvas } from '../../lab/draw'
import { C } from '../../lab/theme'
import { t } from '../../i18n'
import { Check, Segmented, Slider } from '../../ui/controls'
import {
  clampParams,
  defaultResp,
  defaults,
  KEYS,
  matrixEffect,
  parseQuery,
  ranges,
  respLabel,
  responses,
  SETUPS,
  supportsX,
  toQuery,
  trackLength,
  truckAxles,
  truckLoads,
  truckRange,
  trussGeom,
  trussType,
  VEHICLES,
  type Load,
  type Params,
  type Setup,
  type Vehicle,
} from './model'
import { drawStage, hitLoad, hitMember, hitSection, xFromScreen, type Layout } from './stage'
import { findRitter, ilAt, ilCurve, ilEffect, ilStats, truckExtremes } from './theory'

const GRID = 60 // titik terukur per panjang jalur
const fmtN = (v: number | null, d = 2) => (v === null ? t('labil', 'unstable') : fmt(v, d))

export default function InfluenceRoom({ query, onQuery }: { query: string; onQuery: (q: string) => void }) {
  const init = useMemo(() => parseQuery(query), []) // eslint-disable-line react-hooks/exhaustive-deps
  const [setup, setSetup] = useState<Setup>(init.setup)
  const [p, setP] = useState<Params>(init.params)
  const [resp, setResp] = useState(init.resp)
  const [veh, setVeh] = useState<Vehicle>(init.veh)
  const [dir, setDir] = useState<1 | -1>(init.dir)
  const [pos, setPos] = useState(() => trackLength(init.setup, init.params) * 0.3)
  const [playing, setPlaying] = useState(init.veh !== 'lajur')
  const [slow, setSlow] = useState(false)
  const [mb, setMb] = useState(false)
  const [lajurSign, setLajurSign] = useState<1 | -1>(1)
  const [hoverMember, setHoverMember] = useState<number | null>(null)
  const [grabbing, setGrabbing] = useState(false)
  const [traceN, setTraceN] = useState(0)

  useEffect(() => onQuery(toQuery({ setup, params: p, resp, veh, dir })), [setup, p, resp, veh, dir]) // eslint-disable-line react-hooks/exhaustive-deps

  const Lt = trackLength(setup, p)
  const rg = ranges(setup, p)
  const curve = useMemo(() => ilCurve(setup, p, resp), [setup, p, resp])
  const stats = useMemo(() => ilStats(curve), [curve])
  const ritter = useMemo(() => (setup === 'truss' && resp === 'N' ? findRitter(p, p.mem) : null), [setup, p, resp])
  const axles = useMemo(() => truckAxles(p.g, dir), [p.g, dir])
  const eta = (x: number) => ilAt(setup, p, resp, x)

  // jejak titik terukur — dikosongkan bila garis pengaruh berubah
  const ilKey = `${setup}|${resp}|${KEYS[setup].filter((k) => k !== 'g' && k !== 'q' && k !== 'pk').map((k) => p[k]).join(',')}`
  const trace = useRef(new Map<number, number>())
  const traceKey = useRef(ilKey)
  if (traceKey.current !== ilKey) {
    traceKey.current = ilKey
    trace.current = new Map()
  }
  const record = (x: number) => {
    const L = live.current
    const step = trackLength(L.setup, L.p) / GRID
    const i = Math.round(x / step)
    if (Math.abs(x - i * step) > step * 0.5 || trace.current.has(i)) return
    const xi = i * step
    const v = matrixEffect(L.setup, L.p, L.resp, [{ x: xi, P: 1 }])
    if (v === null) return
    trace.current.set(i, v)
    setTraceN(trace.current.size)
  }
  const sweepAll = () => {
    const step = Lt / GRID
    for (let i = 0; i <= GRID; i++) {
      const v = matrixEffect(setup, p, resp, [{ x: i * step, P: 1 }])
      if (v !== null) trace.current.set(i, v)
    }
    setTraceN(trace.current.size)
  }
  const tracePts = (): [number, number][] => {
    const step = trackLength(live.current.setup, live.current.p) / GRID
    return [...trace.current].sort((a, b) => a[0] - b[0]).map(([i, v]) => [i * step, v])
  }

  const live = useRef({ setup, p, resp, veh, dir, pos, playing, slow, mb, lajurSign, hoverMember, curve, stats, ritter, axles })
  live.current = { setup, p, resp, veh, dir, pos, playing, slow, mb, lajurSign, hoverMember, curve, stats, ritter, axles }
  const stageRef = useRef<HTMLCanvasElement>(null)
  const plotRef = useRef<HTMLCanvasElement>(null)
  const layout = useRef<Layout | null>(null)
  const drag = useRef<null | { kind: 'load' | 'sec'; off: number }>(null)

  useEffect(() => {
    let raf = 0
    let last = performance.now()
    const frame = (now: number) => {
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000))
      last = now
      const L = live.current
      const lt = trackLength(L.setup, L.p)
      let x = L.pos
      if (L.playing && !drag.current && L.veh !== 'lajur') {
        const r = L.veh === 'truk' ? truckRange(lt, L.axles) : { min: 0, max: lt }
        const v = ((r.max - r.min) / 8) * (L.slow ? 0.35 : 1)
        const d = L.veh === 'truk' ? L.dir : 1
        x += d * v * dt
        if (x > r.max) x = r.min
        if (x < r.min) x = r.max
        if (L.veh === 'satuan') record(x)
        live.current.pos = x
        setPos(x)
      }
      const c = stageRef.current
      if (c) {
        const { w, h, ctx } = fitCanvas(c)
        layout.current = drawStage(ctx, w, h, {
          setup: L.setup,
          p: L.p,
          resp: L.resp,
          curve: L.curve,
          stats: L.stats,
          trace: tracePts(),
          veh: L.veh,
          pos: x,
          axles: L.axles,
          lajurSign: L.lajurSign,
          mb: L.mb,
          ritter: L.ritter,
          hoverMember: L.hoverMember,
          eta: (xx) => ilAt(L.setup, L.p, L.resp, xx),
        })
      }
      const pc = plotRef.current
      if (pc && L.veh === 'truk') drawTruckPlot(pc, L.setup, L.p, L.resp, L.axles, x)
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const changeSetup = (s: Setup) => {
    const np = defaults(s)
    setSetup(s)
    setP(np)
    setResp(defaultResp(s))
    setMb(false)
    setPos(trackLength(s, np) * 0.3)
  }
  const set = (key: keyof Params) => (val: number) => setP((old) => clampParams(setup, { ...old, [key]: val }))
  const changeVeh = (v: Vehicle) => {
    setVeh(v)
    if (v === 'truk') setPos(truckRange(Lt, axles).min + 0.35 * (truckRange(Lt, axles).max - truckRange(Lt, axles).min))
    else if (v === 'satuan') setPos(Lt * 0.3)
    setPlaying(v !== 'lajur')
  }

  // ---- pointer ----
  const local = (e: React.PointerEvent) => {
    const r = (e.target as HTMLCanvasElement).getBoundingClientRect()
    return [e.clientX - r.left, e.clientY - r.top] as const
  }
  const clampPos = (x: number) => {
    const L = live.current
    const lt = trackLength(L.setup, L.p)
    const r = L.veh === 'truk' ? truckRange(lt, L.axles) : { min: 0, max: lt }
    return Math.min(r.max, Math.max(r.min, x))
  }
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const l = layout.current
    if (!l) return
    const [x, y] = local(e)
    const L = live.current
    const xm = xFromScreen(l, x)
    let kind: 'load' | 'sec' | null = null
    let off = 0
    if (hitSection(l, x, y)) kind = 'sec'
    else if (hitLoad(l, x, y)) {
      kind = 'load'
      off = xm - L.pos
    } else if (L.setup === 'truss') {
      const m = hitMember(l, x, y)
      if (m !== null) {
        setResp('N')
        setP((old) => ({ ...old, mem: m }))
        return
      }
    }
    if (!kind && L.veh !== 'lajur' && Math.abs(y - l.view.yS) < 70 && xm >= 0 && xm <= trackLength(L.setup, L.p)) {
      kind = 'load'
      off = L.veh === 'truk' ? xm - L.pos : 0
      const nx = clampPos(xm - off)
      live.current.pos = nx
      setPos(nx)
      if (L.veh === 'satuan') record(nx)
    }
    if (!kind) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { kind, off }
    setGrabbing(true)
  }
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const l = layout.current
    if (!l) return
    const [x, y] = local(e)
    const xm = xFromScreen(l, x)
    const d = drag.current
    if (d?.kind === 'sec') {
      setP((old) => {
        const n = clampParams(live.current.setup, { ...old, xs: Math.round(xm * 20) / 20 })
        return n.xs === old.xs ? old : n
      })
      return
    }
    if (d?.kind === 'load') {
      const nx = clampPos(xm - d.off)
      live.current.pos = nx
      setPos(nx)
      if (live.current.veh === 'satuan') record(nx)
      return
    }
    const L = live.current
    const onH = hitSection(l, x, y) || hitLoad(l, x, y)
    const m = !onH && L.setup === 'truss' ? hitMember(l, x, y) : null
    e.currentTarget.style.cursor = onH ? 'grab' : m !== null ? 'pointer' : 'default'
    if (m !== L.hoverMember) setHoverMember(m)
  }
  const onUp = () => {
    if (!drag.current) return
    drag.current = null
    setGrabbing(false)
  }

  // ---- angka ----
  const g = setup === 'truss' ? trussGeom(p) : null
  const resps = responses(setup, p)
  const rl = respLabel(setup, p, resp)
  const unitM = resp === 'M' ? 'kN·m' : 'kN'
  const etaT = eta(pos)
  const etaM = veh === 'satuan' ? matrixEffect(setup, p, resp, [{ x: pos, P: 1 }]) : null
  const tLoads = truckLoads(pos, axles)
  const truckT = ilEffect(setup, p, resp, tLoads)
  const truckM = veh === 'truk' ? matrixEffect(setup, p, resp, tLoads) : null
  const ext = useMemo(() => (veh === 'truk' ? truckExtremes(setup, p, resp, (d) => truckAxles(p.g, d)) : null), [veh, setup, p, resp])
  const lajur = useMemo(() => (veh === 'lajur' ? lajurEffect(setup, p, resp, stats) : null), [veh, setup, p, resp, stats])

  const goExtreme = (e: { X: number; dir: 1 | -1 }) => {
    setDir(e.dir)
    setPos(e.X)
    setPlaying(false)
  }

  return (
    <div className="room">
      <div className="room-bar">
        <a href="#/" className="crumb">
          ← Lobby
        </a>
        <span className="crumb-path">
          {t('Zone Statika & Struktur', 'Zone Statics & Structures')} › <b>Room Influence Line</b>
        </span>
        <Segmented value={setup} options={SETUPS.map((s) => ({ id: s.id, label: s.label, title: s.hint }))} onChange={changeSetup} />
        <button className="btn ghost sm" onClick={() => navigator.clipboard?.writeText(location.href)} title={t('Salin tautan eksperimen ini (parameter tersimpan di URL)', 'Copy the link to this experiment (parameters are stored in the URL)')}>
          {t('Salin tautan', 'Copy link')}
        </button>
      </div>

      <div className="room-grid">
        <section className="stage-col">
          <div className="card stage-card">
            <canvas
              ref={stageRef}
              className={`stage ${grabbing ? 'grabbing' : ''}`}
              style={{ height: setup === 'truss' ? 540 : 500 }}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
              onPointerLeave={() => setHoverMember(null)}
            />
            <div className="stage-tip wide-only">
              {veh === 'lajur'
                ? t('Beban lajur diletakkan hanya di bagian garis pengaruh yang bertanda sama — pola paling menentukan.', 'The lane load is placed only on the part of the influence line with the same sign — the governing pattern.')
                : setup === 'truss'
                  ? t('Geser beban di lantai (batang bawah) · klik batang untuk melihat garis pengaruhnya.', 'Drag the load on the deck (bottom chord) · click a member to see its influence line.')
                  : t('Geser beban (oranye) di sepanjang balok · geser segitiga potongan untuk memindah titik V/M.', 'Drag the load (orange) along the beam · drag the section triangle to move the V/M point.')}
            </div>
            <div className="stage-live">
              {veh === 'satuan' && (
                <>
                  <span>x = {fmt(pos, 2)} m</span>
                  <span>
                    {rl} = {fmt(etaT, 3)} {unitM}
                  </span>
                </>
              )}
              {veh === 'truk' && (
                <>
                  <span>{t('gandar depan', 'front axle')} X = {fmt(pos, 2)} m</span>
                  <span>
                    {rl} = Σ P·η = {fmt(truckT, 1)} {unitM}
                  </span>
                </>
              )}
              {veh === 'lajur' && lajur && (
                <span>
                  {rl} = {fmt(lajurSign > 0 ? lajur.maxT : lajur.minT, 1)} {unitM}
                </span>
              )}
              <span>{t('titik terukur', 'measured points')}: {traceN}</span>
            </div>
          </div>

          <div className="card">
            <div className="plot-head">
              <b>{t('Kontrol', 'Controls')}</b>
              <div className="plot-opts">
                {setup !== 'truss' && <Check label="Müller–Breslau" checked={mb} onChange={setMb} />}
                <Check label={t('Gerak lambat', 'Slow motion')} checked={slow} onChange={setSlow} />
              </div>
            </div>
            <div className="btn-row" style={{ marginTop: 4 }}>
              {veh !== 'lajur' && (
                <button className="btn sm" onClick={() => setPlaying(!playing)}>
                  {playing ? t('⏸ Jeda', '⏸ Pause') : t('▶ Jalankan', '▶ Run')}
                </button>
              )}
              <button className="btn ghost sm" onClick={sweepAll} title={t('Hitung beban satuan di semua titik jalur dengan solver kekakuan', 'Compute the unit load at every point of the track with the stiffness solver')}>
                {t('Sapu semua titik', 'Sweep all points')}
              </button>
              <button
                className="btn ghost sm"
                onClick={() => {
                  trace.current = new Map()
                  setTraceN(0)
                }}
              >
                {t('Hapus titik terukur', 'Clear measured points')}
              </button>
              <span style={{ fontSize: 12, color: 'var(--mute)' }}>
                <span style={{ color: C.green, fontWeight: 700 }}>━</span> {t('teori', 'theory')} &nbsp; <span style={{ color: C.navy, fontWeight: 700 }}>●</span> {t('terukur (matriks kekakuan, beban 1 kN)', 'measured (stiffness matrix, 1 kN load)')}
              </span>
            </div>
          </div>

          {veh === 'truk' && (
            <div className="card plot-card">
              <div className="plot-head">
                <b>
                  {t('Efek truk', 'Truck effect')} {rl} {t('vs posisi gandar depan', 'vs front axle position')} X ({dir > 0 ? t('bergerak →', 'moving →') : t('bergerak ←', 'moving ←')})
                </b>
              </div>
              <canvas ref={plotRef} className="plot" />
            </div>
          )}
        </section>

        <aside className="side-col">
          <div className="card">
            <h3>{t('Struktur', 'Structure')}</h3>
            {setup === 'sederhana' && (
              <>
                <Slider label={t('Bentang A–B', 'Span A–B')} symbol="L" unit="m" value={p.L} {...rg.L} onChange={set('L')} />
                <Slider label={t('Kantilever kiri', 'Left cantilever')} symbol="c₁" unit="m" value={p.c1} {...rg.c1} onChange={set('c1')} />
                <Slider label={t('Kantilever kanan', 'Right cantilever')} symbol="c₂" unit="m" value={p.c2} {...rg.c2} onChange={set('c2')} />
              </>
            )}
            {setup === 'menerus' && (
              <>
                <div className="btn-row" style={{ marginTop: 0, marginBottom: 10 }}>
                  <span style={{ fontSize: 14 }}>{t('Jumlah bentang', 'Number of spans')}</span>
                  <Segmented
                    value={String(p.nb)}
                    options={[
                      { id: '2', label: '2' },
                      { id: '3', label: '3' },
                    ]}
                    onChange={(v) => {
                      set('nb')(Number(v))
                      if (resp === 'R3' && v === '2') setResp('R2')
                    }}
                  />
                </div>
                <Slider label={t('Bentang 1', 'Span 1')} symbol="L₁" unit="m" value={p.L} {...rg.L} onChange={set('L')} />
                <Slider label={t('Bentang 2', 'Span 2')} symbol="L₂" unit="m" value={p.L2} {...rg.L2} onChange={set('L2')} />
                {p.nb >= 3 && <Slider label={t('Bentang 3', 'Span 3')} symbol="L₃" unit="m" value={p.L3} {...rg.L3} onChange={set('L3')} />}
              </>
            )}
            {setup === 'truss' && g && (
              <>
                <div style={{ marginBottom: 12 }}>
                  <Segmented
                    value={String(Math.round(p.tp))}
                    options={['Pratt', 'Howe', 'Warren'].map((nm, i) => ({ id: String(i), label: nm }))}
                    onChange={(v) => setP((old) => clampParams(setup, { ...old, tp: Number(v), mem: 0 }))}
                  />
                </div>
                <Slider label={t('Panjang rangka', 'Truss length')} symbol="L" unit="m" value={p.L} {...rg.L} onChange={set('L')} />
                <Slider label={t('Tinggi rangka', 'Truss height')} symbol="h" unit="m" value={p.h} {...rg.h} onChange={(v) => set('h')(v)} />
                <Slider label={t('Jumlah panel', 'Number of panels')} symbol="n" unit={t('panel', 'panels')} value={p.n} {...rg.n} onChange={(v) => setP((old) => clampParams(setup, { ...old, n: v, mem: 0 }))} />
              </>
            )}
          </div>

          <div className="card">
            <h3>{t('Fungsi respons', 'Response function')}</h3>
            <div style={{ marginBottom: 10 }}>
              <Segmented value={resp} options={resps.map((r) => ({ id: r.id, label: r.label }))} onChange={setResp} />
            </div>
            {(resp === 'V' || resp === 'M') && (
              <Slider label={t('Posisi potongan dari ujung kiri', 'Section position from the left end')} symbol="xₛ" unit="m" value={p.xs} {...rg.xs} onChange={set('xs')} />
            )}
            {setup === 'truss' && g && resp === 'N' && (
              <label className="slider" style={{ marginBottom: 6 }}>
                <span className="slider-head">
                  <span>{t('Batang yang diamati', 'Member observed')}</span>
                  <select className="speed" value={p.mem} onChange={(e) => set('mem')(Number(e.target.value))}>
                    {g.names.map((n, i) => (
                      <option key={i} value={i}>
                        {n}
                      </option>
                    ))}
                  </select>
                </span>
                <small className="slider-hint">
                  {trussType(p)}: {t('A = batang atas, B = bawah, V = tegak, D = diagonal. Klik batang di panggung untuk memilih.', 'A = top chord, B = bottom chord, V = vertical, D = diagonal. Click a member on the stage to select it.')}
                </small>
              </label>
            )}
          </div>

          <div className="card">
            <h3>{t('Teori vs matriks kekakuan', 'Theory vs stiffness matrix')}</h3>
            <table className="readout">
              <thead>
                <tr>
                  <th />
                  <th>{t('Teori', 'Theory')}</th>
                  <th>{t('Matriks', 'Matrix')}</th>
                </tr>
              </thead>
              <tbody>
                {veh === 'satuan' && (
                  <tr>
                    <th>η({fmt(pos, 2)} m)</th>
                    <td>{fmt(etaT, 4)}</td>
                    <td>{etaM === null ? t('labil', 'unstable') : fmt(etaM, 4)}</td>
                  </tr>
                )}
                {veh === 'truk' && (
                  <tr>
                    <th>{rl} {t('akibat truk di X', 'due to truck at X')}</th>
                    <td>
                      {fmt(truckT, 2)} <small>Σ P·η</small>
                    </td>
                    <td>
                      {truckM === null ? t('labil', 'unstable') : fmt(truckM, 2)} <small>{unitM}</small>
                    </td>
                  </tr>
                )}
                {veh === 'lajur' && lajur && (
                  <tr>
                    <th>{rl} {t('pola', 'pattern')} {lajurSign > 0 ? t('maks +', 'max +') : t('min −', 'min −')}</th>
                    <td>
                      {fmt(lajurSign > 0 ? lajur.maxT : lajur.minT, 2)} <small>q·A + p·η</small>
                    </td>
                    <td>
                      ≈ {fmtN(lajurSign > 0 ? lajur.checkMax : lajur.checkMin)} <small>{unitM}</small>
                    </td>
                  </tr>
                )}
                <tr>
                  <th>{t('η maks', 'η max')} (x = {fmt(stats.xMax, 2)} m)</th>
                  <td>{fmt(stats.max, 4)}</td>
                  <td>—</td>
                </tr>
                <tr>
                  <th>{t('η min', 'η min')} (x = {fmt(stats.xMin, 2)} m)</th>
                  <td>{fmt(stats.min, 4)}</td>
                  <td>—</td>
                </tr>
                <tr>
                  <th>{t('Luas positif A⁺', 'Positive area A⁺')}</th>
                  <td>
                    {fmt(stats.pos, 3)} <small>{resp === 'M' ? 'm²' : 'm'}</small>
                  </td>
                  <td>—</td>
                </tr>
                <tr>
                  <th>{t('Luas negatif A⁻', 'Negative area A⁻')}</th>
                  <td>
                    {fmt(stats.neg, 3)} <small>{resp === 'M' ? 'm²' : 'm'}</small>
                  </td>
                  <td>—</td>
                </tr>
              </tbody>
            </table>
            <small className="slider-hint" style={{ marginTop: 6 }}>
              {theoryNote(setup, resp, ritter, g?.names ?? [])}
            </small>
          </div>

          <div className="card">
            <h3>{t('Beban berjalan', 'Moving load')}</h3>
            <div style={{ marginBottom: 10 }}>
              <Segmented value={veh} options={VEHICLES} onChange={changeVeh} />
            </div>
            {veh === 'satuan' && (
              <p style={{ fontSize: 13.5, color: 'var(--mute)', margin: 0 }}>
                {t('Satu beban 1 kN berjalan dari kiri ke kanan. Nilai respons di setiap posisi = ordinat garis pengaruh. Titik biru dihitung ulang oleh solver kekakuan setiap kali beban melewati titik jalur.', 'A single 1 kN load travels from left to right. The response value at each position = the influence-line ordinate. The blue points are recomputed by the stiffness solver each time the load passes a track point.')}
              </p>
            )}
            {veh === 'truk' && ext && (
              <>
                <div className="btn-row" style={{ marginTop: 0, marginBottom: 10 }}>
                  <span style={{ fontSize: 14 }}>{t('Arah', 'Direction')}</span>
                  <Segmented
                    value={String(dir)}
                    options={[
                      { id: '1', label: t('→ ke kanan', '→ to the right') },
                      { id: '-1', label: t('← ke kiri', '← to the left') },
                    ]}
                    onChange={(v) => {
                      const d = (Number(v) as 1 | -1) || 1
                      setDir(d)
                      const r = truckRange(Lt, truckAxles(p.g, d))
                      setPos(Math.min(r.max, Math.max(r.min, pos)))
                    }}
                  />
                </div>
                <Slider label={t('Jarak gandar belakang', 'Rear axle spacing')} symbol="g" unit="m" value={p.g} {...rg.g} onChange={set('g')} hint={t('Truk T: 50 kN – 5 m – 225 kN – (4…9 m) – 225 kN', 'T-truck: 50 kN – 5 m – 225 kN – (4…9 m) – 225 kN')} />
                <table className="readout">
                  <tbody>
                    <tr>
                      <th>{t('Maks', 'Max')} + ({ext.max.dir > 0 ? '→' : '←'}, X = {fmt(ext.max.X, 2)} m)</th>
                      <td>
                        {fmt(ext.max.val, 1)} <small>{unitM}</small>
                      </td>
                    </tr>
                    <tr>
                      <th>{t('Min', 'Min')} − ({ext.min.dir > 0 ? '→' : '←'}, X = {fmt(ext.min.X, 2)} m)</th>
                      <td>
                        {fmt(ext.min.val, 1)} <small>{unitM}</small>
                      </td>
                    </tr>
                  </tbody>
                </table>
                <div className="btn-row">
                  <button className="btn ghost sm" onClick={() => goExtreme(ext.max)} disabled={ext.max.val <= 0}>
                    {t('Ke posisi maks', 'Go to max position')}
                  </button>
                  <button className="btn ghost sm" onClick={() => goExtreme(ext.min)} disabled={ext.min.val >= 0}>
                    {t('Ke posisi min', 'Go to min position')}
                  </button>
                </div>
              </>
            )}
            {veh === 'lajur' && lajur && (
              <>
                <Slider label={t('Beban merata', 'Uniform load')} symbol="q" unit="kN/m" value={p.q} {...rg.q} onChange={set('q')} />
                <Slider label={t('Beban garis (terpusat)', 'Line load (concentrated)')} symbol="p" unit="kN" value={p.pk} {...rg.pk} onChange={set('pk')} hint={t('per 1 m lebar lajur — SNI 1725: BTR 9 kPa (L ≤ 30 m), BGT 49 kN/m', 'per 1 m lane width — SNI 1725: BTR 9 kPa (L ≤ 30 m), BGT 49 kN/m')} />
                <div className="btn-row" style={{ marginTop: 0, marginBottom: 6 }}>
                  <span style={{ fontSize: 14 }}>{t('Pola', 'Pattern')}</span>
                  <Segmented
                    value={String(lajurSign)}
                    options={[
                      { id: '1', label: t('Maks +', 'Max +') },
                      { id: '-1', label: t('Min −', 'Min −') },
                    ]}
                    onChange={(v) => setLajurSign(v === '-1' ? -1 : 1)}
                  />
                </div>
                <table className="readout">
                  <tbody>
                    <tr>
                      <th>{t('Maks + = q·A⁺ + p·η maks', 'Max + = q·A⁺ + p·η max')}</th>
                      <td>
                        {fmt(lajur.maxT, 1)} <small>{unitM}</small>
                      </td>
                    </tr>
                    <tr>
                      <th>{t('Min − = q·A⁻ + p·η min', 'Min − = q·A⁻ + p·η min')}</th>
                      <td>
                        {fmt(lajur.minT, 1)} <small>{unitM}</small>
                      </td>
                    </tr>
                    <tr>
                      <th>{t('Seluruh jalur dibebani q (+p maks)', 'Whole track loaded with q (+p max)')}</th>
                      <td>
                        {fmt(lajur.full, 1)} <small>{unitM}</small>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </>
            )}
          </div>
        </aside>
      </div>

      <Notes setup={setup} p={p} />
    </div>
  )
}

// ---------- beban lajur ----------

function lajurEffect(setup: Setup, p: Params, resp: string, st: ReturnType<typeof ilStats>) {
  const maxT = p.q * st.pos + (st.max > 0 ? p.pk * st.max : 0)
  const minT = p.q * st.neg + (st.min < 0 ? p.pk * st.min : 0)
  const full = p.q * (st.pos + st.neg) + (st.max > 0 ? p.pk * st.max : 0)
  // cek matriks: q di bagian bertanda sama dipecah menjadi beban titik (aturan titik tengah) + p di ordinat ekstrem,
  // lalu semua beban dianalisis sekaligus oleh solver kekakuan
  const Lt = trackLength(setup, p)
  const n = 80
  const check = (sign: 1 | -1) => {
    const loads: Load[] = []
    for (let k = 0; k < n; k++) {
      const x = ((k + 0.5) * Lt) / n
      if (ilAt(setup, p, resp, x) * sign > 0) loads.push({ x, P: (p.q * Lt) / n })
    }
    const e = sign > 0 ? st.max : st.min
    if (e * sign > 0 && p.pk) loads.push({ x: sign > 0 ? st.xMax : st.xMin, P: p.pk })
    return loads.length ? matrixEffect(setup, p, resp, loads) : 0
  }
  return { maxT, minT, full, checkMax: check(1), checkMin: check(-1) }
}

// ---------- grafik efek truk ----------

function drawTruckPlot(c: HTMLCanvasElement, setup: Setup, p: Params, resp: string, axles: ReturnType<typeof truckAxles>, X: number) {
  const { w, h, ctx } = fitCanvas(c)
  ctx.fillStyle = C.bg
  ctx.fillRect(0, 0, w, h)
  const Lt = trackLength(setup, p)
  const r = truckRange(Lt, axles)
  const pts: [number, number][] = []
  for (let k = 0; k <= 300; k++) {
    const x = r.min + ((r.max - r.min) * k) / 300
    pts.push([x, ilEffect(setup, p, resp, truckLoads(x, axles))])
  }
  let lo = Math.min(0, ...pts.map((q) => q[1]))
  let hi = Math.max(0, ...pts.map((q) => q[1]))
  const pad = (hi - lo) * 0.1 || 1
  lo -= lo < 0 ? pad : 0
  hi += pad
  const cur = ilEffect(setup, p, resp, truckLoads(X, axles))
  chart(ctx, 0, 0, w, h, {
    x: [r.min, r.max],
    y: [lo, hi],
    xlabel: t('X gandar depan (m)', 'X of front axle (m)'),
    ylabel: `${respLabel(setup, p, resp)} (${resp === 'M' ? 'kN·m' : 'kN'})`,
    series: [{ pts, color: C.green, label: 'Σ Pᵢ·η(xᵢ)' }],
    vmarks: [{ v: X, color: C.orange }, ...supportsX(setup, p).map((s) => ({ v: s, color: '#c9c6ba' }))],
    hmarks: [{ v: 0, color: C.mute }],
    dots: [{ x: X, y: cur, color: C.orange, label: fmt(cur, 1) }],
  })
}

// ---------- catatan teori di tabel ----------

function theoryNote(setup: Setup, resp: string, rt: ReturnType<typeof findRitter>, names: string[]) {
  if (setup === 'sederhana') return t('Teori: statika (Müller–Breslau) — garis pengaruh balok statis tertentu selalu terdiri dari garis lurus.', 'Theory: statics (Müller–Breslau) — influence lines of a statically determinate beam always consist of straight lines.')
  if (setup === 'menerus')
    return t(`Teori: persamaan tiga momen untuk beban 1 kN di tiap posisi → momen tumpuan → reaksi → ${resp[0] === 'R' ? 'reaksi' : resp}. Kurva = kubik per bentang.`, `Theory: three-moment equation for a 1 kN load at each position → support moments → reactions → ${resp[0] === 'R' ? 'reaction' : resp}. Curve = cubic per span.`)
  if (resp[0] === 'R') return t('Reaksi rangka sama dengan balok sederhana bentang L.', 'Truss reactions equal those of a simple beam of span L.')
  if (!rt) return t('Tidak ditemukan potongan Ritter untuk batang ini.', 'No Ritter section found for this member.')
  const cut = rt.cut.map((m) => names[m]).join(', ')
  return rt.kind === 'vertikal'
    ? t(`Teori: potongan melalui ${cut} — batang lain horizontal, jadi ΣFy = 0 memberi N = −V/sin θ. Lantai diteruskan gelagar memanjang ke simpul: garis lurus antar simpul.`, `Theory: section through ${cut} — the other members are horizontal, so ΣFy = 0 gives N = −V/sin θ. The deck load is passed by stringers to the joints: straight line between joints.`)
    : t(`Teori: potongan Ritter melalui ${cut}, ΣM terhadap O (${fmt(rt.O!.x, 2)}; ${fmt(rt.O!.y, 2)}) m: N = M_O / lengan. Garis lurus antar simpul panel.`, `Theory: Ritter section through ${cut}, ΣM about O (${fmt(rt.O!.x, 2)}; ${fmt(rt.O!.y, 2)}) m: N = M_O / arm. Straight line between panel joints.`)
}

// ---------- catatan ----------

function Notes({ setup, p }: { setup: Setup; p: Params }) {
  const concept: React.ReactNode[] = [
    <>
      <b>{t('Garis pengaruh', 'Influence line')}</b>{t(' (influence line) menunjukkan nilai ', ' shows the value of ')}<i>{t('satu', 'one')}</i>{t(' respons di ', ' response at ')}<i>{t('satu', 'one')}</i>{t(' titik tetap (reaksi, V atau M di potongan, gaya satu batang) ketika beban satuan 1 kN berpindah sepanjang struktur. Berbeda dengan diagram M, yang menunjukkan momen di ', ' fixed point (reaction, V or M at a section, force in one member) as a 1 kN unit load moves along the structure. Unlike the M diagram, which shows the moment at ')}<i>{t(' semua', 'all')}</i>{t(' titik untuk beban yang diam.', ' points for a stationary load.')}
    </>,
    <>
      <b>{t('Superposisi:', 'Superposition:')}</b>{t(' efek beban apa pun = ', ' the effect of any load = ')}<code>Σ Pᵢ·η(xᵢ)</code>{t(' untuk beban terpusat dan ', ' for concentrated loads and ')}<code>q·∫η dx</code>{t(' untuk beban merata. Karena itu cukup satu garis pengaruh untuk mencari posisi kendaraan paling menentukan.', ' for uniform loads. Hence a single influence line is enough to find the governing vehicle position.')}
    </>,
    <>
      <b>{t('Prinsip Müller–Breslau:', 'Müller–Breslau principle:')}</b>{t(' garis pengaruh sebuah gaya = bentuk lendutan struktur bila gaya itu dilepas (sendi untuk M, geseran untuk V, tumpuan dilepas untuk R) dan diberi perpindahan satuan. Struktur statis tertentu → mekanisme kaku → garis lurus; statis tak tentu → lendutan elastis → garis lengkung.', ' the influence line of a force = the deflected shape of the structure when that force is released (a hinge for M, a sliding joint for V, a removed support for R) and given a unit displacement. Statically determinate structure → rigid mechanism → straight lines; statically indeterminate → elastic deflection → curved line.')}
    </>,
  ]
  const tryThis: React.ReactNode[] = []
  if (setup === 'sederhana') {
    tryThis.push(t(`Pilih M dan geser potongan: ordinat maksimum selalu di bawah potongan = a·b/L. Di tengah bentang: L/4 = ${fmt(p.L / 4, 2)} m.`, `Select M and move the section: the maximum ordinate is always under the section = a·b/L. At midspan: L/4 = ${fmt(p.L / 4, 2)} m.`))
    tryThis.push(t('Pilih V: ada loncatan sebesar 1 tepat di potongan — sisi kiri −a/L, sisi kanan +b/L. Mengapa tingginya selalu 1?', 'Select V: there is a jump of 1 right at the section — left side −a/L, right side +b/L. Why is the jump always 1?'))
    tryThis.push(t('Beri kantilever c₂: garis pengaruh R_B memanjang melewati 1, R_A menjadi negatif — beban di ujung kantilever mengangkat tumpuan A.', 'Add cantilever c₂: the R_B influence line extends beyond 1, R_A becomes negative — a load at the cantilever tip lifts support A.'))
    tryThis.push(t('Aktifkan Müller–Breslau: balok berputar kaku sebagai mekanisme, bentuknya persis garis pengaruh.', 'Enable Müller–Breslau: the beam rotates rigidly as a mechanism, and its shape is exactly the influence line.'))
  } else if (setup === 'menerus') {
    tryThis.push(t('Pilih R_B (tumpuan tengah): kurva melengkung dan beban di tengah bentang 1 memberi 11/16 bila bentang sama — bukan 1/2.', 'Select R_B (middle support): the curve is curved and a load at midspan of span 1 gives 11/16 for equal spans — not 1/2.'))
    tryThis.push(t('Pindahkan potongan M ke tumpuan B: seluruh garis pengaruh negatif. Momen tumpuan selalu hogging untuk beban di mana saja.', 'Move the M section to support B: the whole influence line is negative. The support moment is always hogging for a load anywhere.'))
    tryThis.push(t('Potongan M di tengah bentang 1: bentang 2 memberi ordinat negatif — beban lajur maksimum hanya membebani bentang berselang (pola papan catur).', 'M section at midspan of span 1: span 2 gives negative ordinates — the maximum lane load loads only alternate spans (checkerboard pattern).'))
    tryThis.push(t('Bandingkan Truk T dengan beban lajur pada L besar: untuk bentang panjang beban merata lebih menentukan.', 'Compare the T-truck with the lane load at large L: for long spans the uniform load governs.'))
  } else {
    concept.push(
      <>
        <b>{t('Lantai di batang bawah:', 'Deck on the bottom chord:')}</b>{t(' kendaraan bertumpu pada gelagar memanjang yang meneruskan beban ke simpul panel. Karena itu garis pengaruh gaya batang lurus di antara dua simpul berurutan, dan patah hanya di simpul.', ' the vehicle rests on stringers that pass the load to the panel joints. Hence the member-force influence line is straight between two consecutive joints and kinks only at the joints.')}
      </>,
    )
    tryThis.push(t('Batang bawah (B) selalu tarik, batang atas (A) selalu tekan: bentuknya = garis pengaruh M di titik O dibagi h.', 'Bottom chord (B) is always in tension, top chord (A) always in compression: its shape = the influence line of M at point O divided by h.'))
    tryThis.push(t('Diagonal di dekat tengah bentang punya bagian positif dan negatif — bisa bergantian tarik dan tekan saat kendaraan lewat.', 'Diagonals near midspan have positive and negative parts — they can alternate between tension and compression as the vehicle passes.'))
    tryThis.push(t('Pratt: pilih batang tegak di samping tumpuan (V1). Garis pengaruhnya hanya sebuah segitiga di dua panel: batang penggantung.', 'Pratt: select the vertical next to the support (V1). Its influence line is only a triangle over two panels: a hanger.'))
    tryThis.push(t('Gandakan h: semua ordinat batang tepi menjadi setengahnya; diagonal juga turun karena sin θ membesar.', 'Double h: all chord ordinates halve; the diagonals also decrease because sin θ increases.'))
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
