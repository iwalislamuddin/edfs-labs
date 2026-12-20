import { useEffect, useMemo, useRef, useState } from 'react'
import { fmt } from '../../lab/chart'
import { fitCanvas } from '../../lab/draw'
import { t } from '../../i18n'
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
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000))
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
        <span className="crumb-path">{t('Zone Statika', 'Zone Statics & Structures')} › <b>Room Equilibrium</b></span>
        <Segmented value={tab} options={TABS.map((x) => ({ id: x.id, label: x.label, title: x.hint }))} onChange={setTab} />
        <button className="btn ghost sm" onClick={() => navigator.clipboard?.writeText(location.href)} title={t('Salin tautan eksperimen ini (parameter tersimpan di URL)', 'Copy the link to this experiment (parameters are stored in the URL)')}>{t('Salin tautan', 'Copy link')}</button>
      </div>
      <div className="room-grid">
        <section className="stage-col">
          <div className="card stage-card">
            <canvas ref={stageRef} className="stage" style={{ height: 520 }} />
          </div>
          <div className="card plot-card">
            <div className="plot-head">
              <b>{tab === 'resultan' ? t('Momen sistem terhadap titik acuan A', 'System moment about reference point A') : tab === 'tuas' ? t('Momen terhadap tumpuan menurut posisinya', 'Moment about the fulcrum vs its position') : sys === 'atwood' ? t('Perpindahan massa terhadap waktu', 'Mass displacement vs time') : t('Gaya tarik terhadap jumlah tali', 'Pull force vs number of rope segments')}</b>
              <span style={{ color: 'var(--mute)', fontSize: 13 }}>{tab === 'resultan' ? 'ΣM(A) = M(O) − x·Ry' : tab === 'tuas' ? t('ΣM = 0 saat seimbang', 'ΣM = 0 at equilibrium') : sys === 'atwood' ? 'a = (m1 − m2) g / (m1 + m2 + mp/2)' : 'F = W / (n η)'}</span>
            </div>
            <canvas ref={plotRef} className="plot" style={{ height: 290 }} />
          </div>
        </section>
        <aside className="side-col">
          {tab === 'resultan' && (
            <>
              {([1, 2, 3] as const).map((k) => (
                <div className="card" key={k}>
                  <h3>{t('Gaya', 'Force')} F{k}</h3>
                  {sl(`f${k}` as keyof Params, t('Besar', 'Magnitude'), `F${k}`, 'kN')}
                  {sl(`a${k}` as keyof Params, t('Arah (0° = ke kanan, 90° = ke atas)', 'Direction (0° = right, 90° = up)'), `θ${k}`, '°')}
                  {sl(`x${k}` as keyof Params, t('Titik tangkap', 'Point of application'), `x${k}`, 'm')}
                </div>
              ))}
              <div className="card">
                <h3>{t('Titik acuan', 'Reference point')}</h3>
                {sl('xa', t('Posisi A', 'Position of A'), 'xA', 'm')}
                <ResTable p={p} />
              </div>
            </>
          )}
          {tab === 'tuas' && (
            <>
              <div className="card">
                <h3>{t('Beban dan usaha', 'Load and effort')}</h3>
                {sl('w1', t('Beban 1', 'Load 1'), 'W1', 'kN')}
                {sl('p1', t('Posisi beban 1', 'Position of load 1'), 'x1', 'm')}
                {sl('w2', t('Beban 2', 'Load 2'), 'W2', 'kN')}
                {sl('p2', t('Posisi beban 2', 'Position of load 2'), 'x2', 'm')}
                {sl('wb', t('Berat batang (di tengah)', 'Bar weight (at midspan)'), 'Wb', 'kN')}
                {sl('xe', t('Posisi gaya usaha', 'Position of effort force'), 'xe', 'm')}
                {sl('F', t('Gaya usaha (ke bawah)', 'Effort force (downward)'), 'F', 'kN')}
                <button className="btn ghost sm" onClick={() => { const f = balanceF(leverOf(p, 0)); if (f !== null) set('F')(Math.max(0, Math.round(f))) }} title={t('isi F dengan nilai seimbang (dibulatkan, tanpa nilai negatif)', 'set F to the balancing value (rounded, no negative values)')}>{t('Atur F seimbang', 'Set balancing F')}</button>
              </div>
              <div className="card">
                <h3>{t('Tumpuan', 'Fulcrum')}</h3>
                {sl('xf', t('Posisi tumpuan', 'Fulcrum position'), 'xf', 'm')}
                <LeverTable p={p} />
              </div>
            </>
          )}
          {tab === 'katrol' && (
            <>
              <div className="card">
                <h3>{t('Sistem', 'System')}</h3>
                <Segmented value={sys} options={[{ id: 'atwood', label: t('Mesin Atwood', 'Atwood machine') }, { id: 'takal', label: t('Takal', 'Block and tackle') }]} onChange={setSys} />
                <div className="btn-row" style={{ marginTop: 10 }}>
                  <button className="btn primary sm" onClick={() => { if (R.play) R.play = false; else { if (R.t > 0 && !(sys === 'takal' ? R.t < STROKE * 2 : true)) R.t = 0; R.play = true } setTick((x) => x + 1) }}>{R.play ? t('Jeda', 'Pause') : t('Mulai', 'Start')}</button>
                  <button className="btn ghost sm" onClick={() => { R.t = 0; R.play = false; setTick((x) => x + 1) }}>{t('Reset', 'Reset')}</button>
                </div>
              </div>
              <div className="card">
                <h3>{sys === 'atwood' ? t('Massa', 'Mass') : t('Takal', 'Block and tackle')}</h3>
                {sys === 'atwood' ? (
                  <>
                    {sl('m1', t('Massa 1', 'Mass 1'), 'm1', 'kg')}
                    {sl('m2', t('Massa 2', 'Mass 2'), 'm2', 'kg')}
                    {sl('mp', t('Massa katrol (cakram)', 'Pulley mass (disc)'), 'mp', 'kg', t('0 = katrol ideal tanpa inersia', '0 = ideal pulley without inertia'))}
                    <AtwoodTable p={p} t={R.t} />
                  </>
                ) : (
                  <>
                    {sl('n', t('Tali penopang', 'Supporting rope segments'), 'n', '')}
                    {sl('W', t('Beban', 'Load'), 'W', 'kN')}
                    {sl('eta', t('Efisiensi total', 'Overall efficiency'), 'η', '', t('gesekan tali dan roda', 'rope and sheave friction'))}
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
        [t('ΣM terhadap O (x = 0)', 'ΣM about O (x = 0)'), `${fmt(r.M, 1)} kN·m`],
        [t(`ΣM terhadap A (x = ${fmt(p.xa, 1)})`, `ΣM about A (x = ${fmt(p.xa, 1)})`), `${fmt(a.M, 1)} kN·m`],
        [t('Garis kerja R memotong sumbu di', 'Line of action of R crosses the axis at'), r.xr === null ? t('— (R mendatar / nol)', '— (R horizontal / zero)') : `x = ${fmt(r.xr, 2)} m`],
        [t('Gaya penyeimbang', 'Balancing force'), r.R < 1e-6 ? t('tidak perlu', 'not needed') : `${fmt(r.R, 2)} kN ∠ ${fmt(((r.theta + 180 + 540) % 360) - 180, 1)}°`],
      ]} />
      <small className="slider-hint" style={{ marginTop: 6 }}>{r.R < 1e-6 && Math.abs(r.M) > 1e-6 ? t('R = 0 tetapi ΣM ≠ 0: sistem berupa kopel.', 'R = 0 but ΣM ≠ 0: the system is a couple.') : t('Sistem ekuivalen dengan satu gaya R pada garis kerja di atas; menambah −R di garis itu membuat benda seimbang.', 'The system is equivalent to a single force R on the line of action above; adding −R on that line puts the body in equilibrium.')}</small>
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
        [t('ΣM tumpuan (cw +)', 'ΣM about fulcrum (cw +)'), `${fmt(M, 2)} kN·m`],
        [t('Reaksi tumpuan', 'Fulcrum reaction'), `${fmt(leverReaction(P), 2)} kN`],
        [t('F seimbang (di xe)', 'Balancing F (at xe)'), need === null ? '—' : `${fmt(need, 2)} kN${need < 0 ? t(' (ke atas)', ' (upward)') : ''}`],
        [t('Lengan usaha / lengan W1', 'Effort arm / W1 arm'), arm1 < 0.01 ? '—' : fmt(Math.abs(p.xe - p.xf) / arm1, 2)],
      ]} />
      <small className="slider-hint" style={{ marginTop: 6 }}>{t('Syarat seimbang: ΣFy = 0 (reaksi tumpuan) dan ΣM = 0 terhadap titik mana pun.', 'Equilibrium requires ΣFy = 0 (fulcrum reaction) and ΣM = 0 about any point.')}</small>
    </>
  )
}
function AtwoodTable({ p, t: tm }: { p: Params; t: number }) {
  const o = atwood(p.m1, p.m2, p.mp)
  const tEnd = Math.abs(o.a) < 1e-9 ? 0 : Math.sqrt((2 * STROKE) / Math.abs(o.a))
  return (
    <Tbl rows={[
      ['a', t(`${fmt(o.a, 3)} m/s² (+ = m1 turun)`, `${fmt(o.a, 3)} m/s² (+ = m1 down)`)],
      ['T1 / T2', `${fmt(o.T1, 2)} / ${fmt(o.T2, 2)} N`],
      [t('Penumpu katrol', 'Pulley support'), `${fmt(o.support, 2)} N`],
      [t('t untuk menempuh 2,5 m', 't to travel 2.5 m'), tEnd === 0 ? '—' : `${fmt(tEnd, 2)} s`],
      [t('Energi: ΔEk', 'Energy: ΔKE'), `${fmt(0.5 * (p.m1 + p.m2 + p.mp / 2) * (Math.abs(o.a) * Math.min(tm, tEnd)) ** 2, 2)} J`],
      [t('Energi: −ΔEp', 'Energy: −ΔPE'), `${fmt(Math.abs(p.m1 - p.m2) * G * Math.min(STROKE, 0.5 * Math.abs(o.a) * tm * tm), 2)} J`],
    ]} />
  )
}
function TakalTable({ p }: { p: Params }) {
  const o = takal(p.n, p.W, p.eta)
  return (
    <>
      <Tbl rows={[
        [t('F tarik', 'Pull force F'), `${fmt(o.F, 2)} kN`],
        [t('Keuntungan mekanik nyata', 'Actual mechanical advantage'), fmt(o.ma, 2)],
        [t('Tali ditarik per 1 m angkat', 'Rope pulled per 1 m of lift'), `${fmt(o.pull(1), 0)} m`],
        [t('Kerja masuk per 1 m', 'Input work per 1 m'), t(`${fmt(o.work(1), 1)} kJ (keluar ${fmt(p.W, 0)} kJ)`, `${fmt(o.work(1), 1)} kJ (output ${fmt(p.W, 0)} kJ)`)],
      ]} />
      <small className="slider-hint" style={{ marginTop: 6 }}>{t('Tidak ada mesin yang menghemat kerja: gaya dikecilkan dengan menarik tali lebih panjang.', 'No machine saves work: the force is reduced by pulling a longer length of rope.')}</small>
    </>
  )
}

function Notes({ tab, sys }: { tab: Tab; sys: Sys; moving: boolean }) {
  const concept =
    tab === 'resultan'
      ? [
          t('Sistem gaya bidang ekuivalen dengan satu resultan R = (ΣFx, ΣFy) pada garis kerja yang menghasilkan momen yang sama: x·Ry = ΣM.', 'A plane force system is equivalent to a single resultant R = (ΣFx, ΣFy) acting on a line of action that produces the same moment: x·Ry = ΣM.'),
          t('Poligon gaya (ujung ke pangkal) memperlihatkan resultan sebagai penutup poligon; bila poligon menutup, ΣF = 0.', 'The force polygon (head to tail) shows the resultant as the closing side; if the polygon closes, ΣF = 0.'),
          t('Seimbang membutuhkan ΣFx = 0, ΣFy = 0, dan ΣM = 0. Gaya penyeimbang = −R pada garis kerja R.', 'Equilibrium requires ΣFx = 0, ΣFy = 0, and ΣM = 0. The balancing force = −R on the line of action of R.'),
          t('Dua gaya sama besar berlawanan arah tak segaris membentuk kopel: R = 0 tetapi momen sama di semua titik acuan.', 'Two equal and opposite non-collinear forces form a couple: R = 0 but the moment is the same about every reference point.'),
        ]
      : tab === 'tuas'
        ? [
            t('Momen = gaya × lengan tegak lurus terhadap titik acuan; searah jarum jam diberi tanda positif.', 'Moment = force × perpendicular arm about the reference point; clockwise is taken as positive.'),
            t('Tuas seimbang bila ΣM terhadap tumpuan = 0; reaksi tumpuan menyeimbangkan jumlah semua gaya ke bawah (ΣFy = 0).', 'A lever is balanced when ΣM about the fulcrum = 0; the fulcrum reaction balances the sum of all downward forces (ΣFy = 0).'),
            t('Keuntungan mekanik tuas = lengan usaha / lengan beban: menggeser tumpuan mendekati beban memperkecil usaha yang diperlukan.', 'Mechanical advantage of a lever = effort arm / load arm: moving the fulcrum closer to the load reduces the required effort.'),
            t('Berat batang bekerja di titik beratnya (tengah) dan ikut menjadi momen.', 'The bar weight acts at its centre of gravity (midspan) and also contributes a moment.'),
          ]
        : sys === 'atwood'
          ? [
              t('Mesin Atwood: m1 g − T1 = m1 a, T2 − m2 g = m2 a. Tanpa inersia katrol T1 = T2 dan a = (m1 − m2) g / (m1 + m2).', 'Atwood machine: m1 g − T1 = m1 a, T2 − m2 g = m2 a. Without pulley inertia T1 = T2 and a = (m1 − m2) g / (m1 + m2).'),
              t('Katrol bermassa (cakram) menambah massa ekuivalen mp/2: percepatan lebih kecil dan T1 ≠ T2.', 'A pulley with mass (disc) adds an equivalent mass mp/2: the acceleration is smaller and T1 ≠ T2.'),
              t('Gaya pada penumpu = T1 + T2 (+ berat katrol), lebih kecil dari berat total saat massa bergerak.', 'The force on the support = T1 + T2 (+ pulley weight), less than the total weight while the masses move.'),
              t('Energi: Δ(Ep) yang hilang menjadi energi kinetik massa dan katrol (kolom di tabel).', 'Energy: the lost ΔPE becomes kinetic energy of the masses and pulley (rows in the table).'),
            ]
          : [
              t('Takal ideal dengan n tali penopang: F = W/n, tetapi tali yang ditarik n kali lebih panjang daripada tinggi angkat.', 'An ideal block and tackle with n supporting rope segments: F = W/n, but the rope pulled is n times longer than the lift height.'),
              t('Efisiensi η < 1 (gesekan) menaikkan gaya tarik: F = W/(nη); kerja masuk melebihi kerja keluar.', 'Efficiency η < 1 (friction) increases the pull force: F = W/(nη); input work exceeds output work.'),
              t('Menambah tali penopang menurunkan F dengan hasil menurun karena gesekan bertambah di praktiknya.', 'Adding supporting rope segments reduces F with diminishing returns, because friction increases in practice.'),
              t('Kerja = gaya × jarak dipertahankan: yang dihemat dalam gaya dibayar dalam jarak.', 'Work = force × distance is conserved: what is saved in force is paid for in distance.'),
            ]
  const tryThis =
    tab === 'resultan'
      ? [
          t('Atur F1 = 40 ke bawah di x = 2 dan F2 = 60 ke bawah di x = 7: resultan di x = 5 (pusat gaya).', 'Set F1 = 40 downward at x = 2 and F2 = 60 downward at x = 7: the resultant lies at x = 5 (centre of forces).'),
          t('Beri F1 = F2 berlawanan arah (∠90° dan ∠−90°) pada x berbeda: R = 0 tetapi momen tetap — kopel.', 'Give F1 = F2 in opposite directions (∠90° and ∠−90°) at different x: R = 0 but the moment remains — a couple.'),
          t('Geser titik acuan A sepanjang grafik: ΣM berubah linear dan nol tepat di garis kerja R.', 'Move reference point A along the graph: ΣM varies linearly and is zero exactly on the line of action of R.'),
          t('Cari ketiga gaya yang membentuk poligon tertutup (R ≈ 0, ΣM ≈ 0): benda seimbang.', 'Find three forces that form a closed polygon (R ≈ 0, ΣM ≈ 0): the body is in equilibrium.'),
        ]
      : tab === 'tuas'
        ? [
            t('Tekan "Atur F seimbang": batang menjadi datar dan ΣM = 0.', 'Press "Set balancing F": the bar becomes level and ΣM = 0.'),
            t('Geser tumpuan ke arah beban terberat dan lihat F seimbang turun serta reaksi berubah.', 'Move the fulcrum toward the heaviest load and see the balancing F drop and the reaction change.'),
            t('Beri berat batang 20 kN dengan tumpuan di tengah: batang tidak lagi netral meski beban sama.', 'Give the bar a weight of 20 kN with the fulcrum at midspan: the bar is no longer neutral even with the same loads.'),
            t('Ubah xe mendekati tumpuan: F yang dibutuhkan membesar (lengan kecil).', 'Move xe closer to the fulcrum: the required F increases (short arm).'),
          ]
        : sys === 'atwood'
          ? [
              t('Tekan Mulai dengan m1 = 3, m2 = 2: a = g/5 ≈ 1,96 m/s².', 'Press Start with m1 = 3, m2 = 2: a = g/5 ≈ 1.96 m/s².'),
              t('Naikkan massa katrol ke 5 kg: a turun dan T1 ≠ T2.', 'Raise the pulley mass to 5 kg: a decreases and T1 ≠ T2.'),
              t('Samakan m1 = m2: tidak bergerak, T = mg.', 'Set m1 = m2: no motion, T = mg.'),
              t('Bandingkan ΔEk dan −ΔEp pada tabel: sama (energi kekal).', 'Compare ΔKE and −ΔPE in the table: they are equal (energy is conserved).'),
            ]
          : [
              t('Naikkan n dari 1 ke 8 dan lihat gaya tarik menurun serta tali ditarik lebih panjang.', 'Increase n from 1 to 8 and see the pull force decrease while the rope is pulled longer.'),
              t('Turunkan η ke 0,6: F naik jauh di atas W/n.', 'Lower η to 0.6: F rises well above W/n.'),
              t('Bandingkan kerja masuk dan keluar saat η = 1: sama.', 'Compare input and output work at η = 1: they are equal.'),
              t('Mulai animasi: beban naik 1 m, tali yang ditarik n m.', 'Start the animation: the load rises 1 m while n m of rope is pulled.'),
            ]
  return (
    <div className="notes">
      <div className="card"><h3>{t('Catatan konsep', 'Concept notes')}</h3><ul>{concept.map((c, i) => <li key={i}>{c}</li>)}</ul></div>
      <div className="card"><h3>{t('Coba ini', 'Try this')}</h3><ol>{tryThis.map((c, i) => <li key={i}>{c}</li>)}</ol></div>
    </div>
  )
}
