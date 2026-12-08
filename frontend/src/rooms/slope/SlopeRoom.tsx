import { useEffect, useMemo, useRef, useState } from 'react'
import { fmt } from '../../lab/chart'
import { fitCanvas } from '../../lab/draw'
import { Segmented, Slider } from '../../ui/controls'
import { clampParams, parseQuery, RANGES, slopeOf, TABS, toQuery, type Params, type Tab } from './model'
import { analyze, circleOf, search } from './slope'
import { drawChart, drawStage, sweepXc } from './stage'
import { t } from '../../i18n'

export default function SlopeRoom({ query, onQuery }: { query: string; onQuery: (q: string) => void }) {
  const init = useMemo(() => parseQuery(query), []) // eslint-disable-line react-hooks/exhaustive-deps
  const [tab, setTab] = useState<Tab>(init.tab)
  const [p, setP] = useState<Params>(init.p)
  const stageRef = useRef<HTMLCanvasElement>(null)
  const plotRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => onQuery(toQuery({ tab, p })), [tab, p]) // eslint-disable-line react-hooks/exhaustive-deps

  const s = useMemo(() => slopeOf(p), [p.H, p.beta, p.c, p.phi, p.gam, p.ru, p.kh]) // eslint-disable-line react-hooks/exhaustive-deps
  const r = useMemo(() => analyze(s, circleOf(p.xc, p.yc, p.Df), 40), [s, p.xc, p.yc, p.Df])
  const sr = useMemo(() => (tab === 'kritis' ? search(s, p.Df) : null), [tab, s, p.Df])
  const crit = useMemo(() => (sr?.best ? analyze(s, circleOf(sr.best.xc, sr.best.yc, p.Df), 40) : null), [sr, s, p.Df])
  const sweeps = useMemo(() => {
    if (tab === 'sensitivitas') {
      const circ = circleOf(p.xc, p.yc, p.Df)
      const run = (o: Partial<typeof s>): [number, number] => {
        const a = analyze({ ...s, ...o }, circ, 30)
        return [a.fs, a.fsB]
      }
      return {
        ru: Array.from({ length: 26 }, (_, k): [number, number, number] => [k * 0.02, ...run({ ru: k * 0.02 })]),
        kh: Array.from({ length: 31 }, (_, k): [number, number, number] => [k * 0.01, ...run({ kh: k * 0.01 })]),
        xc: [] as [number, number][],
      }
    }
    return { ru: [], kh: [], xc: tab === 'lingkaran' ? sweepXc(s, p) : [] }
  }, [tab, s, p.xc, p.yc, p.Df]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const draw = () => {
      const sc = stageRef.current
      const pc = plotRef.current
      if (!sc || !pc) return
      const sg = fitCanvas(sc)
      const pg = fitCanvas(pc)
      const inp = { tab, p, s, r, sr, crit, sweepRu: sweeps.ru, sweepKh: sweeps.kh, sweepXc: sweeps.xc }
      drawStage(sg.ctx, sg.w, sg.h, inp)
      drawChart(pg.ctx, pg.w, pg.h, inp)
    }
    draw()
    const ro = new ResizeObserver(draw)
    if (stageRef.current) ro.observe(stageRef.current)
    return () => ro.disconnect()
  })

  const set = (key: keyof Params) => (v: number) => setP((o) => clampParams({ ...o, [key]: v }))
  const sl = (key: keyof Params, label: string, symbol: string, unit: string, hint?: string) => (
    <Slider label={label} symbol={symbol} unit={unit} value={p[key]} {...RANGES[key]} onChange={set(key)} hint={hint} />
  )
  const best = sr?.best
  const state = (v: number) => (!Number.isFinite(v) ? '—' : v < 1 ? t('tidak stabil', 'unstable') : v < 1.3 ? t('kritis', 'critical') : v < 1.5 ? t('cukup', 'marginal') : t('aman', 'safe'))

  return (
    <div className="room">
      <div className="room-bar">
        <a href="#/" className="crumb">
          ← Lobby
        </a>
        <span className="crumb-path">
          {t('Zone Tanah', 'Zone Soil')} › <b>Room Slope</b>
        </span>
        <Segmented value={tab} options={TABS.map((x) => ({ id: x.id, label: x.label, title: x.hint }))} onChange={setTab} />
        <button className="btn ghost sm" onClick={() => navigator.clipboard?.writeText(location.href)} title={t('Salin tautan eksperimen ini (parameter tersimpan di URL)', 'Copy the link to this experiment (parameters are stored in the URL)')}>
          {t('Salin tautan', 'Copy link')}
        </button>
      </div>

      <div className="room-grid">
        <section className="stage-col">
          <div className="card stage-card">
            <canvas ref={stageRef} className="stage" style={{ height: 480 }} />
            <div className="stage-tip wide-only">
              {tab === 'kritis'
                ? t('Setiap petak peta adalah satu pusat lingkaran; titik hitam FS minimum. Lingkaran kritis digambar merah.', 'Each map cell is one circle center; the black dot is the minimum FS. The critical circle is drawn in red.')
                : t('Geser pusat O dan kedalaman Df: massa tanah di atas busur dibagi irisan vertikal; FS = momen tahanan / momen penggerak.', 'Move the center O and the depth Df: the soil mass above the arc is divided into vertical slices; FS = resisting moment / driving moment.')}
            </div>
          </div>
          <div className="card plot-card">
            <div className="plot-head">
              <b>{tab === 'lingkaran' ? t('Gaya per irisan dan FS terhadap posisi pusat', 'Force per slice and FS versus center position') : tab === 'kritis' ? t('Peta FS Bishop pada grid pusat lingkaran', 'Bishop FS map over the circle-center grid') : t('Sensitivitas FS terhadap tekanan pori dan gempa', 'FS sensitivity to pore pressure and earthquake')}</b>
              <span style={{ color: 'var(--mute)', fontSize: 13 }}>{t('FS = Σ tahanan / Σ W sinα', 'FS = Σ resistance / Σ W sinα')}</span>
            </div>
            <canvas ref={plotRef} className="plot" style={{ height: tab === 'kritis' ? 300 : 270 }} />
          </div>
        </section>

        <aside className="side-col">
          <div className="card">
            <h3>{t('Lereng dan tanah', 'Slope and soil')}</h3>
            {sl('H', t('Tinggi lereng', 'Slope height'), 'H', 'm')}
            {sl('beta', t('Sudut lereng', 'Slope angle'), 'β', '°')}
            {sl('c', t('Kohesi efektif', 'Effective cohesion'), "c′", 'kPa')}
            {sl('phi', t('Sudut geser', 'Friction angle'), "φ′", '°')}
            {sl('gam', t('Berat isi', 'Unit weight'), 'γ', 'kN/m³')}
            {sl('ru', t('Rasio tekanan pori', 'Pore pressure ratio'), 'ru', '', t('u = ru · γ · h irisan', 'u = ru · γ · h of slice'))}
            {sl('kh', t('Koefisien gempa horizontal', 'Horizontal seismic coefficient'), 'kh', '', t('pseudo-statik', 'pseudo-static'))}
          </div>
          <div className="card">
            <h3>{t('Lingkaran gelincir', 'Slip circle')}</h3>
            {sl('xc', t('Pusat x', 'Center x'), 'xc', 'm')}
            {sl('yc', t('Pusat y (di atas kaki)', 'Center y (above toe)'), 'yc', 'm')}
            {sl('Df', t('Kedalaman dasar busur', 'Arc base depth'), 'Df', 'm', t('busur menyinggung garis y = −Df', 'arc is tangent to the line y = −Df'))}
            {tab === 'kritis' && best && (
              <button className="btn sm primary" onClick={() => setP((o) => clampParams({ ...o, xc: best.xc, yc: best.yc }))}>
                {t('Pakai pusat kritis', 'Use critical center')}
              </button>
            )}
          </div>
          <div className="card">
            <h3>{t('Hasil', 'Results')}</h3>
            <table className="readout">
              <tbody>
                <tr><th>FS Bishop</th><td><b>{r.ok ? fmt(r.fsB, 2) : '—'}</b> <small>{state(r.fsB)}</small></td></tr>
                <tr><th>FS Fellenius</th><td>{r.ok ? fmt(r.fs, 2) : '—'}</td></tr>
                <tr><th>{t('Panjang busur', 'Arc length')}</th><td>{r.ok ? fmt(r.arc, 1) : '—'} <small>m</small></td></tr>
                <tr><th>{t('Jumlah irisan', 'Number of slices')}</th><td>{r.slices.length}</td></tr>
                {best && <tr><th>{t('FS minimum grid', 'Grid minimum FS')}</th><td>{fmt(best.fs, 2)} <small>{t('di', 'at')} ({fmt(best.xc, 1)}; {fmt(best.yc, 1)})</small></td></tr>}
              </tbody>
            </table>
            <small className="slider-hint" style={{ marginTop: 6 }}>
              {t('Fellenius mengabaikan gaya antar-irisan (lebih konservatif); Bishop sederhana memenuhi kesetimbangan momen. FS ≥ 1,5 (statis), ≥ 1,1 (gempa) umum dipakai.', 'Fellenius ignores inter-slice forces (more conservative); simplified Bishop satisfies moment equilibrium. FS ≥ 1.5 (static) and ≥ 1.1 (seismic) are commonly used.')}
            </small>
          </div>
        </aside>
      </div>

      <div className="notes">
        <div className="card">
          <h3>{t('Catatan konsep', 'Concept notes')}</h3>
          <ul>
            <li>{t('Keruntuhan lereng dimodelkan sebagai rotasi massa tanah pada permukaan lingkaran; massa dibagi irisan vertikal.', 'Slope failure is modeled as rotation of a soil mass on a circular surface; the mass is divided into vertical slices.')}</li>
            <li>{t('Fellenius: FS = Σ[c′l + (W cosα − u l) tanφ′] / Σ W sinα. Bishop sederhana: tahanan dibagi mα = cosα(1 + tanα tanφ′/FS), dipecahkan iteratif.', 'Fellenius: FS = Σ[c′l + (W cosα − u l) tanφ′] / Σ W sinα. Simplified Bishop: resistance is divided by mα = cosα(1 + tanα tanφ′/FS), solved iteratively.')}</li>
            <li>{t('Tekanan pori (ru) mengurangi tegangan normal efektif dan FS; gempa pseudo-statik menambah momen penggerak khW.', 'Pore pressure (ru) reduces effective normal stress and FS; pseudo-static earthquake loading adds a driving moment khW.')}</li>
            <li>{t('Lingkaran kritis adalah yang FS-nya terkecil: dicari dengan memindai pusat lingkaran di grid.', 'The critical circle is the one with the smallest FS: found by scanning circle centers over a grid.')}</li>
          </ul>
        </div>
        <div className="card">
          <h3>{t('Coba ini', 'Try this')}</h3>
          <ol>
            <li>{t('Naikkan ru dari 0 ke 0,4: FS turun tajam; kenali bahaya muka air tinggi setelah hujan.', 'Raise ru from 0 to 0.4: FS drops sharply; note the danger of a high water table after rain.')}</li>
            <li>{t('Pilih tab Lingkaran Kritis dan klik Pakai pusat kritis: lingkaran itu paling lemah.', 'Choose the Critical Circle tab and click Use critical center: that circle is the weakest.')}</li>
            <li>{t('Atur φ′ = 0 (lempung jenuh tak terdrainase): FS hanya bergantung pada c dan kedalaman busur.', 'Set φ′ = 0 (saturated undrained clay): FS depends only on c and the arc depth.')}</li>
            <li>{t('Beri kh = 0,15: bandingkan penurunan FS dengan kurva di tab Sensitivitas.', 'Set kh = 0.15: compare the drop in FS with the curve in the Sensitivity tab.')}</li>
          </ol>
        </div>
      </div>
    </div>
  )
}
