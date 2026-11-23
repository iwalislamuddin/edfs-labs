import { useEffect, useMemo, useRef, useState } from 'react'
import { fmt } from '../../lab/chart'
import { fitCanvas } from '../../lab/draw'
import { Segmented, Slider } from '../../ui/controls'
import { drawChart } from './charts'
import { atwood, balanceF, G, leverMoment, leverReaction, resultant, takal } from './equilibrium'
import { clampParams, parseQuery, RANGES, TABS, toQuery, type Params, type Sys, type Tab } from './model'
import { drawStage, forcesOf, leverOf, STROKE } from './stage'

export default function EquilibriumRoom({ query, onQuery }: { query: string; onQuery: (q: string) => void }) {
  const init = useMemo(() => parseQuery(query), []) // eslint-disable-line react-hooks/exhaustive-deps
  const [tab, setTab] = useState<Tab>(init.tab)
  const [sys, setSys] = useState<Sys>(init.sys)
  const [p, setP] = useState<Params>(init.p)
  const [, setTick] = useState(0)
  const stageRef = useRef<HTMLCanvasElement>(null)
  const plotRef = useRef<HTMLCanvasElement>(null)
  const run = useRef({ t: 0, play: false })
  const live = useRef({ tab, sys, p })
  live.current = { tab, sys, p }

  useEffect(() => onQuery(toQuery({ tab, sys, p })), [tab, sys, p]) // eslint-disable-line react-hooks/exhaustive-deps
  // gerakan mulai dari awal bila sistem berubah
  useEffect(() => {
    run.current = { t: 0, play: false }
  }, [tab, sys, p.m1, p.m2, p.mp, p.n, p.W, p.eta])

  useEffect(() => {
    let raf = 0
    let last = performance.now()
    let ui = 0
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const L = live.current
      const R = run.current
      if (R.play) {
        R.t += dt
        const a = Math.abs(atwood(L.p.m1, L.p.m2, L.p.mp).a)
        const tEnd = L.tab === 'katrol' && L.sys === 'takal' ? STROKE * 2 : a < 1e-9 ? 0 : Math.sqrt((2 * STROKE) / a)
        if (R.t >= tEnd) {
          R.t = tEnd
          R.play = false
          setTick((x) => x + 1)
        }
      }
      const sg = fitCanvas(stageRef.current!)
      const pg = fitCanvas(plotRef.current!)
      drawStage(sg.ctx, sg.w, sg.h, { tab: L.tab, sys: L.sys, p: L.p, t: R.t })
      drawChart(pg.ctx, pg.w, pg.h, { tab: L.tab, sys: L.sys, p: L.p, t: R.t })
      if (now - ui > 120) {
        ui = now
        setTick((x) => x + 1)
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [])

  const set = (key: keyof Params) => (v: number) => setP((o) => clampParams({ ...o, [key]: v }))
  const sl = (key: keyof Params, label: string, symbol: string, unit: string, hint?: string) => (
    <Slider label={label} symbol={symbol} unit={unit} value={p[key]} {...RANGES[key]} onChange={set(key)} hint={hint} />
  )
  const R = run.current
  const moving = tab === 'katrol'

  return (
    <div className="room">
      <div className="room-bar">
        <a href="#/" className="crumb">← Lobby</a>
        <span className="crumb-path">Zone Statika › <b>Room Equilibrium</b></span>
        <Segmented value={tab} options={TABS.map((x) => ({ id: x.id, label: x.label, title: x.hint }))} onChange={setTab} />
        <button className="btn ghost sm" onClick={() => navigator.clipboard?.writeText(location.href)} title="Salin tautan eksperimen ini (parameter tersimpan di URL)">Salin tautan</button>
      </div>
      <div className="room-grid">
        <section className="stage-col">
          <div className="card stage-card">
            <canvas ref={stageRef} className="stage" style={{ height: 520 }} />
          </div>
          <div className="card plot-card">
            <div className="plot-head">
              <b>{tab === 'resultan' ? 'Momen sistem terhadap titik acuan A' : tab === 'tuas' ? 'Momen terhadap tumpuan menurut posisinya' : sys === 'atwood' ? 'Perpindahan massa terhadap waktu' : 'Gaya tarik terhadap jumlah tali'}</b>
              <span style={{ color: 'var(--mute)', fontSize: 13 }}>{tab === 'resultan' ? 'ΣM(A) = M(O) − x·Ry' : tab === 'tuas' ? 'ΣM = 0 saat seimbang' : sys === 'atwood' ? 'a = (m1 − m2) g / (m1 + m2 + mp/2)' : 'F = W / (n η)'}</span>
            </div>
            <canvas ref={plotRef} className="plot" style={{ height: 290 }} />
          </div>
        </section>
        <aside className="side-col">
          {tab === 'resultan' && (
            <>
              {([1, 2, 3] as const).map((k) => (
                <div className="card" key={k}>
                  <h3>Gaya F{k}</h3>
                  {sl(`f${k}` as keyof Params, 'Besar', `F${k}`, 'kN')}
                  {sl(`a${k}` as keyof Params, 'Arah (0° = ke kanan, 90° = ke atas)', `θ${k}`, '°')}
                  {sl(`x${k}` as keyof Params, 'Titik tangkap', `x${k}`, 'm')}
                </div>
              ))}
              <div className="card">
                <h3>Titik acuan</h3>
                {sl('xa', 'Posisi A', 'xA', 'm')}
                <ResTable p={p} />
              </div>
            </>
          )}
          {tab === 'tuas' && (
            <>
              <div className="card">
                <h3>Beban dan usaha</h3>
                {sl('w1', 'Beban 1', 'W1', 'kN')}
                {sl('p1', 'Posisi beban 1', 'x1', 'm')}
                {sl('w2', 'Beban 2', 'W2', 'kN')}
                {sl('p2', 'Posisi beban 2', 'x2', 'm')}
                {sl('wb', 'Berat batang (di tengah)', 'Wb', 'kN')}
                {sl('xe', 'Posisi gaya usaha', 'xe', 'm')}
                {sl('F', 'Gaya usaha (ke bawah)', 'F', 'kN')}
                <button className="btn ghost sm" onClick={() => { const f = balanceF(leverOf(p, 0)); if (f !== null) set('F')(Math.max(0, Math.round(f))) }} title="isi F dengan nilai seimbang (dibulatkan, tanpa nilai negatif)">Atur F seimbang</button>
              </div>
              <div className="card">
                <h3>Tumpuan</h3>
                {sl('xf', 'Posisi tumpuan', 'xf', 'm')}
                <LeverTable p={p} />
              </div>
            </>
          )}
          {tab === 'katrol' && (
            <>
              <div className="card">
                <h3>Sistem</h3>
                <Segmented value={sys} options={[{ id: 'atwood', label: 'Mesin Atwood' }, { id: 'takal', label: 'Takal' }]} onChange={setSys} />
                <div className="btn-row" style={{ marginTop: 10 }}>
                  <button className="btn primary sm" onClick={() => { if (R.play) R.play = false; else { if (R.t > 0 && !(sys === 'takal' ? R.t < STROKE * 2 : true)) R.t = 0; R.play = true } setTick((x) => x + 1) }}>{R.play ? 'Jeda' : 'Mulai'}</button>
                  <button className="btn ghost sm" onClick={() => { R.t = 0; R.play = false; setTick((x) => x + 1) }}>Reset</button>
                </div>
              </div>
              <div className="card">
                <h3>{sys === 'atwood' ? 'Massa' : 'Takal'}</h3>
                {sys === 'atwood' ? (
                  <>
                    {sl('m1', 'Massa 1', 'm1', 'kg')}
                    {sl('m2', 'Massa 2', 'm2', 'kg')}
                    {sl('mp', 'Massa katrol (cakram)', 'mp', 'kg', '0 = katrol ideal tanpa inersia')}
                    <AtwoodTable p={p} t={R.t} />
                  </>
                ) : (
                  <>
                    {sl('n', 'Tali penopang', 'n', '')}
                    {sl('W', 'Beban', 'W', 'kN')}
                    {sl('eta', 'Efisiensi total', 'η', '', 'gesekan tali dan roda')}
                    <TakalTable p={p} />
                  </>
                )}
              </div>
            </>
          )}
        </aside>
      </div>
      <Notes tab={tab} sys={sys} moving={moving} />
    </div>
  )
}

function Tbl({ rows }: { rows: [string, string][] }) {
  return (
    <table className="readout" style={{ marginTop: 8 }}>
      <tbody>{rows.map(([a, b], i) => <tr key={i}><th>{a}</th><td>{b}</td></tr>)}</tbody>
    </table>
  )
}
function ResTable({ p }: { p: Params }) {
  const fs = forcesOf(p)
  const r = resultant(fs)
  const a = resultant(fs, p.xa, 0)
  return (
    <>
      <Tbl rows={[
        ['ΣFx', `${fmt(r.Rx, 2)} kN`],
        ['ΣFy', `${fmt(r.Ry, 2)} kN`],
        ['R', `${fmt(r.R, 2)} kN ∠ ${fmt(r.theta, 1)}°`],
        ['ΣM terhadap O (x = 0)', `${fmt(r.M, 1)} kN·m`],
        [`ΣM terhadap A (x = ${fmt(p.xa, 1)})`, `${fmt(a.M, 1)} kN·m`],
        ['Garis kerja R memotong sumbu di', r.xr === null ? '— (R mendatar / nol)' : `x = ${fmt(r.xr, 2)} m`],
        ['Gaya penyeimbang', r.R < 1e-6 ? 'tidak perlu' : `${fmt(r.R, 2)} kN ∠ ${fmt(((r.theta + 180 + 540) % 360) - 180, 1)}°`],
      ]} />
      <small className="slider-hint" style={{ marginTop: 6 }}>{r.R < 1e-6 && Math.abs(r.M) > 1e-6 ? 'R = 0 tetapi ΣM ≠ 0: sistem berupa kopel.' : 'Sistem ekuivalen dengan satu gaya R pada garis kerja di atas; menambah −R di garis itu membuat benda seimbang.'}</small>
    </>
  )
}
function LeverTable({ p }: { p: Params }) {
  const P = leverOf(p)
  const M = leverMoment(P)
  const need = balanceF(leverOf(p, 0))
  const arm1 = Math.abs(p.p1 - p.xf)
  return (
    <>
      <Tbl rows={[
        ['ΣM tumpuan (cw +)', `${fmt(M, 2)} kN·m`],
        ['Reaksi tumpuan', `${fmt(leverReaction(P), 2)} kN`],
        ['F seimbang (di xe)', need === null ? '—' : `${fmt(need, 2)} kN${need < 0 ? ' (ke atas)' : ''}`],
        ['Lengan usaha / lengan W1', arm1 < 0.01 ? '—' : fmt(Math.abs(p.xe - p.xf) / arm1, 2)],
      ]} />
      <small className="slider-hint" style={{ marginTop: 6 }}>Syarat seimbang: ΣFy = 0 (reaksi tumpuan) dan ΣM = 0 terhadap titik mana pun.</small>
    </>
  )
}
function AtwoodTable({ p, t }: { p: Params; t: number }) {
  const o = atwood(p.m1, p.m2, p.mp)
  const tEnd = Math.abs(o.a) < 1e-9 ? 0 : Math.sqrt((2 * STROKE) / Math.abs(o.a))
  return (
    <Tbl rows={[
      ['a', `${fmt(o.a, 3)} m/s² (+ = m1 turun)`],
      ['T1 / T2', `${fmt(o.T1, 2)} / ${fmt(o.T2, 2)} N`],
      ['Penumpu katrol', `${fmt(o.support, 2)} N`],
      ['t untuk menempuh 2,5 m', tEnd === 0 ? '—' : `${fmt(tEnd, 2)} s`],
      ['Energi: ΔEk', `${fmt(0.5 * (p.m1 + p.m2 + p.mp / 2) * (Math.abs(o.a) * Math.min(t, tEnd)) ** 2, 2)} J`],
      ['Energi: −ΔEp', `${fmt(Math.abs(p.m1 - p.m2) * G * Math.min(STROKE, 0.5 * Math.abs(o.a) * t * t), 2)} J`],
    ]} />
  )
}
function TakalTable({ p }: { p: Params }) {
  const o = takal(p.n, p.W, p.eta)
  return (
    <>
      <Tbl rows={[
        ['F tarik', `${fmt(o.F, 2)} kN`],
        ['Keuntungan mekanik nyata', fmt(o.ma, 2)],
        ['Tali ditarik per 1 m angkat', `${fmt(o.pull(1), 0)} m`],
        ['Kerja masuk per 1 m', `${fmt(o.work(1), 1)} kJ (keluar ${fmt(p.W, 0)} kJ)`],
      ]} />
      <small className="slider-hint" style={{ marginTop: 6 }}>Tidak ada mesin yang menghemat kerja: gaya dikecilkan dengan menarik tali lebih panjang.</small>
    </>
  )
}

function Notes({ tab, sys }: { tab: Tab; sys: Sys; moving: boolean }) {
  const concept =
    tab === 'resultan'
      ? [
          'Sistem gaya bidang ekuivalen dengan satu resultan R = (ΣFx, ΣFy) pada garis kerja yang menghasilkan momen yang sama: x·Ry = ΣM.',
          'Poligon gaya (ujung ke pangkal) memperlihatkan resultan sebagai penutup poligon; bila poligon menutup, ΣF = 0.',
          'Seimbang membutuhkan ΣFx = 0, ΣFy = 0, dan ΣM = 0. Gaya penyeimbang = −R pada garis kerja R.',
          'Dua gaya sama besar berlawanan arah tak segaris membentuk kopel: R = 0 tetapi momen sama di semua titik acuan.',
        ]
      : tab === 'tuas'
        ? [
            'Momen = gaya × lengan tegak lurus terhadap titik acuan; searah jarum jam diberi tanda positif.',
            'Tuas seimbang bila ΣM terhadap tumpuan = 0; reaksi tumpuan menyeimbangkan jumlah semua gaya ke bawah (ΣFy = 0).',
            'Keuntungan mekanik tuas = lengan usaha / lengan beban: menggeser tumpuan mendekati beban memperkecil usaha yang diperlukan.',
            'Berat batang bekerja di titik beratnya (tengah) dan ikut menjadi momen.',
          ]
        : sys === 'atwood'
          ? [
              'Mesin Atwood: m1 g − T1 = m1 a, T2 − m2 g = m2 a. Tanpa inersia katrol T1 = T2 dan a = (m1 − m2) g / (m1 + m2).',
              'Katrol bermassa (cakram) menambah massa ekuivalen mp/2: percepatan lebih kecil dan T1 ≠ T2.',
              'Gaya pada penumpu = T1 + T2 (+ berat katrol), lebih kecil dari berat total saat massa bergerak.',
              'Energi: Δ(Ep) yang hilang menjadi energi kinetik massa dan katrol (kolom di tabel).',
            ]
          : [
              'Takal ideal dengan n tali penopang: F = W/n, tetapi tali yang ditarik n kali lebih panjang daripada tinggi angkat.',
              'Efisiensi η < 1 (gesekan) menaikkan gaya tarik: F = W/(nη); kerja masuk melebihi kerja keluar.',
              'Menambah tali penopang menurunkan F dengan hasil menurun karena gesekan bertambah di praktiknya.',
              'Kerja = gaya × jarak dipertahankan: yang dihemat dalam gaya dibayar dalam jarak.',
            ]
  const tryThis =
    tab === 'resultan'
      ? [
          'Atur F1 = 40 ke bawah di x = 2 dan F2 = 60 ke bawah di x = 7: resultan di x = 5 (pusat gaya).',
          'Beri F1 = F2 berlawanan arah (∠90° dan ∠−90°) pada x berbeda: R = 0 tetapi momen tetap — kopel.',
          'Geser titik acuan A sepanjang grafik: ΣM berubah linear dan nol tepat di garis kerja R.',
          'Cari ketiga gaya yang membentuk poligon tertutup (R ≈ 0, ΣM ≈ 0): benda seimbang.',
        ]
      : tab === 'tuas'
        ? [
            'Tekan "Atur F seimbang": batang menjadi datar dan ΣM = 0.',
            'Geser tumpuan ke arah beban terberat dan lihat F seimbang turun serta reaksi berubah.',
            'Beri berat batang 20 kN dengan tumpuan di tengah: batang tidak lagi netral meski beban sama.',
            'Ubah xe mendekati tumpuan: F yang dibutuhkan membesar (lengan kecil).',
          ]
        : sys === 'atwood'
          ? [
              'Tekan Mulai dengan m1 = 3, m2 = 2: a = g/5 ≈ 1,96 m/s².',
              'Naikkan massa katrol ke 5 kg: a turun dan T1 ≠ T2.',
              'Samakan m1 = m2: tidak bergerak, T = mg.',
              'Bandingkan ΔEk dan −ΔEp pada tabel: sama (energi kekal).',
            ]
          : [
              'Naikkan n dari 1 ke 8 dan lihat gaya tarik menurun serta tali ditarik lebih panjang.',
              'Turunkan η ke 0,6: F naik jauh di atas W/n.',
              'Bandingkan kerja masuk dan keluar saat η = 1: sama.',
              'Mulai animasi: beban naik 1 m, tali yang ditarik n m.',
            ]
  return (
    <div className="notes">
      <div className="card"><h3>Catatan konsep</h3><ul>{concept.map((c, i) => <li key={i}>{c}</li>)}</ul></div>
      <div className="card"><h3>Coba ini</h3><ol>{tryThis.map((c, i) => <li key={i}>{c}</li>)}</ol></div>
    </div>
  )
}
