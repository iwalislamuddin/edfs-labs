import { useEffect, useMemo, useRef, useState } from 'react'
import { fitCanvas } from '../../lab/draw'
import { analyze, sampleAt, type FrameResult } from '../../lab/frame2d'
import { Check, Segmented, Slider } from '../../ui/controls'
import { bounds, build, clampParams, defaults, parseQuery, ranges, SETUPS, toQuery, TRUSS_TYPES, type Built, type Params, type Setup } from './model'
import { drawStage, fmt, hitHandle, hitMember, targetView, type Diagram, type Hover, type Layout, type View } from './stage'
import { cantilever, continuous2, portalHingedH, simpleBeam, trussChord } from './theory'
import { t } from '../../i18n'

const DIAGRAMS: { id: Diagram; label: string; title: string }[] = [
  { id: 'def', label: t('Lendutan', 'Deflection'), title: t('Bentuk lendutan (diperbesar)', 'Deflected shape (magnified)') },
  { id: 'N', label: 'N', title: t('Gaya aksial', 'Axial force') },
  { id: 'V', label: 'V', title: t('Gaya geser', 'Shear force') },
  { id: 'M', label: 'M', title: t('Momen lentur', 'Bending moment') },
]

const segOf = (s: Setup) => (s === 'portal' || s === 'gable' ? 12 : 24)

function solve(setup: Setup, p: Params): { built: Built; res: FrameResult } {
  const built = build(setup, p)
  return { built, res: analyze(built.frame, segOf(setup)) }
}

export default function StructureRoom({ query, onQuery }: { query: string; onQuery: (q: string) => void }) {
  const init = useMemo(() => parseQuery(query), []) // eslint-disable-line react-hooks/exhaustive-deps
  const [setup, setSetup] = useState<Setup>(init.setup)
  const [p, setP] = useState<Params>(init.params)
  const [diagram, setDiagram] = useState<Diagram>(init.setup === 'truss' ? 'N' : 'M')
  const [show, setShow] = useState({ reactions: true, values: true, loads: true })
  const [hover, setHover] = useState<Hover | null>(null)
  const [grabbing, setGrabbing] = useState(false)

  const { built, res } = useMemo(() => solve(setup, p), [setup, p])
  const rg = ranges(setup, p)

  useEffect(() => onQuery(toQuery(setup, p)), [setup, p]) // eslint-disable-line react-hooks/exhaustive-deps

  const live = useRef({ setup, p, built, res, diagram, show, hover })
  live.current = { setup, p, built, res, diagram, show, hover }
  const stageRef = useRef<HTMLCanvasElement>(null)
  const layout = useRef<Layout | null>(null)
  const view = useRef<View | null>(null)
  const drag = useRef(false)

  // gambar ulang tiap frame (murah: hasil analisis sudah di-memo); skala panggung dihaluskan saat geometri berubah
  useEffect(() => {
    let raf = 0
    const frame = () => {
      const L = live.current
      const c = stageRef.current
      if (c) {
        const { w, h, ctx } = fitCanvas(c)
        const tv = targetView(L.setup, L.p, w, h)
        const v = view.current
        const k = drag.current ? 1 : 0.18
        view.current = v ? { s: v.s + (tv.s - v.s) * k, ox: v.ox + (tv.ox - v.ox) * k, oy: v.oy + (tv.oy - v.oy) * k } : tv
        layout.current = drawStage(ctx, w, h, view.current, {
          setup: L.setup,
          p: L.p,
          built: L.built,
          res: L.res,
          diagram: L.diagram,
          reactions: L.show.reactions,
          values: L.show.values,
          loads: L.show.loads,
          hover: L.hover,
        })
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [])

  const changeSetup = (s: Setup) => {
    setSetup(s)
    setP(defaults(s))
    setHover(null)
    setDiagram(s === 'truss' ? 'N' : 'M')
    view.current = null
  }
  const set = (key: keyof Params) => (val: number) => setP((old) => clampParams(setup, { ...old, [key]: val }))

  // ---- pointer ----
  const local = (e: React.PointerEvent) => {
    const r = (e.target as HTMLCanvasElement).getBoundingClientRect()
    return [e.clientX - r.left, e.clientY - r.top] as const
  }
  const aFromX = (x: number) => {
    const l = layout.current
    const tr = live.current.built.track
    if (!l || !tr) return 0
    return (x - l.view.ox) / l.view.s - tr.x0
  }
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const l = layout.current
    if (!l) return
    const [x, y] = local(e)
    if (!hitHandle(l, x, y)) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = true
    setGrabbing(true)
  }
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const l = layout.current
    if (!l) return
    const [x, y] = local(e)
    if (drag.current) {
      const a = aFromX(x)
      setP((old) => {
        const n = clampParams(live.current.setup, { ...old, a: Math.round(a * 20) / 20 })
        return n.a === old.a ? old : n
      })
      return
    }
    const onHandle = hitHandle(l, x, y)
    e.currentTarget.style.cursor = onHandle ? 'grab' : 'default'
    const hv = onHandle ? null : hitMember(l, live.current.built, live.current.res, x, y)
    setHover((old) => (old?.member === hv?.member && old?.s === hv?.s ? old : hv))
  }
  const onUp = () => {
    if (!drag.current) return
    drag.current = false
    setGrabbing(false)
  }

  const hv = hover && res.members[hover.member] ? { name: built.names[hover.member], st: sampleAt(res.members[hover.member], hover.s) } : null
  const beam = setup === 'sederhana' || setup === 'kantilever' || setup === 'menerus'
  const hasP = setup !== 'gable'

  return (
    <div className="room">
      <div className="room-bar">
        <a href="#/" className="crumb">
          {t('← Lobby', '← Lobby')}
        </a>
        <span className="crumb-path">
          {t('Zone Statika & Struktur', 'Zone Statics & Structures')} › <b>Room Structure Model</b>
        </span>
        <Segmented value={setup} options={SETUPS.map((s) => ({ id: s.id, label: s.label, title: s.hint }))} onChange={changeSetup} />
        <button
          className="btn ghost sm"
          onClick={() => navigator.clipboard?.writeText(location.href)}
          title={t('Salin tautan eksperimen ini (parameter tersimpan di URL)', 'Copy a link to this experiment (parameters are stored in the URL)')}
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
              onPointerLeave={() => !drag.current && setHover(null)}
            />
            <div className="stage-tip">
              {hasP && p.P > 0
                ? setup === 'truss'
                  ? t('Geser beban P (oranye) ke simpul lain · arahkan kursor ke batang untuk membaca nilainya.', 'Drag load P (orange) to another joint · hover over a member to read its value.')
                  : t('Geser beban P (oranye) di sepanjang batang · arahkan kursor ke batang untuk membaca N, V, M, δ.', 'Drag load P (orange) along the member · hover over a member to read N, V, M, δ.')
                : t('Arahkan kursor ke batang untuk membaca N, V, M, δ di titik itu.', 'Hover over a member to read N, V, M, δ at that point.')}
            </div>
            <div className="stage-live">
              {hv ? (
                <>
                  <b style={{ color: 'var(--ink)' }}>{hv.name}</b>
                  <span>s = {hv.st.s.toFixed(2)} m</span>
                  <span>N = {fmt(hv.st.N)} kN</span>
                  {setup !== 'truss' && (
                    <>
                      <span>V = {fmt(hv.st.V)} kN</span>
                      <span>M = {fmt(hv.st.M)} kN·m</span>
                    </>
                  )}
                  <span>δ = {fmt(Math.hypot(hv.st.ux, hv.st.uy) * 1000)} mm</span>
                </>
              ) : (
                <span>δmax = {fmt(res.maxDisp * 1000)} mm</span>
              )}
            </div>
          </div>
          <div className="card">
            <div className="plot-head">
              <b>{t('Tampilkan', 'Show')}</b>
              <div className="plot-opts">
                <Check label={t('Beban', 'Loads')} checked={show.loads} onChange={(v) => setShow({ ...show, loads: v })} />
                <Check label={t('Reaksi', 'Reactions')} checked={show.reactions} onChange={(v) => setShow({ ...show, reactions: v })} />
                <Check label={t('Nilai', 'Values')} checked={show.values} onChange={(v) => setShow({ ...show, values: v })} />
              </div>
            </div>
            <Segmented value={diagram} options={DIAGRAMS} onChange={setDiagram} />
          </div>
        </section>

        <aside className="side-col">
          <div className="card">
            <h3>{t('Geometri & material', 'Geometry & material')}</h3>
            {setup === 'menerus' ? (
              <>
                <Slider label={t('Bentang 1', 'Span 1')} symbol="L₁" unit="m" value={p.L} {...rg.L} onChange={set('L')} />
                <Slider label={t('Bentang 2', 'Span 2')} symbol="L₂" unit="m" value={p.L2} {...rg.L2} onChange={set('L2')} />
              </>
            ) : (
              <Slider label={t('Bentang', 'Span')} symbol="L" unit="m" value={p.L} {...rg.L} onChange={set('L')} />
            )}
            {(setup === 'portal' || setup === 'gable' || setup === 'truss') && (
              <Slider label={setup === 'truss' ? t('Tinggi rangka', 'Truss depth') : t('Tinggi kolom', 'Column height')} symbol="h" unit="m" value={p.h} {...rg.h} onChange={set('h')} />
            )}
            {setup === 'gable' && <Slider label={t('Tinggi puncak atap', 'Roof rise')} symbol="f" unit="m" value={p.f} {...rg.f} onChange={set('f')} />}
            {setup === 'truss' ? (
              <>
                <div style={{ marginBottom: 12 }}>
                  <Segmented
                    value={String(Math.round(p.tp))}
                    options={TRUSS_TYPES.map((ty, i) => ({ id: String(i), label: ty }))}
                    onChange={(v) => set('tp')(Number(v))}
                  />
                </div>
                <Slider label={t('Jumlah panel', 'Number of panels')} symbol="n" unit={t('panel', 'panels')} value={p.n} {...rg.n} onChange={set('n')} />
                <Slider label={t('Kekakuan aksial', 'Axial stiffness')} symbol="EA" unit="kN" value={p.EA} {...rg.EA} onChange={set('EA')} hint={t('baja, A = 1000 mm² → EA = 200 000 kN', 'steel, A = 1000 mm² → EA = 200,000 kN')} />
              </>
            ) : (
              <Slider
                label={t('Kekakuan lentur', 'Flexural stiffness')}
                symbol="EI"
                unit="kN·m²"
                value={p.EI}
                {...rg.EI}
                onChange={set('EI')}
                hint={t('WF 200·100: E = 200 GPa, I = 1840 cm⁴ → EI ≈ 3 680 kN·m²', 'WF 200·100: E = 200 GPa, I = 1840 cm⁴ → EI ≈ 3,680 kN·m²')}
              />
            )}
            {(setup === 'portal' || setup === 'gable') && (
              <>
                <Slider label={setup === 'gable' ? t('Rasio I kasau / I kolom', 'Rafter / column I ratio') : t('Rasio I balok / I kolom', 'Beam / column I ratio')} symbol="r" unit="" value={p.r} {...rg.r} onChange={set('r')} />
                <div className="btn-row" style={{ marginTop: 0 }}>
                  <span style={{ fontSize: 14 }}>{t('Tumpuan dasar', 'Base support')}</span>
                  <Segmented
                    value={p.bj ? 'jepit' : 'sendi'}
                    options={[
                      { id: 'jepit', label: t('Jepit', 'Fixed') },
                      { id: 'sendi', label: t('Sendi', 'Pinned') },
                    ]}
                    onChange={(v) => set('bj')(v === 'jepit' ? 1 : 0)}
                  />
                </div>
              </>
            )}
          </div>

          <div className="card">
            <h3>{t('Beban', 'Loads')}</h3>
            {hasP && (
              <>
                <Slider label={t('Beban terpusat', 'Point load')} symbol="P" unit="kN" value={p.P} {...rg.P} onChange={set('P')} />
                <Slider
                  label={setup === 'truss' ? t('Posisi P (simpul bawah)', 'Position of P (bottom joint)') : t('Posisi P dari kiri', 'Position of P from left')}
                  symbol="a"
                  unit="m"
                  value={p.a}
                  {...rg.a}
                  onChange={set('a')}
                />
              </>
            )}
            {setup === 'truss' ? (
              <Slider label={t('Beban tiap simpul bawah', 'Load at each bottom joint')} symbol="w" unit="kN" value={p.w} {...rg.w} onChange={set('w')} />
            ) : (
              <Slider
                label={setup === 'gable' ? t('Beban merata atap', 'Roof distributed load') : setup === 'portal' ? t('Beban merata balok', 'Beam distributed load') : t('Beban merata', 'Distributed load')}
                symbol="q"
                unit="kN/m"
                value={p.q}
                {...rg.q}
                onChange={set('q')}
              />
            )}
            {(setup === 'portal' || setup === 'gable') && (
              <Slider label={t('Beban lateral (angin/gempa)', 'Lateral load (wind/earthquake)')} symbol="W" unit="kN" value={p.W} {...rg.W} onChange={set('W')} />
            )}
            <div className="btn-row">
              {hasP && (
                <button className="btn ghost sm" onClick={() => set('a')(trackLen(setup, p) / 2)}>
                  {t('P di tengah', 'P at midspan')}
                </button>
              )}
              {setup === 'menerus' && (
                <button className="btn ghost sm" onClick={() => set('a')(p.L / 2)}>
                  {t('P di tengah bentang 1', 'P at midspan of span 1')}
                </button>
              )}
              <button className="btn ghost sm" onClick={() => setP(defaults(setup))}>
                {t('Bawaan', 'Default')}
              </button>
            </div>
          </div>

          <div className="card">
            <h3>{t('Teori vs matriks kekakuan', 'Theory vs stiffness matrix')}</h3>
            <TheoryTable setup={setup} p={p} built={built} res={res} />
          </div>

          <div className="card">
            <h3>{t('Gaya batang', 'Member forces')}</h3>
            <MemberTable setup={setup} built={built} res={res} />
          </div>
        </aside>
      </div>

      <Notes setup={setup} p={p} beam={beam} />
    </div>
  )
}

const trackLen = (s: Setup, p: Params) => bounds(s, p).x1

// ---------- tabel ----------

function TheoryTable({ setup, p, built, res }: { setup: Setup; p: Params; built: Built; res: FrameResult }) {
  if (!res.ok) return <p style={{ fontSize: 14, color: 'var(--mute)' }}>{t('Struktur labil — tidak ada solusi statik.', 'Unstable structure — no static solution.')}</p>
  const R = res.reactions
  const m0 = res.members[0]
  const rows: [string, number | null, number, string][] = [] // label, teori, matriks, satuan
  const allM = res.members.flatMap((m) => m.stations.map((s) => s.M))
  const span = setup === 'menerus' ? Math.max(p.L, p.L2) : p.L // bentang terpanjang

  if (setup === 'sederhana') {
    const th = simpleBeam(p.L, p.P, p.a, p.q, p.EI)
    rows.push([t('Reaksi R_A', 'Reaction R_A'), th.RA, R[0].ry, 'kN'])
    rows.push([t('Reaksi R_B', 'Reaction R_B'), th.RB, R[1].ry, 'kN'])
    rows.push([t(`M maks (x = ${th.xMax.toFixed(2)} m)`, `M max (x = ${th.xMax.toFixed(2)} m)`), th.Mmax, Math.max(...allM), 'kN·m'])
    rows.push([t('δ di tengah bentang', 'δ at midspan'), th.dMid * 1000, -sampleAt(m0, p.L / 2).uy * 1000, 'mm'])
  } else if (setup === 'kantilever') {
    const th = cantilever(p.L, p.P, p.a, p.q, p.EI)
    rows.push([t('Reaksi vertikal R', 'Vertical reaction R'), th.R, R[0].ry, 'kN'])
    rows.push([t('Momen jepit M_A', 'Fixed-end moment M_A'), th.MA, m0.stations[0].M, 'kN·m'])
    rows.push([t('δ di ujung bebas', 'δ at free end'), th.dTip * 1000, -m0.stations[m0.stations.length - 1].uy * 1000, 'mm'])
  } else if (setup === 'menerus') {
    const th = continuous2(p.L, p.L2, p.P, p.a, p.q)
    rows.push([t('Momen tumpuan tengah M_B', 'Interior support moment M_B'), th.MB, m0.stations[m0.stations.length - 1].M, 'kN·m'])
    rows.push([t('Reaksi R_A', 'Reaction R_A'), th.RA, R[0].ry, 'kN'])
    rows.push([t('Reaksi R_B (tengah)', 'Reaction R_B (middle)'), th.RB, R[1].ry, 'kN'])
    rows.push([t('Reaksi R_C', 'Reaction R_C'), th.RC, R[2].ry, 'kN'])
  } else if (setup === 'portal' || setup === 'gable') {
    const loadV = p.q * p.L + (setup === 'portal' ? p.P : 0)
    rows.push([t('Σ reaksi vertikal = Σ beban', 'Σ vertical reactions = Σ loads'), loadV, R.reduce((a, r) => a + r.ry, 0), 'kN'])
    rows.push([t('Σ reaksi horizontal = −W', 'Σ horizontal reactions = −W'), -p.W, R.reduce((a, r) => a + r.rx, 0), 'kN'])
    if (setup === 'portal' && !p.bj && p.W === 0) {
      rows.push([t('H tumpuan (dua sendi)', 'Support H (two hinges)'), portalHingedH(p.L, p.h, p.q, p.P, p.a, p.r), R[0].rx, 'kN'])
    }
    rows.push([t('M maks positif', 'M max positive'), null, Math.max(...allM), 'kN·m'])
    rows.push([t('M maks negatif', 'M max negative'), null, Math.min(...allM), 'kN·m'])
  } else {
    const th = trussChord(p)
    rows.push([t('Reaksi R_A', 'Reaction R_A'), th.RA, R[0].ry, 'kN'])
    rows.push([t('Reaksi R_B', 'Reaction R_B'), th.RB, R[1].ry, 'kN'])
    rows.push([t(`Batang ${built.names[built.focus]} (Ritter, M/h)`, `Member ${built.names[built.focus]} (Ritter, M/h)`), th.F, res.members[built.focus].stations[0].N, 'kN'])
  }
  const dMax = res.maxDisp * 1000
  return (
    <>
      <table className="readout">
        <thead>
          <tr>
            <th />
            <th>{t('Teori', 'Theory')}</th>
            <th>{t('Matriks', 'Matrix')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([lab, t, m, u]) => (
            <tr key={lab}>
              <th>{lab}</th>
              <td>{t === null ? '—' : `${fmt(t)}`}</td>
              <td>
                {fmt(m)} <small>{u}</small>
              </td>
            </tr>
          ))}
          <tr>
            <th>{t('Lendutan maks δ', 'Max deflection δ')}</th>
            <td>—</td>
            <td>
              {fmt(dMax)} <small>mm</small>
            </td>
          </tr>
          <tr>
            <th>{t('Rasio L/δ', 'Ratio L/δ')}</th>
            <td>
              <small>{t('batas umum L/240 – L/360', 'typical limit L/240 – L/360')}</small>
            </td>
            <td>{dMax > 1e-9 ? `L/${Math.round((span * 1000) / dMax)}` : '—'}</td>
          </tr>
        </tbody>
      </table>
      {setup === 'portal' && !p.bj && p.W !== 0 && (
        <small className="slider-hint" style={{ marginTop: 6 }}>
          {t('Rumus H dua sendi ditampilkan bila W = 0.', 'The two-hinge H formula is shown when W = 0.')}
        </small>
      )}
      {setup === 'portal' && !p.bj && p.W === 0 && (
        <small className="slider-hint" style={{ marginTop: 6 }}>
          {t('Rumus mengabaikan deformasi aksial, karena itu selisihnya kecil.', 'The formula neglects axial deformation, hence the small difference.')}
        </small>
      )}
    </>
  )
}

function MemberTable({ setup, built, res }: { setup: Setup; built: Built; res: FrameResult }) {
  if (!res.ok) return null
  const truss = setup === 'truss'
  return (
    <div style={{ maxHeight: 260, overflowY: 'auto' }}>
      <table className="readout">
        <thead>
          <tr>
            <th>{t('Batang', 'Member')}</th>
            <th>N {truss ? '' : t('ujung', 'end')}</th>
            {truss ? <th /> : <th>{t('M min / maks', 'M min / max')}</th>}
          </tr>
        </thead>
        <tbody>
          {res.members.map((mr, i) => {
            const st = mr.stations
            const N0 = st[0].N
            const N1 = st[st.length - 1].N
            const Ms = st.map((s) => s.M)
            return (
              <tr key={i}>
                <th>{built.names[i]}</th>
                <td>{truss || Math.abs(N0 - N1) < 1e-6 ? fmt(N0) : `${fmt(N0)} … ${fmt(N1)}`}</td>
                {truss ? (
                  <td>
                    <small>{Math.abs(N0) < 1e-6 ? t('nol', 'zero') : N0 > 0 ? t('tarik', 'tension') : t('tekan', 'compression')}</small>
                  </td>
                ) : (
                  <td>
                    {fmt(Math.min(...Ms))} / {fmt(Math.max(...Ms))}
                  </td>
                )}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

// ---------- catatan ----------

function Notes({ setup, p, beam }: { setup: Setup; p: Params; beam: boolean }) {
  const concept: React.ReactNode[] = []
  const tryThis: React.ReactNode[] = []
  concept.push(
    <>
      <b>{t('Metode kekakuan langsung:', 'Direct stiffness method:')}</b>{' '}
      {t('tiap batang punya matriks kekakuan 6×6 (EA/L, 12EI/L³, 6EI/L², 4EI/L, 2EI/L). Matriks dirakit menjadi', 'each member has a 6×6 stiffness matrix (EA/L, 12EI/L³, 6EI/L², 4EI/L, 2EI/L). The matrices are assembled into')} <code>K·D = F</code>
      {t(', tumpuan mengunci derajat kebebasan, lalu D (perpindahan) diselesaikan. Gaya dalam dan reaksi dihitung balik dari D — cara yang sama dipakai EDFS Matrix dan software struktur lain.', '; supports restrain degrees of freedom, then D (displacements) is solved. Internal forces and reactions are back-calculated from D — the same approach used by EDFS Matrix and other structural software.')}
    </>,
  )
  if (beam) {
    concept.push(
      <>
        <b>{t('Hubungan q–V–M:', 'q–V–M relationship:')}</b> <code>dV/dx = −q</code> {t('dan', 'and')} <code>dM/dx = V</code>.{' '}
        {t('Di bawah beban merata V linear dan M parabola; di bawah beban terpusat V meloncat sebesar P dan M membentuk sudut. M maksimum terjadi di titik V = 0.', 'Under a uniform load V is linear and M is parabolic; under a point load V jumps by P and M has a kink. Maximum M occurs where V = 0.')}
      </>,
    )
    concept.push(
      <>
        <b>{t('Lendutan:', 'Deflection:')}</b> <code>EI·v″ = −M</code>.{' '}
        {t('Lendutan sebanding dengan beban dan berbanding terbalik dengan EI — EI dua kali lipat, lendutan setengahnya, tetapi diagram M tidak berubah (balok statis tertentu).', 'Deflection is proportional to load and inversely proportional to EI — doubling EI halves the deflection, but the M diagram does not change (statically determinate beam).')}
      </>,
    )
  }
  if (setup === 'sederhana') {
    tryThis.push(t('Geser P dari tumpuan kiri ke kanan: R_A turun linear, R_B naik. Momen maks terbesar saat P di tengah: PL/4.', 'Move P from the left support to the right: R_A decreases linearly, R_B increases. The largest maximum moment occurs with P at midspan: PL/4.'))
    tryThis.push(t(`Set P = 0: momen maks = qL²/8 = ${fmt((p.q * p.L * p.L) / 8)} kN·m, lendutan 5qL⁴/384EI.`, `Set P = 0: maximum moment = qL²/8 = ${fmt((p.q * p.L * p.L) / 8)} kN·m, deflection 5qL⁴/384EI.`))
    tryThis.push(t('Gandakan L: momen akibat q menjadi 4×, lendutan 16× — bentang sangat menentukan.', 'Double L: the moment due to q becomes 4×, deflection 16× — span length is critical.'))
  } else if (setup === 'kantilever') {
    tryThis.push(t('Pindahkan P ke ujung: momen jepit = P·L, lendutan ujung PL³/3EI.', 'Move P to the tip: fixed-end moment = P·L, tip deflection PL³/3EI.'))
    tryThis.push(t('Perhatikan seluruh momen bernilai negatif (hogging): tulangan utama kantilever ada di sisi atas.', 'Note that all moments are negative (hogging): the main reinforcement of a cantilever is on the top side.'))
  } else if (setup === 'menerus') {
    concept.push(
      <>
        <b>{t('Statis tak tentu:', 'Statically indeterminate:')}</b>{' '}
        {t('3 reaksi vertikal, hanya 2 persamaan keseimbangan yang berguna. Persamaan tiga momen (Clapeyron) memberi M_B; hasilnya sama persis dengan metode kekakuan.', '3 vertical reactions but only 2 useful equilibrium equations. The three-moment equation (Clapeyron) gives M_B; the result is identical to the stiffness method.')}
      </>,
    )
    tryThis.push(t('Dua bentang sama, q penuh, P = 0: M_B = −qL²/8 dan reaksi tengah = 1,25·qL (bukan qL!).', 'Two equal spans, full q, P = 0: M_B = −qL²/8 and the middle reaction = 1.25·qL (not qL!).'))
    tryThis.push(t('Taruh P hanya di bentang 1: bentang 2 ikut melengkung ke atas dan R_C bisa negatif (tumpuan tertarik).', 'Place P on span 1 only: span 2 also curves upward and R_C can become negative (support in tension).'))
    tryThis.push(t('Ubah EI: lendutan berubah, M tidak — distribusi momen hanya ditentukan rasio kekakuan antarbatang (di sini EI seragam).', 'Change EI: deflection changes, M does not — moment distribution depends only on the stiffness ratio between members (here EI is uniform).'))
  } else if (setup === 'portal' || setup === 'gable') {
    concept.push(
      <>
        <b>{t('Kekakuan relatif menentukan momen:', 'Relative stiffness governs moments:')}</b>{' '}
        {t('pada struktur statis tak tentu, momen terbagi menurut kekakuan batang. Balok kaku (r besar) menahan lebih banyak momen lapangan; kolom kaku (r kecil) menjepit balok lebih kuat.', 'in a statically indeterminate structure, moments are shared according to member stiffness. A stiff beam (large r) carries more span moment; stiff columns (small r) restrain the beam more strongly.')}
      </>,
    )
    concept.push(
      <>
        <b>{t('Sendi vs jepit:', 'Pinned vs fixed:')}</b>{' '}
        {t('tumpuan sendi tidak menahan momen, sehingga portal lebih lentur terhadap beban lateral W dan momen kolom terbesar pindah ke sambungan balok–kolom.', 'a pinned support does not resist moment, so the frame is more flexible under lateral load W and the largest column moment shifts to the beam–column joint.')}
      </>,
    )
    if (setup === 'gable') {
      concept.push(
        <>
          <b>{t('Dorongan horizontal:', 'Horizontal thrust:')}</b>{' '}
          {t('kasau miring mendorong puncak kolom ke luar; tumpuan menahan dengan reaksi horizontal ke dalam. Makin landai atap (f kecil), makin besar dorongannya.', 'the inclined rafters push the column tops outward; the supports resist with inward horizontal reactions. The flatter the roof (small f), the larger the thrust.')}
        </>,
      )
      tryThis.push(t('Turunkan f ke 0 (atap datar) lalu naikkan ke 6 m: amati reaksi horizontal dan momen di puncak kolom.', 'Lower f to 0 (flat roof) then raise it to 6 m: observe the horizontal reaction and the moment at the column top.'))
    }
    tryThis.push(t('Ubah r dari 0,2 sampai 5 dan perhatikan momen di sambungan balok–kolom berpindah ke tengah bentang.', 'Vary r from 0.2 to 5 and watch the moment at the beam–column joint shift to midspan.'))
    tryThis.push(t('Ganti tumpuan jepit ↔ sendi dengan beban lateral W saja (q = 0): bandingkan lendutan dan momen dasar kolom.', 'Switch the support fixed ↔ pinned with lateral load W only (q = 0): compare the deflection and the column base moment.'))
    tryThis.push(t('Tampilkan N: di bawah beban gravitasi kolom tertekan; beban W menarik satu kolom dan menekan kolom lain.', 'Show N: under gravity load the columns are in compression; load W puts one column in tension and compresses the other.'))
  } else {
    concept.push(
      <>
        <b>{t('Rangka ideal:', 'Ideal truss:')}</b>{' '}
        {t('semua sambungan sendi dan beban hanya di simpul, sehingga tiap batang hanya memikul gaya aksial — tarik (biru) atau tekan (merah). Tebal garis sebanding dengan |N|.', 'all joints are pinned and loads act only at joints, so each member carries axial force only — tension (blue) or compression (red). Line thickness is proportional to |N|.')}
      </>,
    )
    concept.push(
      <>
        <b>{t('Metode potongan (Ritter):', 'Method of sections (Ritter):')}</b>{' '}
        {t('potong rangka melalui tiga batang, ambil momen terhadap titik pertemuan dua batang lainnya: gaya batang bawah = M/h, dengan M momen balok sederhana ekivalen.', 'cut the truss through three members and take moments about the intersection of the other two: bottom chord force = M/h, where M is the equivalent simple-beam moment.')}
      </>,
    )
    tryThis.push(t('Bandingkan Pratt dan Howe: diagonal Pratt tarik, diagonal Howe tekan. Mengapa Pratt populer untuk baja (batang tekan pendek)?', 'Compare Pratt and Howe: Pratt diagonals are in tension, Howe diagonals in compression. Why is Pratt popular for steel (short compression members)?'))
    tryThis.push(t('Gandakan tinggi h: gaya batang tepi menjadi setengahnya, lendutan jauh berkurang.', 'Double the depth h: chord forces halve and deflection drops considerably.'))
    tryThis.push(t('Pada Pratt, beban hanya di satu simpul: cari batang tegak yang gayanya nol, lalu jelaskan dengan keseimbangan simpul.', 'On a Pratt truss with load at a single joint: find the vertical members with zero force, then explain with joint equilibrium.'))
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
