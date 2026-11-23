import { useEffect, useMemo, useRef, useState } from 'react'
import { fmt } from '../../lab/chart'
import { fitCanvas } from '../../lab/draw'
import { Segmented, Slider } from '../../ui/controls'
import { clampParams, parseQuery, RANGES, slopeOf, TABS, toQuery, type Params, type Tab } from './model'
import { analyze, circleOf, search } from './slope'
import { drawChart, drawStage, sweepXc } from './stage'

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
  const state = (v: number) => (!Number.isFinite(v) ? '—' : v < 1 ? 'tidak stabil' : v < 1.3 ? 'kritis' : v < 1.5 ? 'cukup' : 'aman')

  return (
    <div className="room">
      <div className="room-bar">
        <a href="#/" className="crumb">
          ← Lobby
        </a>
        <span className="crumb-path">
          Zone Tanah › <b>Room Slope</b>
        </span>
        <Segmented value={tab} options={TABS.map((x) => ({ id: x.id, label: x.label, title: x.hint }))} onChange={setTab} />
        <button className="btn ghost sm" onClick={() => navigator.clipboard?.writeText(location.href)} title="Salin tautan eksperimen ini (parameter tersimpan di URL)">
          Salin tautan
        </button>
      </div>

      <div className="room-grid">
        <section className="stage-col">
          <div className="card stage-card">
            <canvas ref={stageRef} className="stage" style={{ height: 480 }} />
            <div className="stage-tip wide-only">
              {tab === 'kritis'
                ? 'Setiap petak peta adalah satu pusat lingkaran; titik hitam FS minimum. Lingkaran kritis digambar merah.'
                : 'Geser pusat O dan kedalaman Df: massa tanah di atas busur dibagi irisan vertikal; FS = momen tahanan / momen penggerak.'}
            </div>
          </div>
          <div className="card plot-card">
            <div className="plot-head">
              <b>{tab === 'lingkaran' ? 'Gaya per irisan dan FS terhadap posisi pusat' : tab === 'kritis' ? 'Peta FS Bishop pada grid pusat lingkaran' : 'Sensitivitas FS terhadap tekanan pori dan gempa'}</b>
              <span style={{ color: 'var(--mute)', fontSize: 13 }}>FS = Σ tahanan / Σ W sinα</span>
            </div>
            <canvas ref={plotRef} className="plot" style={{ height: tab === 'kritis' ? 300 : 270 }} />
          </div>
        </section>

        <aside className="side-col">
          <div className="card">
            <h3>Lereng dan tanah</h3>
            {sl('H', 'Tinggi lereng', 'H', 'm')}
            {sl('beta', 'Sudut lereng', 'β', '°')}
            {sl('c', 'Kohesi efektif', "c′", 'kPa')}
            {sl('phi', 'Sudut geser', "φ′", '°')}
            {sl('gam', 'Berat isi', 'γ', 'kN/m³')}
            {sl('ru', 'Rasio tekanan pori', 'ru', '', 'u = ru · γ · h irisan')}
            {sl('kh', 'Koefisien gempa horizontal', 'kh', '', 'pseudo-statik')}
          </div>
          <div className="card">
            <h3>Lingkaran gelincir</h3>
            {sl('xc', 'Pusat x', 'xc', 'm')}
            {sl('yc', 'Pusat y (di atas kaki)', 'yc', 'm')}
            {sl('Df', 'Kedalaman dasar busur', 'Df', 'm', 'busur menyinggung garis y = −Df')}
            {tab === 'kritis' && best && (
              <button className="btn sm primary" onClick={() => setP((o) => clampParams({ ...o, xc: best.xc, yc: best.yc }))}>
                Pakai pusat kritis
              </button>
            )}
          </div>
          <div className="card">
            <h3>Hasil</h3>
            <table className="readout">
              <tbody>
                <tr><th>FS Bishop</th><td><b>{r.ok ? fmt(r.fsB, 2) : '—'}</b> <small>{state(r.fsB)}</small></td></tr>
                <tr><th>FS Fellenius</th><td>{r.ok ? fmt(r.fs, 2) : '—'}</td></tr>
                <tr><th>Panjang busur</th><td>{r.ok ? fmt(r.arc, 1) : '—'} <small>m</small></td></tr>
                <tr><th>Jumlah irisan</th><td>{r.slices.length}</td></tr>
                {best && <tr><th>FS minimum grid</th><td>{fmt(best.fs, 2)} <small>di ({fmt(best.xc, 1)}; {fmt(best.yc, 1)})</small></td></tr>}
              </tbody>
            </table>
            <small className="slider-hint" style={{ marginTop: 6 }}>
              Fellenius mengabaikan gaya antar-irisan (lebih konservatif); Bishop sederhana memenuhi kesetimbangan momen. FS ≥ 1,5 (statis), ≥ 1,1 (gempa) umum dipakai.
            </small>
          </div>
        </aside>
      </div>

      <div className="notes">
        <div className="card">
          <h3>Catatan konsep</h3>
          <ul>
            <li>Keruntuhan lereng dimodelkan sebagai rotasi massa tanah pada permukaan lingkaran; massa dibagi irisan vertikal.</li>
            <li>Fellenius: FS = Σ[c′l + (W cosα − u l) tanφ′] / Σ W sinα. Bishop sederhana: tahanan dibagi mα = cosα(1 + tanα tanφ′/FS), dipecahkan iteratif.</li>
            <li>Tekanan pori (ru) mengurangi tegangan normal efektif dan FS; gempa pseudo-statik menambah momen penggerak khW.</li>
            <li>Lingkaran kritis adalah yang FS-nya terkecil: dicari dengan memindai pusat lingkaran di grid.</li>
          </ul>
        </div>
        <div className="card">
          <h3>Coba ini</h3>
          <ol>
            <li>Naikkan ru dari 0 ke 0,4: FS turun tajam; kenali bahaya muka air tinggi setelah hujan.</li>
            <li>Pilih tab Lingkaran Kritis dan klik Pakai pusat kritis: lingkaran itu paling lemah.</li>
            <li>Atur φ′ = 0 (lempung jenuh tak terdrainase): FS hanya bergantung pada c dan kedalaman busur.</li>
            <li>Beri kh = 0,15: bandingkan penurunan FS dengan kurva di tab Sensitivitas.</li>
          </ol>
        </div>
      </div>
    </div>
  )
}
