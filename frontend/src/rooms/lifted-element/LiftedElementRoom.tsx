import { useEffect, useMemo, useRef, useState } from 'react'
import { fmt } from '../../lab/chart'
import { fitCanvas } from '../../lab/draw'
import { t } from '../../i18n'
import { Segmented, Slider } from '../../ui/controls'
import { drawChart } from './charts'
import { A_OPT, flipAngle, tandem, tiltFor, upend } from './lifted'
import { allow, beamCheck, beamShape, clampParams, parseQuery, RANGES, selfWeight, TABS, tandemOf, toQuery, upendOf, type Params, type Tab } from './model'
import { drawStage } from './stage'

/** Lama animasi menegakkan 0° → 90° (detik). */
const UPEND_TIME = 14

export default function LiftedElementRoom({ query, onQuery }: { query: string; onQuery: (q: string) => void }) {
  const init = useMemo(() => parseQuery(query), []) // eslint-disable-line react-hooks/exhaustive-deps
  const [tab, setTab] = useState<Tab>(init.tab)
  const [p, setP] = useState<Params>(init.p)
  /** sudut upending selama animasi berjalan (null = pakai p.th3) */
  const [anim, setAnim] = useState<number | null>(null)
  const stageRef = useRef<HTMLCanvasElement>(null)
  const plotRef = useRef<HTMLCanvasElement>(null)
  const live = useRef({ tab, p })
  live.current = { tab, p }
  const run = useRef({ on: false, th: 0, tilt: init.p.th })

  useEffect(() => onQuery(toQuery({ tab, p })), [tab, p]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let raf = 0
    let last = performance.now()
    const frame = (now: number) => {
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000))
      last = now
      const L = live.current
      const S = run.current
      // kemiringan tandem yang digambar mengejar nilai slider
      S.tilt += (L.p.th - S.tilt) * Math.min(1, dt * 6)
      if (Math.abs(L.p.th - S.tilt) < 0.01) S.tilt = L.p.th
      if (S.on) {
        S.th += (90 / UPEND_TIME) * dt
        if (S.th >= 90) {
          S.on = false
          setAnim(null)
          setP((o) => ({ ...o, th3: 90 }))
        } else setAnim(S.th)
      }
      const th3 = S.on ? S.th : L.p.th3
      const sg = fitCanvas(stageRef.current!)
      const pg = fitCanvas(plotRef.current!)
      drawStage(sg.ctx, sg.w, sg.h, { tab: L.tab, p: L.p, tilt: S.tilt, th3 })
      drawChart(pg.ctx, pg.w, pg.h, { tab: L.tab, p: L.p, th3 })
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [])

  const stop = () => {
    if (!run.current.on) return
    run.current.on = false
    const th = Math.round(run.current.th)
    setAnim(null)
    setP((o) => ({ ...o, th3: th }))
  }
  const play = () => {
    if (run.current.on) return stop()
    run.current.th = p.th3 >= 90 ? 0 : p.th3
    run.current.on = true
    setAnim(run.current.th)
  }
  const set = (key: keyof Params) => (v: number) => {
    if (run.current.on) stop()
    setP((o) => clampParams({ ...o, [key]: v }))
  }
  const sl = (key: keyof Params, label: string, symbol: string, unit: string, hint?: string) => (
    <Slider label={label} symbol={symbol} unit={unit} value={p[key]} {...RANGES[key]} onChange={set(key)} hint={hint} />
  )
  const pick = (f: number) => () => setP((o) => clampParams({ ...o, f1: f, f2: f }))
  const th3 = anim ?? p.th3
  const playing = anim !== null

  return (
    <div className="room">
      <div className="room-bar">
        <a href="#/" className="crumb">← Lobby</a>
        <span className="crumb-path">Zone Lifting › <b>Room Lifted Element</b></span>
        <Segmented value={tab} options={TABS.map((x) => ({ id: x.id, label: x.label, title: x.hint }))} onChange={(v) => { stop(); setTab(v) }} />
        <button className="btn ghost sm" onClick={() => navigator.clipboard?.writeText(location.href)} title={t('Salin tautan eksperimen ini (parameter tersimpan di URL)', 'Copy the link to this experiment (parameters are stored in the URL)')}>{t('Salin tautan', 'Copy link')}</button>
      </div>
      <div className="room-grid">
        <section className="stage-col">
          <div className="card stage-card">
            <canvas ref={stageRef} className="stage" style={{ height: 520 }} />
          </div>
          <div className="card plot-card">
            <div className="plot-head">
              <b>{tab === 'balok' ? t('Momen terhadap letak titik angkat', 'Moments vs lifting-point position') : tab === 'tandem' ? t('Beban tiap crane terhadap kemiringan', 'Load on each crane vs tilt') : t('Beban crane selama elemen ditegakkan', 'Crane loads while the element is upended')}</b>
              <span style={{ color: 'var(--mute)', fontSize: 13 }}>{tab === 'balok' ? '|M−| = q a² / 2 · M+ = q L² / 8 − q L a / 2' : tab === 'tandem' ? 'R2 = W (e − u1 + d tan θ) / (u2 − u1)' : 'P = W (xG − xT) / (xM − xT)'}</span>
            </div>
            <canvas ref={plotRef} className="plot" style={{ height: 290 }} />
          </div>
        </section>
        <aside className="side-col">
          {tab === 'balok' && (
            <>
              <div className="card">
                <h3>{t('Balok beton pracetak', 'Precast concrete beam')}</h3>
                {sl('L', t('Panjang balok', 'Beam length'), 'L', 'm')}
                {sl('bw', t('Lebar penampang', 'Section width'), 'b', 'm')}
                {sl('hh', t('Tinggi penampang', 'Section depth'), 'h', 'm')}
                {sl('fc', t('Kuat tekan beton saat diangkat', 'Concrete strength at lifting'), "fc′", 'MPa', t('beton muda: fr = 0,62 √fc′ masih kecil', 'young concrete: fr = 0.62 √fc′ is still small'))}
                {sl('daf', t('Faktor dinamis', 'Dynamic factor'), 'DAF', '', t('sentakan saat diangkat dan dipindah', 'jolts while hoisting and handling'))}
              </div>
              <div className="card">
                <h3>{t('Titik angkat dan sling', 'Lifting points and slings')}</h3>
                {sl('f1', t('Titik angkat kiri dari ujung', 'Left lifting point from the end'), 'a1 / L', '')}
                {sl('f2', t('Titik angkat kanan dari ujung', 'Right lifting point from the end'), 'a2 / L', '')}
                <div className="btn-row">
                  <button className="btn ghost sm" onClick={pick(0.207)} title={t('a = 0,207 L: momen negatif dan positif sama besar', 'a = 0.207 L: equal negative and positive moments')}>{t('Titik optimum', 'Optimum points')}</button>
                  <button className="btn ghost sm" onClick={pick(0)}>{t('Di ujung', 'At the ends')}</button>
                </div>
                <Segmented value={String(p.sm)} options={[{ id: '0', label: t('Sling vertikal', 'Vertical slings') }, { id: '1', label: t('Sling miring', 'Inclined slings') }]} onChange={(v) => set('sm')(Number(v))} />
                {p.sm === 1 && sl('hk', t('Tinggi hook di atas balok', 'Hook height above the beam'), 'hk', 'm')}
                <BalokTable p={p} />
              </div>
            </>
          )}
          {tab !== 'balok' && (
            <div className="card">
              <h3>{t('Beban dan crane', 'Load and cranes')}</h3>
              {sl('W', t('Berat beban', 'Load weight'), 'W', 'kN')}
              {sl('c1', tab === 'tandem' ? t('Kapasitas crane 1', 'Crane 1 capacity') : t('Kapasitas crane utama', 'Main crane capacity'), 'C1', 'kN', t('kapasitas tabel beban pada radius kerja', 'load-chart capacity at the working radius'))}
              {sl('c2', tab === 'tandem' ? t('Kapasitas crane 2', 'Crane 2 capacity') : t('Kapasitas crane ekor', 'Tailing crane capacity'), 'C2', 'kN')}
              {sl('kt', t('Faktor reduksi angkat dua crane', 'Two-crane lift reduction factor'), 'k', '%', t('beban izin = k × kapasitas; nilai ini kebijakan proyek, sering 75–80%', 'allowable = k × capacity; a project policy value, often 75–80%'))}
            </div>
          )}
          {tab === 'tandem' && (
            <div className="card">
              <h3>{t('Beban dan titik angkat', 'Load and lifting points')}</h3>
              {sl('lb', t('Panjang beban', 'Load length'), 'L', 'm')}
              {sl('p1', t('Titik angkat 1 dari ujung kiri', 'Lifting point 1 from the left end'), 'p1', 'm')}
              {sl('p2', t('Titik angkat 2 dari ujung kanan', 'Lifting point 2 from the right end'), 'p2', 'm')}
              {sl('e', t('Eksentrisitas titik berat', 'Centre-of-gravity offset'), 'e', 'm', t('+ = ke arah crane 2', '+ = towards crane 2'))}
              {sl('d', t('Titik berat di bawah titik angkat', 'Centre of gravity below the lifting points'), 'd', 'm', t('negatif = titik berat di atas titik angkat', 'negative = centre of gravity above the lifting points'))}
              {sl('th', t('Kemiringan beban', 'Load tilt'), 'θ', '°', t('+ = hook crane 2 lebih tinggi', '+ = crane 2 hook higher'))}
              <div className="btn-row">
                <button className="btn ghost sm" onClick={() => set('th')(0)}>{t('Datarkan', 'Level')}</button>
              </div>
              <TandemTable p={p} />
            </div>
          )}
          {tab === 'tegak' && (
            <div className="card">
              <h3>{t('Elemen dan lug', 'Element and lugs')}</h3>
              {sl('le', t('Panjang elemen', 'Element length'), 'L', 'm')}
              {sl('dia', t('Diameter / tebal elemen', 'Element diameter / depth'), 'D', 'm')}
              {sl('gf', t('Letak titik berat dari dasar', 'Centre of gravity from the base'), 'g / L', '')}
              {sl('mf', t('Letak lug utama dari dasar', 'Main lug position from the base'), 'um / L', '')}
              {sl('rm', t('Lug utama: jarak dari sumbu', 'Main lug: offset from the axis'), 'vm / (D/2)', '', t('0 = trunnion di sumbu; 1 = di sisi atas badan', '0 = trunnion on the axis; 1 = on the top side of the body'))}
              {sl('rt', t('Lug ekor: jarak dari sumbu', 'Tail lug: offset from the axis'), 'vt / (D/2)', '', t('+1 = sisi atas saat rebah; −1 = sisi bawah', '+1 = top side when lying down; −1 = bottom side'))}
              <Slider label={t('Sudut elemen dari horizontal', 'Element angle from horizontal')} symbol="θ" unit="°" value={Math.round(th3)} {...RANGES.th3} onChange={set('th3')} />
              <div className="btn-row">
                <button className="btn sm" onClick={play}>{playing ? t('Jeda', 'Pause') : t('Tegakkan', 'Upend')}</button>
                <button className="btn ghost sm" onClick={() => set('th3')(0)}>{t('Rebahkan', 'Lay down')}</button>
              </div>
              <TegakTable p={p} th={th3} />
            </div>
          )}
        </aside>
      </div>
      <Notes tab={tab} />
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
const pct = (v: number, cap: number) => `${fmt((100 * v) / cap, 0)}%`

function BalokTable({ p }: { p: Params }) {
  const ck = beamCheck(p)
  const o = ck.o
  const sh = beamShape(p)
  const q = selfWeight(p)
  const rows: [string, string][] = [
    [t('Berat sendiri q · berat total W', 'Self-weight q · total weight W'), `${fmt(q, 2)} kN/m · ${fmt(q * p.L, 1)} kN`],
    ['V1 / V2', `${fmt(o.V1, 1)} / ${fmt(o.V2, 1)} kN`],
  ]
  if (p.sm === 1) {
    rows.push(['T1 / T2', `${fmt(o.T1, 1)} / ${fmt(o.T2, 1)} kN`])
    rows.push(['α1 / α2', `${fmt(o.al1, 1)}° / ${fmt(o.al2, 1)}°`])
    rows.push([t('Gaya tekan di antara titik angkat', 'Compression between the lifting points'), `${fmt(o.H, 1)} kN`])
  }
  rows.push(
    [t('M− di titik angkat 1 / 2', 'M− at lifting point 1 / 2'), `${fmt(o.M1, 1)} / ${fmt(o.M2, 1)} kNm`],
    [t('M+ terbesar (letak x)', 'Largest M+ (position x)'), `${fmt(o.Mpos, 1)} kNm (${fmt(o.xpos, 2)} m)`],
    [t('Titik optimum 0,207 L', 'Optimum point 0.207 L'), `${fmt(A_OPT * p.L, 2)} m`],
    [t('Tarik serat atas / bawah × DAF', 'Top / bottom fibre tension × DAF'), `${fmt(Math.max(0, ck.sTop), 2)} / ${fmt(Math.max(0, ck.sBot), 2)} MPa`],
    [t('Modulus runtuh fr = 0,62 √fc′', 'Modulus of rupture fr = 0.62 √fc′'), `${fmt(ck.fr, 2)} MPa`],
    [t('Tarik maks / fr', 'Max tension / fr'), `${fmt(100 * ck.util, 0)}%`],
    [t('Lendutan maks', 'Max deflection'), `${fmt(sh.max * 1000, 2)} mm`],
  )
  return (
    <>
      <Tbl rows={rows} />
      <small className="slider-hint" style={{ marginTop: 6 }}>{t('Penampang dianggap utuh tak bertulang (cek retak). Praktik pracetak biasanya menuntut cadangan terhadap fr, bukan sekadar di bawah 100%.', 'The section is treated as uncracked and unreinforced (cracking check). Precast practice usually requires a margin against fr, not merely staying below 100%.')}</small>
    </>
  )
}
function TandemTable({ p }: { p: Params }) {
  const I = tandemOf(p)
  const o = tandem(I)
  const [a1, a2] = allow(p)
  if (!o.ok) return <small className="slider-hint" style={{ marginTop: 8 }}>{t('Titik berat di luar kedua titik angkat: kurangi kemiringan atau eksentrisitas.', 'The centre of gravity is outside both lifting points: reduce the tilt or the offset.')}</small>
  const lim2 = tiltFor(I, a2), lim1 = tiltFor(I, p.W - a1)
  const lim = (v: number | null) => (v === null ? t('tidak bergantung kemiringan', 'independent of tilt') : Math.abs(v) > 20 ? t('di luar ±20°', 'beyond ±20°') : `${fmt(v, 1)}°`)
  return (
    <>
      <Tbl rows={[
        ['R1 / R2', `${fmt(o.R1, 0)} / ${fmt(o.R2, 0)} kN`],
        [t('Bagian beban', 'Share of the load'), `${pct(o.R1, p.W)} / ${pct(o.R2, p.W)}`],
        [t('Beban izin crane 1 / 2', 'Allowable load crane 1 / 2'), `${fmt(a1, 0)} / ${fmt(a2, 0)} kN`],
        [t('Pemakaian beban izin', 'Allowable utilisation'), `${pct(o.R1, a1)} / ${pct(o.R2, a2)}`],
        [t('Selisih tinggi hook', 'Hook height difference'), `${fmt(o.dh, 2)} m`],
        [t('Kemiringan saat crane 1 mencapai izin', 'Tilt at which crane 1 reaches allowable'), lim(lim1)],
        [t('Kemiringan saat crane 2 mencapai izin', 'Tilt at which crane 2 reaches allowable'), lim(lim2)],
      ]} />
      <small className="slider-hint" style={{ marginTop: 6 }}>{t('Kedua tali angkat dianggap tetap vertikal. Tali yang miring menambah gaya samping pada boom, salah satu alasan angkat dua crane diberi faktor reduksi.', 'Both hoist lines are assumed to stay vertical. An inclined line adds side load on the boom, one reason two-crane lifts get a reduction factor.')}</small>
    </>
  )
}
function TegakTable({ p, th }: { p: Params; th: number }) {
  const I = upendOf(p, th)
  const o = upend(I)
  const o0 = upend(upendOf(p, 0))
  const [a1, a2] = allow(p)
  const fl = flipAngle(I)
  const rows: [string, string][] = [
    [t('Crane utama P', 'Main crane P'), o.state === 'luar' ? t('kendur', 'slack') : `${fmt(o.P, 0)} kN · ${pct(o.P, a1)} ${t('izin', 'of allowable')}`],
    [t('Crane ekor T', 'Tailing crane T'), o.state === 'balik' ? t('kendur', 'slack') : `${fmt(o.T, 0)} kN · ${pct(Math.max(0, o.T), a2)} ${t('izin', 'of allowable')}`],
    [t('Saat rebah (θ = 0): P / T', 'Lying down (θ = 0): P / T'), `${fmt(o0.P, 0)} / ${fmt(o0.T, 0)} kN`],
    [t('Jarak horizontal antar-hook', 'Horizontal hook-to-hook distance'), `${fmt(Math.abs(o.xm - o.xt), 2)} m`],
    [t('Beban ekor nol pada', 'Tail load reaches zero at'), fl === null ? '90°' : `${fmt(fl, 1)}°`],
  ]
  return (
    <>
      <Tbl rows={rows} />
      <small className="slider-hint" style={{ marginTop: 6 }}>{t('Kuasi-statis: kedua tali angkat vertikal, gerak lambat, tanpa ayunan. Faktor reduksi dua crane berlaku selama keduanya memikul beban.', 'Quasi-static: both hoist lines vertical, slow motion, no swing. The two-crane reduction factor applies while both carry load.')}</small>
    </>
  )
}

function Notes({ tab }: { tab: Tab }) {
  const concept =
    tab === 'balok'
      ? [
          t('Saat diangkat, tumpuan balok pindah ke titik angkat. Bagian di luar titik angkat menjadi kantilever: serat ATAS tertarik, kebalikan dari kondisi layan.', 'While lifted, the beam is supported at the lifting points. The parts outside them become cantilevers: the TOP fibre is in tension, the opposite of the service condition.'),
          t('Titik angkat di ujung memberi M+ = qL²/8. Menggeser ke dalam menurunkan M+ tetapi menumbuhkan |M−| = qa²/2. Keduanya sama pada a = 0,207 L, dan momen terbesar tinggal qL²/46,6.', 'Lifting at the ends gives M+ = qL²/8. Moving inwards lowers M+ but grows |M−| = qa²/2. They are equal at a = 0.207 L, and the largest moment drops to qL²/46.6.'),
          t('Elemen pracetak sering diangkat saat beton masih muda: modulus runtuh fr = 0,62 √fc′ kecil, dan sentakan crane memperbesar tegangan lewat faktor dinamis.', 'Precast elements are often lifted while the concrete is young: the modulus of rupture fr = 0.62 √fc′ is small, and crane jolts magnify the stress through the dynamic factor.'),
          t('Sling miring menambah gaya tekan di antara titik angkat. Tekan itu mengurangi tarik lentur di tengah, tetapi memperbesar gaya sling dan membebani angkur angkat secara miring.', 'Inclined slings add compression between the lifting points. That compression reduces the bending tension at midspan, but raises the sling force and loads the lifting anchors at an angle.'),
        ]
      : tab === 'tandem'
        ? [
            t('Dua crane, satu beban: saat datar pembagiannya murni hukum tuas terhadap titik berat. Titik berat yang tidak di tengah berarti satu crane memikul lebih.', 'Two cranes, one load: when level the split is the plain lever rule about the centre of gravity. An off-centre centre of gravity means one crane carries more.'),
            t('Bila satu crane mengangkat lebih cepat, beban miring. Titik berat yang tidak segaris dengan titik angkat ikut bergeser mendatar sejauh d tan θ, dan pembagian beban berubah.', 'If one crane hoists faster, the load tilts. A centre of gravity that is not on the lifting-point line shifts sideways by d tan θ, and the load split changes.'),
            t('Titik berat di bawah titik angkat: beban pindah ke crane yang lebih tinggi. Titik berat di atas titik angkat: beban pindah ke crane yang lebih rendah.', 'Centre of gravity below the lifting points: load moves to the higher crane. Centre of gravity above the lifting points: load moves to the lower crane.'),
            t('Karena pembagian beban bisa berubah tanpa disadari operator, angkat dua crane direncanakan dengan beban izin yang direduksi dan gerak yang disinkronkan.', 'Because the split can change without the operators noticing, two-crane lifts are planned with reduced allowable loads and synchronised motions.'),
          ]
        : [
            t('Elemen panjang ditegakkan dengan dua crane: crane utama di lug atas, crane ekor di dasar. Crane utama mengangkat, crane ekor berjalan mendekat.', 'A long element is upended with two cranes: the main crane on the top lug, the tailing crane at the base. The main crane hoists while the tailing crane travels in.'),
            t('Setiap saat berlaku hukum tuas pada jarak MENDATAR: P (xM − xT) = W (xG − xT). Saat rebah beban terbagi; makin tegak, makin banyak yang pindah ke crane utama.', 'At every instant the lever rule holds on HORIZONTAL distances: P (xM − xT) = W (xG − xT). Lying down the load is shared; the more upright, the more moves to the main crane.'),
            t('Lug ekor di sisi atas (saat rebah) menjaga jarak antar-hook tetap ada sampai tegak, sehingga beban ekor turun mulus ke nol.', 'A tail lug on the top side (when lying down) keeps a hook-to-hook distance right up to vertical, so the tail load falls smoothly to zero.'),
            t('Lug utama di sisi badan (bukan trunnion di sumbu) membuat titik berat melewati bawah lug utama sebelum tegak: beban ekor habis lebih awal dan elemen bisa berayun sendiri.', 'A main lug on the side of the body (not a trunnion on the axis) lets the centre of gravity pass under the main lug before vertical: the tail load runs out early and the element can swing on its own.'),
          ]
  const tryThis =
    tab === 'balok'
      ? [
          t('Tekan "Di ujung", lalu "Titik optimum": momen terbesar turun lebih dari lima kali.', 'Press "At the ends", then "Optimum points": the largest moment drops more than fivefold.'),
          t('Geser a1/L dan a2/L ke 0,30: retak pindah ke serat atas di titik angkat.', 'Move a1/L and a2/L to 0.30: the cracks move to the top fibre at the lifting points.'),
          t('Turunkan fc′ ke 8 MPa (beton umur 1 hari) dan naikkan DAF ke 1,5.', 'Lower fc′ to 8 MPa (one-day-old concrete) and raise the DAF to 1.5.'),
          t('Pilih "Sling miring" dan turunkan hook: gaya sling dan gaya tekan naik, sudut α mengecil.', 'Choose "Inclined slings" and lower the hook: sling force and compression rise, the angle α shrinks.'),
        ]
      : tab === 'tandem'
        ? [
            t('Miringkan beban ke +10°: R2 naik. Lalu ubah d menjadi −1 m: sekarang R2 turun.', 'Tilt the load to +10°: R2 rises. Then change d to −1 m: now R2 falls.'),
            t('Setel d = 0: kedua garis di grafik menjadi datar.', 'Set d = 0: both lines on the graph become flat.'),
            t('Geser titik berat e = 2 m dan cari kemiringan yang membuat crane 2 melewati beban izin.', 'Shift the centre of gravity to e = 2 m and find the tilt at which crane 2 exceeds its allowable load.'),
            t('Naikkan faktor reduksi ke 100%: lihat seberapa tipis cadangan tanpa reduksi.', 'Raise the reduction factor to 100%: see how thin the margin is without it.'),
          ]
        : [
            t('Tekan "Tegakkan" dan ikuti titik di grafik: P naik, T turun sampai nol.', 'Press "Upend" and follow the dots on the graph: P rises, T falls to zero.'),
            t('Geser lug utama ke sisi badan (vm = 1): muncul garis merah "beban ekor nol" sebelum 90°.', 'Move the main lug to the side of the body (vm = 1): a red "tail load zero" line appears before 90°.'),
            t('Pindahkan lug ekor ke sisi bawah (vt = −1) dan tegakkan: di sudut besar crane utama kendur.', 'Move the tail lug to the bottom side (vt = −1) and upend: at large angles the main crane goes slack.'),
            t('Geser titik berat ke arah dasar (g/L = 0,35): crane ekor memikul lebih di awal.', 'Move the centre of gravity towards the base (g/L = 0.35): the tailing crane carries more at the start.'),
          ]
  return (
    <div className="notes">
      <div className="card"><h3>{t('Catatan konsep', 'Concept notes')}</h3><ul>{concept.map((c, i) => <li key={i}>{c}</li>)}</ul></div>
      <div className="card"><h3>{t('Coba ini', 'Try this')}</h3><ol>{tryThis.map((c, i) => <li key={i}>{c}</li>)}</ol></div>
    </div>
  )
}
