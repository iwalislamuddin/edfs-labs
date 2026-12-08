import { useEffect, useMemo, useRef, useState } from 'react'
import { fmt } from '../../lab/chart'
import { fitCanvas } from '../../lab/draw'
import { Segmented, Slider } from '../../ui/controls'
import { hdrOf, settleFinal, timeForU, tvOf, uAvg } from './consol'
import { clampParams, parseQuery, RANGES, soilOf, TABS, toQuery, type Params, type Tab } from './model'
import { drawChart, drawStage } from './stage'
import { t } from '../../i18n'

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
          {t('Zone Tanah', 'Zone Soil')} › <b>Room Consolidation</b>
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
              {tab === 'elog'
                ? t('Titik hijau: keadaan awal (σ′0, e0); titik merah: setelah Δσ. Di bawah σp′ kurva landai (Cr), di atasnya curam (Cc).', 'Green dot: initial state (σ′0, e0); red dot: after Δσ. Below σp′ the curve is flat (Cr), above it steep (Cc).')
                : t('Air keluar lewat batas drainase: tekanan pori di tepi langsung nol, di tengah lapis turun paling lambat. Geser t untuk melihat isokron bergerak.', 'Water leaves through the drainage boundary: pore pressure is zero at the edge immediately and dissipates slowest at mid-layer. Move t to see the isochrone evolve.')}
            </div>
          </div>
          <div className="card plot-card">
            <div className="plot-head">
              <b>{tab === 'isokron' ? t('U(t) dan u/u0 terhadap Tv', 'U(t) and u/u0 versus Tv') : tab === 'waktu' ? t('Penurunan S(t) dan metode akar waktu', 'Settlement S(t) and the square-root-of-time method') : t('Penurunan akhir terhadap Δσ', 'Final settlement versus Δσ')}</b>
              <span style={{ color: 'var(--mute)', fontSize: 13 }}>Tv = cv·t / Hdr²</span>
            </div>
            <canvas ref={plotRef} className="plot" style={{ height: 270 }} />
          </div>
        </section>

        <aside className="side-col">
          <div className="card">
            <h3>{t('Lapis lempung', 'Clay layer')}</h3>
            {sl('H', t('Tebal lapis', 'Layer thickness'), 'H', 'm')}
            <div className="btn-row" style={{ marginTop: 0, marginBottom: 8 }}>
              <button className={`btn sm ${p.ganda ? 'primary' : 'ghost'}`} onClick={() => set('ganda')(1)}>
                {t('Drainase ganda', 'Double drainage')}
              </button>
              <button className={`btn sm ${!p.ganda ? 'primary' : 'ghost'}`} onClick={() => set('ganda')(0)}>
                {t('Drainase tunggal', 'Single drainage')}
              </button>
            </div>
            {sl('cv', t('Koefisien konsolidasi', 'Coefficient of consolidation'), 'cv', t('m²/th', 'm²/yr'))}
            {tab !== 'elog' && sl('t', t('Waktu sejak pembebanan', 'Time since loading'), 't', t('tahun', 'years'))}
          </div>
          <div className="card">
            <h3>{t('Kompresibilitas dan beban', 'Compressibility and load')}</h3>
            {sl('dq', t('Tambahan tegangan', 'Stress increment'), 'Δσ', 'kPa')}
            {sl('s0', t('Tegangan efektif awal', 'Initial effective stress'), "σ′0", 'kPa', t('di tengah lapis', 'at mid-layer'))}
            {sl('e0', t('Angka pori awal', 'Initial void ratio'), 'e0', '')}
            {sl('Cc', t('Indeks kompresi', 'Compression index'), 'Cc', '', 'Cr = Cc / 6')}
            {sl('ocr', 'OCR', 'OCR', '', 'σp′ = OCR · σ′0')}
          </div>
          <div className="card">
            <h3>{t('Hasil', 'Results')}</h3>
            <table className="readout">
              <tbody>
                <tr><th>Hdr</th><td>{fmt(hdr, 2)} <small>m</small></td></tr>
                <tr><th>{t('Tv saat ini', 'Current Tv')}</th><td>{fmt(tv, 3)}</td></tr>
                <tr><th>{t('U saat ini', 'Current U')}</th><td>{fmt(U * 100, 1)} <small>%</small></td></tr>
                <tr><th>{t('Penurunan akhir Sc', 'Final settlement Sc')}</th><td>{fmt(Sf * 1000, 0)} <small>mm</small></td></tr>
                <tr><th>S(t)</th><td>{fmt(U * Sf * 1000, 0)} <small>mm</small></td></tr>
                <tr><th>t50</th><td>{fmt(timeForU(0.5, p.cv, hdr), 2)} <small>{t('tahun', 'years')}</small></td></tr>
                <tr><th>t90</th><td>{fmt(timeForU(0.9, p.cv, hdr), 2)} <small>{t('tahun', 'years')}</small></td></tr>
              </tbody>
            </table>
          </div>
        </aside>
      </div>

      <div className="notes">
        <div className="card">
          <h3>{t('Catatan konsep', 'Concept notes')}</h3>
          <ul>
            <li>{t('Beban baru pada lempung jenuh langsung dipikul air pori (u0 = Δσ); σ′ naik pelan seiring air keluar: σ′ = σ − u.', 'A new load on saturated clay is initially carried by the pore water (u0 = Δσ); σ′ rises slowly as water drains out: σ′ = σ − u.')}</li>
            <li>{t('Persamaan Terzaghi ∂u/∂t = cv ∂²u/∂z²; waktu hanya masuk lewat Tv = cv t / Hdr², jadi t sebanding dengan Hdr².', 'Terzaghi’s equation ∂u/∂t = cv ∂²u/∂z²; time enters only through Tv = cv t / Hdr², so t is proportional to Hdr².')}</li>
            <li>{t('Drainase ganda memangkas Hdr jadi H/2: waktu konsolidasi turun menjadi seperempat.', 'Double drainage cuts Hdr to H/2: the consolidation time drops to one quarter.')}</li>
            <li>{t('Penurunan akhir dari e–log σ′: Sc = Cc H/(1+e0) log(σ′1/σ′0); untuk OCR > 1 dipakai Cr sampai σp′ lalu Cc.', 'Final settlement from e–log σ′: Sc = Cc H/(1+e0) log(σ′1/σ′0); for OCR > 1, Cr is used up to σp′ and then Cc.')}</li>
          </ul>
        </div>
        <div className="card">
          <h3>{t('Coba ini', 'Try this')}</h3>
          <ol>
            <li>{t('Ganti drainase ganda ke tunggal: t90 naik 4 kali; lihat isokron menjadi tak simetris.', 'Switch from double to single drainage: t90 increases 4 times; see the isochrone become asymmetric.')}</li>
            <li>{t('Naikkan H dari 5 ke 10 m: t90 naik 4 kali (kuadrat jarak drainase).', 'Raise H from 5 to 10 m: t90 increases 4 times (square of the drainage path).')}</li>
            <li>{t('Beri OCR = 2 dan Δσ kecil: penurunan sangat kecil karena masih di jalur Cr.', 'Set OCR = 2 and a small Δσ: the settlement is very small because the soil is still on the Cr path.')}</li>
            <li>{t('Pada tab Penurunan–Waktu, titik merah di U = 90 % jatuh pada garis ×1,15 (metode Taylor).', 'In the Settlement–Time tab, the red dot at U = 90 % falls on the ×1.15 line (Taylor method).')}</li>
          </ol>
        </div>
      </div>
    </div>
  )
}
