import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { fmt } from '../../lab/chart'
import { fitCanvas } from '../../lab/draw'
import { Segmented, Slider } from '../../ui/controls'
import { clampParams, GS, parseQuery, RANGES, TABS, toQuery, weirOf, type Params, type Tab } from './model'
import { critGradient, exitGradient, laneLength, shapeFactor, solve, upliftForce, type Weir } from './seep'
import { drawChart, drawStage, type Sweep } from './stage'

const SU = [0, 1.5, 3, 4.5, 6]
const TT = [6, 8, 10, 13, 16]
function sweep(w: Weir, key: 'su' | 'sd' | 'T', xs: number[], icr: number): Sweep {
  const q: number[] = []
  const fs: number[] = []
  for (const x of xs) {
    const wx = { ...w, [key]: x }
    if (wx.su > wx.T - 1.5 || wx.sd > wx.T - 1.5) wx.T = Math.max(wx.T, Math.max(wx.su, wx.sd) + 1.5)
    const f = solve(wx)
    q.push(shapeFactor(f, wx))
    fs.push(icr / Math.max(1e-6, exitGradient(f, wx)))
  }
  return { xs, q, fs, label: key }
}

export default function SeepageRoom({ query, onQuery }: { query: string; onQuery: (q: string) => void }) {
  const init = useMemo(() => parseQuery(query), []) // eslint-disable-line react-hooks/exhaustive-deps
  const [tab, setTab] = useState<Tab>(init.tab)
  const [p, setP] = useState<Params>(init.p)
  const stageRef = useRef<HTMLCanvasElement>(null)
  const plotRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => onQuery(toQuery({ tab, p })), [tab, p]) // eslint-disable-line react-hooks/exhaustive-deps

  const w = useMemo(() => weirOf(p), [p])
  const f = useMemo(() => solve(w), [w])
  const icr = critGradient(GS, p.e)
  const iexit = exitGradient(f, w)
  const dp = useDeferredValue(p)
  const sw = useMemo(() => {
    const wd = weirOf(dp)
    const ic = critGradient(GS, dp.e)
    return {
      sweepU: sweep(wd, 'su', SU.filter((x) => x <= dp.T - 1.5), ic),
      sweepT: sweep(wd, 'T', TT.filter((x) => x >= Math.max(dp.su, dp.sd) + 1.5), ic),
      sweepD: sweep(wd, 'sd', SU.filter((x) => x <= dp.T - 1.5), ic),
    }
  }, [dp])

  useEffect(() => {
    const draw = () => {
      const sc = stageRef.current
      const pc = plotRef.current
      if (!sc || !pc) return
      const sg = fitCanvas(sc)
      const pg = fitCanvas(pc)
      const inp = { tab, p, w, f, iexit, icr, ...sw }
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
  const sfac = shapeFactor(f, w)
  const dH = p.Hu - p.Hd
  const qv = p.k * 1e-5 * sfac * dH // m²/det
  const U = upliftForce(f, w)
  const Uhid = 9.81 * ((p.Hu + p.Hd) / 2) * p.b
  const fs = icr / Math.max(iexit, 1e-6)
  const lane = laneLength(w)
  const cLane = lane / dH

  return (
    <div className="room">
      <div className="room-bar">
        <a href="#/" className="crumb">
          ← Lobby
        </a>
        <span className="crumb-path">
          Zone Tanah › <b>Room Seepage</b>
        </span>
        <Segmented value={tab} options={TABS.map((x) => ({ id: x.id, label: x.label, title: x.hint }))} onChange={setTab} />
        <button className="btn ghost sm" onClick={() => navigator.clipboard?.writeText(location.href)} title="Salin tautan eksperimen ini (parameter tersimpan di URL)">
          Salin tautan
        </button>
      </div>

      <div className="room-grid">
        <section className="stage-col">
          <div className="card stage-card">
            <canvas ref={stageRef} className="stage" style={{ height: 500 }} />
            <div className="stage-tip wide-only">
              {tab === 'jaring'
                ? 'Garis aliran (oranye) tegak lurus ekipotensial (biru) membentuk kotak lengkung; turap memperpanjang jalur rembesan dan memperkecil debit.'
                : 'Tekanan air di dasar bendung menurun dari hulu ke hilir; gradien keluar di tumit hilir menentukan bahaya piping.'}
            </div>
          </div>
          <div className="card plot-card">
            <div className="plot-head">
              <b>{tab === 'jaring' ? 'Faktor bentuk q/(kΔH) terhadap turap dan ketebalan tanah' : 'Tinggi tekan di dasar dan keamanan piping'}</b>
              <span style={{ color: 'var(--mute)', fontSize: 13 }}>q = k · ΔH · (Nf / Nd)</span>
            </div>
            <canvas ref={plotRef} className="plot" style={{ height: 270 }} />
          </div>
        </section>

        <aside className="side-col">
          <div className="card">
            <h3>Geometri</h3>
            {sl('Hu', 'Muka air hulu', 'Hu', 'm')}
            {sl('Hd', 'Muka air hilir', 'Hd', 'm')}
            {sl('b', 'Lebar dasar bendung', 'b', 'm')}
            {sl('su', 'Turap hulu', 'su', 'm')}
            {sl('sd', 'Turap hilir', 'sd', 'm')}
            {sl('T', 'Tebal lapisan permeabel', 'T', 'm')}
          </div>
          <div className="card">
            <h3>Tanah</h3>
            {sl('k', 'Permeabilitas', 'k', '×10⁻⁵ m/s')}
            {sl('e', 'Angka pori', 'e', '', `icr = (Gs − 1)/(1 + e), Gs = ${GS}`)}
            {tab === 'jaring' && sl('nf', 'Jumlah pipa aliran', 'Nf', '')}
          </div>
          <div className="card">
            <h3>Hasil</h3>
            <table className="readout">
              <tbody>
                <tr><th>ΔH</th><td>{fmt(dH, 2)} <small>m</small></td></tr>
                <tr><th>Nf / Nd</th><td>{fmt(sfac, 3)}</td></tr>
                <tr><th>Debit q</th><td>{fmt(qv * 1000 * 60, 2)} <small>L/menit/m</small></td></tr>
                <tr><th>Gaya angkat U</th><td>{fmt(U, 0)} <small>kN/m</small> <small>(hidrostatik rata² {fmt(Uhid, 0)})</small></td></tr>
                <tr><th>Gradien keluar i</th><td>{fmt(iexit, 2)}</td></tr>
                <tr><th>Gradien kritis icr</th><td>{fmt(icr, 2)}</td></tr>
                <tr><th>FS piping</th><td><b style={{ color: fs < 1.5 ? 'var(--red, #b5452f)' : undefined }}>{fmt(fs, 2)}</b></td></tr>
                <tr><th>Lane Lw / ΔH</th><td>{fmt(cLane, 2)}</td></tr>
              </tbody>
            </table>
            <small className="slider-hint" style={{ marginTop: 6 }}>
              Gradien keluar dirata-ratakan 1 m di hilir tumit (indikatif). Pasir halus biasanya perlu Lw/ΔH ≥ 7 (Lane). FS ≥ 1,5–2 dianggap aman.
            </small>
          </div>
        </aside>
      </div>

      <div className="notes">
        <div className="card">
          <h3>Catatan konsep</h3>
          <ul>
            <li>Rembesan permanen mengikuti hukum Darcy dan kontinuitas, sehingga tinggi energi h memenuhi persamaan Laplace ∇²h = 0 (soal ini dipecahkan numerik, bukan gambar tangan).</li>
            <li>Jaring aliran: garis aliran ⟂ ekipotensial; q = k ΔH Nf/Nd. Pada soal ini kotak dibuat persegi sehingga Nd = Nf / faktor bentuk.</li>
            <li>Gaya angkat memakai tinggi energi di dasar; piping terjadi bila gradien keluar mendekati icr = (Gs − 1)/(1 + e), saat tegangan efektif di permukaan hilir menjadi nol.</li>
            <li>Turap hulu memperpanjang jalur dan menurunkan gaya angkat; turap hilir menurunkan gradien keluar jika cukup dalam.</li>
          </ul>
        </div>
        <div className="card">
          <h3>Coba ini</h3>
          <ol>
            <li>Naikkan turap hulu dari 0 ke 6 m: debit turun dan kurva faktor bentuk menurun.</li>
            <li>Pindah ke tab Gaya Angkat: bandingkan profil hasil jaring dengan garis linier (Bligh) yang kurang akurat.</li>
            <li>Atur turap hilir 0 lalu 4 m: FS piping naik tajam.</li>
            <li>Perbesar T dari 6 ke 16 m: debit naik, tetapi tidak tak hingga (jalur aliran dalam makin berat).</li>
          </ol>
        </div>
      </div>
    </div>
  )
}
