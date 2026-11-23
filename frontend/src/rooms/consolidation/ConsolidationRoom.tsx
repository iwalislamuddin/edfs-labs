import { useEffect, useMemo, useRef, useState } from 'react'
import { fmt } from '../../lab/chart'
import { fitCanvas } from '../../lab/draw'
import { Segmented, Slider } from '../../ui/controls'
import { hdrOf, settleFinal, timeForU, tvOf, uAvg } from './consol'
import { clampParams, parseQuery, RANGES, soilOf, TABS, toQuery, type Params, type Tab } from './model'
import { drawChart, drawStage } from './stage'

export default function ConsolidationRoom({ query, onQuery }: { query: string; onQuery: (q: string) => void }) {
  const init = useMemo(() => parseQuery(query), []) // eslint-disable-line react-hooks/exhaustive-deps
  const [tab, setTab] = useState<Tab>(init.tab)
  const [p, setP] = useState<Params>(init.p)
  const stageRef = useRef<HTMLCanvasElement>(null)
  const plotRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => onQuery(toQuery({ tab, p })), [tab, p]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const draw = () => {
      const sc = stageRef.current
      const pc = plotRef.current
      if (!sc || !pc) return
      const sg = fitCanvas(sc)
      const pg = fitCanvas(pc)
      drawStage(sg.ctx, sg.w, sg.h, { tab, p })
      drawChart(pg.ctx, pg.w, pg.h, { tab, p })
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
  const s = soilOf(p)
  const hdr = hdrOf(p.H, p.ganda === 1)
  const tv = tvOf(p.cv, p.t, hdr)
  const U = uAvg(tv)
  const Sf = settleFinal(s)

  return (
    <div className="room">
      <div className="room-bar">
        <a href="#/" className="crumb">
          ← Lobby
        </a>
        <span className="crumb-path">
          Zone Tanah › <b>Room Consolidation</b>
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
              {tab === 'elog'
                ? 'Titik hijau: keadaan awal (σ′0, e0); titik merah: setelah Δσ. Di bawah σp′ kurva landai (Cr), di atasnya curam (Cc).'
                : 'Air keluar lewat batas drainase: tekanan pori di tepi langsung nol, di tengah lapis turun paling lambat. Geser t untuk melihat isokron bergerak.'}
            </div>
          </div>
          <div className="card plot-card">
            <div className="plot-head">
              <b>{tab === 'isokron' ? 'U(t) dan u/u0 terhadap Tv' : tab === 'waktu' ? 'Penurunan S(t) dan metode akar waktu' : 'Penurunan akhir terhadap Δσ'}</b>
              <span style={{ color: 'var(--mute)', fontSize: 13 }}>Tv = cv·t / Hdr²</span>
            </div>
            <canvas ref={plotRef} className="plot" style={{ height: 270 }} />
          </div>
        </section>

        <aside className="side-col">
          <div className="card">
            <h3>Lapis lempung</h3>
            {sl('H', 'Tebal lapis', 'H', 'm')}
            <div className="btn-row" style={{ marginTop: 0, marginBottom: 8 }}>
              <button className={`btn sm ${p.ganda ? 'primary' : 'ghost'}`} onClick={() => set('ganda')(1)}>
                Drainase ganda
              </button>
              <button className={`btn sm ${!p.ganda ? 'primary' : 'ghost'}`} onClick={() => set('ganda')(0)}>
                Drainase tunggal
              </button>
            </div>
            {sl('cv', 'Koefisien konsolidasi', 'cv', 'm²/th')}
            {tab !== 'elog' && sl('t', 'Waktu sejak pembebanan', 't', 'tahun')}
          </div>
          <div className="card">
            <h3>Kompresibilitas dan beban</h3>
            {sl('dq', 'Tambahan tegangan', 'Δσ', 'kPa')}
            {sl('s0', "Tegangan efektif awal", "σ′0", 'kPa', 'di tengah lapis')}
            {sl('e0', 'Angka pori awal', 'e0', '')}
            {sl('Cc', 'Indeks kompresi', 'Cc', '', 'Cr = Cc / 6')}
            {sl('ocr', 'OCR', 'OCR', '', 'σp′ = OCR · σ′0')}
          </div>
          <div className="card">
            <h3>Hasil</h3>
            <table className="readout">
              <tbody>
                <tr><th>Hdr</th><td>{fmt(hdr, 2)} <small>m</small></td></tr>
                <tr><th>Tv saat ini</th><td>{fmt(tv, 3)}</td></tr>
                <tr><th>U saat ini</th><td>{fmt(U * 100, 1)} <small>%</small></td></tr>
                <tr><th>Penurunan akhir Sc</th><td>{fmt(Sf * 1000, 0)} <small>mm</small></td></tr>
                <tr><th>S(t)</th><td>{fmt(U * Sf * 1000, 0)} <small>mm</small></td></tr>
                <tr><th>t50</th><td>{fmt(timeForU(0.5, p.cv, hdr), 2)} <small>tahun</small></td></tr>
                <tr><th>t90</th><td>{fmt(timeForU(0.9, p.cv, hdr), 2)} <small>tahun</small></td></tr>
              </tbody>
            </table>
          </div>
        </aside>
      </div>

      <div className="notes">
        <div className="card">
          <h3>Catatan konsep</h3>
          <ul>
            <li>Beban baru pada lempung jenuh langsung dipikul air pori (u0 = Δσ); σ′ naik pelan seiring air keluar: σ′ = σ − u.</li>
            <li>Persamaan Terzaghi ∂u/∂t = cv ∂²u/∂z²; waktu hanya masuk lewat Tv = cv t / Hdr², jadi t sebanding dengan Hdr².</li>
            <li>Drainase ganda memangkas Hdr jadi H/2: waktu konsolidasi turun menjadi seperempat.</li>
            <li>Penurunan akhir dari e–log σ′: Sc = Cc H/(1+e0) log(σ′1/σ′0); untuk OCR &gt; 1 dipakai Cr sampai σp′ lalu Cc.</li>
          </ul>
        </div>
        <div className="card">
          <h3>Coba ini</h3>
          <ol>
            <li>Ganti drainase ganda ke tunggal: t90 naik 4 kali; lihat isokron menjadi tak simetris.</li>
            <li>Naikkan H dari 5 ke 10 m: t90 naik 4 kali (kuadrat jarak drainase).</li>
            <li>Beri OCR = 2 dan Δσ kecil: penurunan sangat kecil karena masih di jalur Cr.</li>
            <li>Pada tab Penurunan–Waktu, titik merah di U = 90 % jatuh pada garis ×1,15 (metode Taylor).</li>
          </ol>
        </div>
      </div>
    </div>
  )
}
