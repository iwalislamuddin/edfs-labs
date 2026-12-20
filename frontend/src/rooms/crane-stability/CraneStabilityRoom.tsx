import { useEffect, useMemo, useRef, useState } from 'react'
import { fmt } from '../../lab/chart'
import { fitCanvas } from '../../lab/draw'
import { t } from '../../i18n'
import { Segmented, Slider } from '../../ui/controls'
import { drawChart } from './charts'
import { balanceCw, mobile, outriggers, tower, towerAllow, TW } from './crane'
import { clampParams, mobileFlat, mobileOf, parseQuery, RANGES, TABS, toQuery, towerOf, type Params, type Tab } from './model'
import { drawStage } from './stage'

/** Arah guling untuk animasi: +1 ke arah beban/jib, −1 ke belakang, 0 stabil. */
function tipDir(tab: Tab, p: Params): number {
  if (tab === 'mobile') {
    const s = mobile(mobileOf(p)).state
    return s === 'tip' ? 1 : s === 'back' ? -1 : 0
  }
  if (tab === 'tower') {
    const o = tower(towerOf(p))
    return o.state === 'guling' ? Math.sign(o.e) : 0
  }
  return 0
}

export default function CraneStabilityRoom({ query, onQuery }: { query: string; onQuery: (q: string) => void }) {
  const init = useMemo(() => parseQuery(query), []) // eslint-disable-line react-hooks/exhaustive-deps
  const [tab, setTab] = useState<Tab>(init.tab)
  const [p, setP] = useState<Params>(init.p)
  const stageRef = useRef<HTMLCanvasElement>(null)
  const plotRef = useRef<HTMLCanvasElement>(null)
  const live = useRef({ tab, p })
  live.current = { tab, p }
  const tip = useRef({ tau: 0, v: 0 })

  useEffect(() => onQuery(toQuery({ tab, p })), [tab, p]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { tip.current = { tau: 0, v: 0 } }, [tab])

  useEffect(() => {
    let raf = 0
    let last = performance.now()
    const frame = (now: number) => {
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000))
      last = now
      const L = live.current
      const S = tip.current
      const d = tipDir(L.tab, L.p)
      const max = L.tab === 'tower' ? 14 : 24
      if (d !== 0) {
        if (Math.sign(S.tau) === -d) { S.tau = 0; S.v = 0 }
        S.v += d * (6 + 3 * Math.abs(S.tau)) * dt
        S.tau += S.v * dt
        if (Math.abs(S.tau) >= max) { S.tau = d * max; S.v = 0 }
      } else {
        S.v = 0
        S.tau *= Math.exp(-dt * 9)
        if (Math.abs(S.tau) < 0.05) S.tau = 0
      }
      const sg = fitCanvas(stageRef.current!)
      const pg = fitCanvas(plotRef.current!)
      drawStage(sg.ctx, sg.w, sg.h, { tab: L.tab, p: L.p, tau: S.tau })
      drawChart(pg.ctx, pg.w, pg.h, { tab: L.tab, p: L.p })
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [])

  const set = (key: keyof Params) => (v: number) => setP((o) => clampParams({ ...o, [key]: v }))
  const sl = (key: keyof Params, label: string, symbol: string, unit: string, hint?: string) => (
    <Slider label={label} symbol={symbol} unit={unit} value={p[key]} {...RANGES[key]} onChange={set(key)} hint={hint} />
  )
  const craneCard = (
    <div className="card">
      <h3>{t('Crane dan beban', 'Crane and load')}</h3>
      {sl('W', t('Beban angkat (termasuk kait dan rigging)', 'Lifted load (incl. hook and rigging)'), 'W', 'kN')}
      {sl('L', t('Panjang boom', 'Boom length'), 'L', 'm')}
      {sl('phi', t('Sudut boom dari horizontal', 'Boom angle from horizontal'), 'φ', '°', t('boom lebih rebah = radius lebih besar', 'a flatter boom = a larger radius'))}
      {sl('Wc', t('Berat crane (carrier + superstruktur)', 'Crane weight (carrier + superstructure)'), 'Wc', 'kN')}
      {sl('Wcw', t('Kontra-berat', 'Counterweight'), 'Wcw', 'kN')}
    </div>
  )

  return (
    <div className="room">
      <div className="room-bar">
        <a href="#/" className="crumb">← Lobby</a>
        <span className="crumb-path">Zone Lifting › <b>Room Crane Stability</b></span>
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
              <b>{tab === 'mobile' ? t('Kurva kapasitas terhadap radius', 'Capacity vs radius curve') : tab === 'tower' ? t('Beban izin terhadap radius troli', 'Allowable load vs trolley radius') : t('Reaksi outrigger terhadap sudut putar boom', 'Outrigger reactions vs boom slew angle')}</b>
              <span style={{ color: 'var(--mute)', fontSize: 13 }}>{tab === 'mobile' ? 'W_guling = (Ms − Mboom) / (R − b/2)'.replace('guling', t('guling', 'tip')) : tab === 'tower' ? 'e = M / N' : 'R = N/4 ± Mx/(2sx) ± My/(2sy)'}</span>
            </div>
            <canvas ref={plotRef} className="plot" style={{ height: 290 }} />
          </div>
        </section>
        <aside className="side-col">
          {tab === 'mobile' && (
            <>
              {craneCard}
              <div className="card">
                <h3>{t('Tumpuan', 'Support')}</h3>
                {sl('sx', t('Jarak outrigger searah boom', 'Outrigger spacing along the boom'), 'b', 'm')}
                {sl('tilt', t('Kemiringan tanah ke arah beban', 'Ground slope toward the load'), 'θ', '°', t('crane seharusnya datar dalam 1%', 'a crane should be level within 1%'))}
                <MobileTable p={p} />
              </div>
            </>
          )}
          {tab === 'tower' && (
            <>
              <div className="card">
                <h3>{t('Beban dan troli', 'Load and trolley')}</h3>
                {sl('tw', t('Beban angkat', 'Lifted load'), 'W', 'kN')}
                {sl('tr', t('Radius troli', 'Trolley radius'), 'r', 'm')}
                {sl('wind', t('Gaya angin (+ ke arah jib)', 'Wind force (+ toward the jib)'), 'Fw', 'kN', t('resultan di 2/3 tinggi menara', 'resultant at 2/3 of the tower height'))}
              </div>
              <div className="card">
                <h3>{t('Crane dan fondasi', 'Crane and foundation')}</h3>
                {sl('lj', t('Panjang jib', 'Jib length'), 'Lj', 'm')}
                {sl('lc', t('Panjang kontra-jib', 'Counter-jib length'), 'Lc', 'm')}
                {sl('tcw', t('Kontra-berat', 'Counterweight'), 'Wcw', 'kN')}
                <button className="btn ghost sm" onClick={() => set('tcw')(Math.round(balanceCw(towerOf(p)) / 5) * 5)} title={t('momen tanpa beban = −momen dengan beban ini', 'moment without load = −moment with this load')}>{t('Atur kontra-berat seimbang', 'Set balanced counterweight')}</button>
                {sl('th', t('Tinggi menara', 'Tower height'), 'H', 'm')}
                {sl('tb', t('Lebar fondasi (persegi, tebal 1,5 m)', 'Foundation width (square, 1.5 m thick)'), 'B', 'm')}
                <TowerTable p={p} />
              </div>
            </>
          )}
          {tab === 'outrigger' && (
            <>
              {craneCard}
              <div className="card">
                <h3>{t('Outrigger dan tanah', 'Outriggers and ground')}</h3>
                {sl('psi', t('Sudut putar boom', 'Boom slew angle'), 'ψ', '°', t('0° = ke depan, 90° = ke samping kiri', '0° = over the front, 90° = over the left side'))}
                {sl('sx', t('Jarak outrigger memanjang', 'Longitudinal outrigger spacing'), 'sx', 'm')}
                {sl('sy', t('Jarak outrigger melintang', 'Transverse outrigger spacing'), 'sy', 'm')}
                {sl('pad', t('Sisi pelat outrigger (persegi)', 'Outrigger pad side (square)'), 'a', 'm')}
                {sl('qa', t('Daya dukung izin tanah', 'Allowable ground bearing pressure'), 'q izin', 'kPa')}
                <OutTable p={p} />
              </div>
            </>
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

function MobileTable({ p }: { p: Params }) {
  const o = mobile(mobileOf(p))
  const flat = mobile(mobileFlat(p))
  const rows: [string, string][] = [
    [t('Radius kerja R', 'Working radius R'), `${fmt(o.R, 2)} m`],
    [t('Tinggi ujung boom', 'Boom tip height'), `${fmt(o.tipZ, 1)} m`],
    [t('Momen penahan Ms', 'Stabilising moment Ms'), `${fmt(o.Ms, 0)} kN·m`],
    [t('Momen guling Mo', 'Overturning moment Mo'), `${fmt(o.Mo, 0)} kN·m`],
    [t('Beban guling', 'Tipping load'), `${fmt(o.Wtip, 1)} kN`],
    [t('Kapasitas izin (85%)', 'Rated capacity (85%)'), `${fmt(o.rated, 1)} kN`],
    [t('Pemakaian kapasitas', 'Capacity utilisation'), `${fmt((100 * p.W) / Math.max(1e-9, o.rated), 0)}%`],
    [t('R depan / R belakang', 'R front / R rear'), `${fmt(Math.max(0, o.Rf), 0)} / ${fmt(Math.max(0, o.Rr), 0)} kN`],
  ]
  if (p.tilt > 0) rows.push([t('Radius efektif akibat miring', 'Effective radius due to slope'), `${fmt(o.Reff, 2)} m (+${fmt(o.Reff - o.R, 2)})`], [t('Kehilangan kapasitas', 'Capacity lost'), `${fmt(100 * (1 - o.rated / Math.max(1e-9, flat.rated)), 0)}%`])
  return (
    <>
      <Tbl rows={rows} />
      <small className="slider-hint" style={{ marginTop: 6 }}>{t('Hanya batas guling yang dimodelkan. Tabel beban crane nyata juga dibatasi kekuatan boom pada radius kecil.', 'Only the tipping limit is modelled. Real crane load charts are also limited by boom strength at short radius.')}</small>
    </>
  )
}
function TowerTable({ p }: { p: Params }) {
  const tw = towerOf(p)
  const o = tower(tw)
  const none = tower({ ...tw, W: 0 })
  return (
    <>
      <Tbl rows={[
        [t('Gaya vertikal N', 'Vertical force N'), `${fmt(o.N, 0)} kN (${t('fondasi', 'foundation')} ${fmt(o.Wf, 0)})`],
        [t('Momen dasar M (dengan beban)', 'Base moment M (loaded)'), `${fmt(o.M, 0)} kN·m`],
        [t('Momen dasar tanpa beban', 'Base moment unloaded'), `${fmt(none.M, 0)} kN·m`],
        [t('Eksentrisitas e', 'Eccentricity e'), `${fmt(o.e, 2)} m (B/6 = ${fmt(p.tb / 6, 2)})`],
        [t('FS guling', 'Overturning FS'), o.state === 'guling' ? '< 1' : fmt(o.fs, 2)],
        [t('q maks / q min', 'q max / q min'), o.state === 'guling' ? '—' : `${fmt(o.qmax, 0)} / ${fmt(o.qmin, 0)} kPa`],
        [t('Beban izin di radius ini (tanpa angkat)', 'Allowable load at this radius (no uplift)'), `${fmt(towerAllow(tw, tw.r, 1 / 6), 0)} kN`],
      ]} />
      <small className="slider-hint" style={{ marginTop: 6 }}>{t(`Berat sendiri: jib ${TW.wj} kN/m, kontra-jib ${TW.wcj} kN/m, menara ${TW.wt} kN/m, troli ${TW.trolley} kN. Fondasi gravitasi tanpa angkur atau tiang.`, `Self-weight: jib ${TW.wj} kN/m, counter-jib ${TW.wcj} kN/m, tower ${TW.wt} kN/m, trolley ${TW.trolley} kN. Gravity foundation without anchors or piles.`)}</small>
    </>
  )
}
function OutTable({ p }: { p: Params }) {
  const mo = mobile(mobileFlat(p))
  const o = outriggers(mo.N, mo.Mc, p.psi, p.sx, p.sy)
  const A = p.pad * p.pad
  if (o.state === 'guling') return <small className="slider-hint" style={{ marginTop: 8 }}>{t('Terguling: kecilkan beban atau radius, atau lebarkan outrigger.', 'Tips over: reduce the load or radius, or widen the outriggers.')}</small>
  const rows: [string, string][] = o.R.map((R, j) => [`R${j + 1}`, o.lifted[j] ? t('terangkat', 'lifted off') : `${fmt(R, 1)} kN → ${fmt(R / A, 0)} kPa`])
  const rmax = Math.max(...o.R)
  rows.push([t('ΣR (cek = N)', 'ΣR (check = N)'), `${fmt(o.R.reduce((s, v) => s + v, 0), 1)} kN`])
  rows.push([t('R maks / (N/4)', 'Max R / (N/4)'), fmt(rmax / (mo.N / 4), 2)])
  rows.push([t('Sisi pelat minimum', 'Minimum pad side'), `${fmt(Math.sqrt(rmax / p.qa), 2)} m`])
  return (
    <>
      <Tbl rows={rows} />
      <small className="slider-hint" style={{ marginTop: 6 }}>{t('Rangka crane dianggap kaku (distribusi bidang). Kemiringan tanah tidak dipakai di tab ini.', 'The crane frame is assumed rigid (planar distribution). Ground slope is not used in this tab.')}</small>
    </>
  )
}

function Notes({ tab }: { tab: Tab }) {
  const concept =
    tab === 'mobile'
      ? [
          t('Crane terguling terhadap garis outrigger di sisi beban. Semua berat di belakang garis itu menahan (Ms), semua yang di depannya menggulingkan (Mo).', 'A crane tips about the outrigger line on the load side. Every weight behind that line resists (Ms), everything in front of it overturns (Mo).'),
          t('Beban guling = (Ms − momen boom) / (R − b/2): kapasitas turun kira-kira berbanding terbalik dengan radius. Kapasitas izin hanya sebagian dari beban guling (85% di atas outrigger).', 'Tipping load = (Ms − boom moment) / (R − b/2): capacity falls roughly inversely with radius. The rated capacity is only a fraction of the tipping load (85% on outriggers).'),
          t('Tanah miring menggeser beban menjauh: radius efektif bertambah sebesar tinggi ujung boom × sin θ. Boom panjang dan tinggi paling peka.', 'Sloping ground moves the load outward: the effective radius grows by boom-tip height × sin θ. Long, high booms are the most sensitive.'),
          t('Tepat di ambang guling reaksi outrigger belakang nol: seluruh berat crane dan beban berdiri di outrigger depan.', 'Right at the tipping point the rear outrigger reaction is zero: the whole weight of crane and load stands on the front outriggers.'),
        ]
      : tab === 'tower'
        ? [
            t('Kontra-berat tower crane dipilih agar momen di menara kira-kira sama besar berlawanan arah saat kosong dan saat beban penuh.', 'A tower crane counterweight is chosen so the tower moment is roughly equal and opposite when empty and when fully loaded.'),
            t('Fondasi menerima N dan M. Eksentrisitas e = M/N: di dalam inti (e ≤ B/6) seluruh dasar tertekan; di luar inti sebagian terangkat dan q maks melonjak.', 'The foundation receives N and M. Eccentricity e = M/N: inside the kern (e ≤ B/6) the whole base is in compression; outside it part lifts off and q max soars.'),
            t('FS guling = (B/2)/e. Karena momen = beban × radius, beban izin berbentuk hiperbola terhadap radius troli.', 'Overturning FS = (B/2)/e. Since moment = load × radius, the allowable load is a hyperbola in trolley radius.'),
            t('Angin menambah momen tanpa menambah N: kondisi tanpa beban dengan angin dari depan sering menentukan sisi kontra-berat.', 'Wind adds moment without adding N: the unloaded case with wind from the front often governs the counterweight side.'),
          ]
        : [
            t('Berat total N bekerja di titik × yang bergeser e = M/N ke arah boom. Outrigger terdekat dengan titik itu memikul paling besar.', 'The total weight N acts at the × point, shifted e = M/N toward the boom. The outrigger nearest that point carries the most.'),
            t('Rangka kaku di atas empat titik: R = N/4 ± Mx/(2sx) ± My/(2sy). Reaksi terbesar terjadi saat boom mengarah di dekat satu sudut, bukan tegak lurus sisi.', 'A rigid frame on four points: R = N/4 ± Mx/(2sx) ± My/(2sy). The largest reaction occurs with the boom pointing near a corner, not square to a side.'),
            t('Satu outrigger bisa memikul jauh lebih dari seperempat berat total; tekanan tanah = R / luas pelat harus di bawah daya dukung izin.', 'One outrigger can carry far more than a quarter of the total weight; ground pressure = R / pad area must stay below the allowable bearing pressure.'),
            t('Bila reaksi hitung negatif, outrigger itu terangkat dan crane berdiri di tiga titik; bila resultan keluar dari segi empat, crane terguling.', 'If a computed reaction is negative, that outrigger lifts off and the crane stands on three points; if the resultant leaves the rectangle, the crane tips.'),
          ]
  const tryThis =
    tab === 'mobile'
      ? [
          t('Rebahkan boom dari 55° ke 30°: titik bergerak ke kanan pada grafik dan melewati kurva kapasitas.', 'Lower the boom from 55° to 30°: the dot moves right on the graph and crosses the capacity curve.'),
          t('Naikkan beban sampai crane terguling, lalu tambah kontra-berat untuk memulihkannya.', 'Raise the load until the crane tips, then add counterweight to recover it.'),
          t('Boom 40 m pada 70°, lalu miringkan tanah 3°: lihat berapa persen kapasitas yang hilang.', 'Boom 40 m at 70°, then slope the ground 3°: see what percentage of capacity is lost.'),
          t('Beban 0, boom 80°, crane ringan, kontra-berat 400 kN, outrigger 4 m: crane terguling ke belakang.', 'Load 0, boom 80°, light crane, counterweight 400 kN, outriggers 4 m: the crane tips backward.'),
        ]
      : tab === 'tower'
        ? [
            t('Geser troli ke ujung jib dengan beban 40 kN: e keluar dari inti dan fondasi mulai terangkat.', 'Run the trolley to the jib tip with 40 kN: e leaves the kern and the foundation starts to lift.'),
            t('Tekan "Atur kontra-berat seimbang" lalu bandingkan momen dengan dan tanpa beban.', 'Press "Set balanced counterweight" and compare the moments with and without load.'),
            t('Nolkan beban dan beri angin −80 kN: crane kosong justru kritis ke arah kontra-berat.', 'Set the load to zero and apply −80 kN wind: the empty crane is critical toward the counterweight.'),
            t('Kecilkan fondasi ke 4 m: kurva beban izin turun tajam.', 'Shrink the foundation to 4 m: the allowable load curve drops sharply.'),
          ]
        : [
            t('Putar boom 0° → 360°: tiap outrigger bergantian menjadi yang terberat.', 'Slew the boom 0° → 360°: each outrigger takes its turn as the heaviest.'),
            t('Cari sudut dengan R maks: dekat diagonal, bukan 0° atau 90°.', 'Find the angle of maximum R: near the diagonal, not 0° or 90°.'),
            t('Kecilkan pelat ke 0,4 m: tekanan tanah naik empat kali dibanding 0,8 m.', 'Shrink the pad to 0.4 m: ground pressure is four times that of 0.8 m.'),
            t('Naikkan beban dan rebahkan boom sampai satu outrigger terangkat.', 'Raise the load and lower the boom until one outrigger lifts off.'),
          ]
  return (
    <div className="notes">
      <div className="card"><h3>{t('Catatan konsep', 'Concept notes')}</h3><ul>{concept.map((c, i) => <li key={i}>{c}</li>)}</ul></div>
      <div className="card"><h3>{t('Coba ini', 'Try this')}</h3><ol>{tryThis.map((c, i) => <li key={i}>{c}</li>)}</ol></div>
    </div>
  )
}
