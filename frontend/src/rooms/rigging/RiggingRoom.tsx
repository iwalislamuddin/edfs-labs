import { useEffect, useMemo, useRef, useState } from 'react'
import { fmt } from '../../lab/chart'
import { fitCanvas } from '../../lab/draw'
import { t } from '../../i18n'
import { Segmented, Slider } from '../../ui/controls'
import { drawChart } from './charts'
import { bridleOf, clampParams, inertia, legsOf, parseQuery, RANGES, spreaderOf, TABS, toQuery, type Params, type Tab } from './model'
import { bridle, E_STEEL, euler, levelL2, RAD, solveLegs, spreader } from './rigging'
import { drawStage } from './stage'

export default function RiggingRoom({ query, onQuery }: { query: string; onQuery: (q: string) => void }) {
  const init = useMemo(() => parseQuery(query), []) // eslint-disable-line react-hooks/exhaustive-deps
  const [tab, setTab] = useState<Tab>(init.tab)
  const [p, setP] = useState<Params>(init.p)
  const stageRef = useRef<HTMLCanvasElement>(null)
  const plotRef = useRef<HTMLCanvasElement>(null)
  const live = useRef({ tab, p })
  live.current = { tab, p }
  // kemiringan yang digambar: mengayun teredam menuju nilai setimbang
  const swing = useRef({ b: bridle(bridleOf(init.p)).beta, v: 0 })

  useEffect(() => onQuery(toQuery({ tab, p })), [tab, p]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let raf = 0
    let last = performance.now()
    const frame = (now: number) => {
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000))
      last = now
      const L = live.current
      const S = swing.current
      const target = bridle(bridleOf(L.p)).beta
      const om = 7, zeta = 0.3
      for (let k = 0; k < 4; k++) {
        S.v += (-om * om * (S.b - target) - 2 * zeta * om * S.v) * (dt / 4)
        S.b += S.v * (dt / 4)
      }
      if (Math.abs(S.b - target) < 0.005 && Math.abs(S.v) < 0.02) { S.b = target; S.v = 0 }
      const sg = fitCanvas(stageRef.current!)
      const pg = fitCanvas(plotRef.current!)
      drawStage(sg.ctx, sg.w, sg.h, { tab: L.tab, p: L.p, beta: S.b })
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
  const level = () => {
    const L2 = levelL2(p.a, p.L1, p.e)
    if (L2 !== null) set('L2')(Math.round(L2 * 1000) / 1000)
  }

  return (
    <div className="room">
      <div className="room-bar">
        <a href="#/" className="crumb">← Lobby</a>
        <span className="crumb-path">Zone Lifting › <b>Room Rigging</b></span>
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
              <b>{tab === 'dua' ? t('Gaya sling terhadap sudut', 'Sling force vs angle') : tab === 'banyak' ? t('Gaya tiap sling terhadap selisih panjang sling 1', 'Force in each sling vs length error of sling 1') : t('Gaya tekan balok terhadap tinggi hook', 'Beam compression vs hook height')}</b>
              <span style={{ color: 'var(--mute)', fontSize: 13 }}>{tab === 'dua' ? 'T = W / (2 sin α)' : tab === 'banyak' ? 'T = k (d·q + Δ)' : 'C = (W/2) / tan α'}</span>
            </div>
            <canvas ref={plotRef} className="plot" style={{ height: 290 }} />
          </div>
        </section>
        <aside className="side-col">
          <div className="card">
            <h3>{t('Beban', 'Load')}</h3>
            {sl('W', t('Berat beban', 'Load weight'), 'W', 'kN')}
            {sl('wll', t('Batas beban kerja per sling', 'Working load limit per sling'), 'WLL', 'kN', t('sling berwarna merah bila gayanya melewati WLL', 'a sling turns red when its force exceeds the WLL'))}
          </div>
          {tab === 'dua' && (
            <>
              <div className="card">
                <h3>{t('Titik angkat dan titik berat', 'Lifting points and centre of gravity')}</h3>
                {sl('a', t('Jarak titik angkat', 'Lifting-point spacing'), 'a', 'm')}
                {sl('e', t('Eksentrisitas titik berat', 'Centre-of-gravity offset'), 'e', 'm', t('0 = tepat di tengah; + = ke kanan', '0 = at the centre; + = to the right'))}
                {sl('hg', t('Titik berat di bawah titik angkat', 'Centre of gravity below lifting points'), 'hg', 'm')}
              </div>
              <div className="card">
                <h3>{t('Sling', 'Slings')}</h3>
                {sl('L1', t('Panjang sling kiri', 'Left sling length'), 'L1', 'm')}
                {sl('L2', t('Panjang sling kanan', 'Right sling length'), 'L2', 'm')}
                <div className="btn-row">
                  <button className="btn ghost sm" onClick={level} title={t('atur L2 sehingga hook tepat di atas titik berat saat beban datar', 'set L2 so the hook is directly above the centre of gravity with the load level')}>{t('Datarkan beban', 'Level the load')}</button>
                  <button className="btn ghost sm" onClick={() => setP((o) => clampParams({ ...o, L2: o.L1 }))}>{t('Samakan panjang', 'Equal lengths')}</button>
                </div>
                <DuaTable p={p} />
              </div>
            </>
          )}
          {tab === 'banyak' && (
            <>
              <div className="card">
                <h3>{t('Susunan', 'Arrangement')}</h3>
                <Segmented value={String(p.n)} options={[{ id: '3', label: t('3 kaki', '3 legs') }, { id: '4', label: t('4 kaki', '4 legs') }]} onChange={(v) => set('n')(Number(v))} />
                {sl('lx', t('Panjang (arah x)', 'Length (x direction)'), 'Lx', 'm')}
                {sl('ly', t('Lebar (arah y)', 'Width (y direction)'), 'Ly', 'm')}
                {sl('h', t('Tinggi hook di atas titik angkat', 'Hook height above lifting points'), 'h', 'm')}
                {sl('ex', t('Eksentrisitas titik berat x', 'Centre-of-gravity offset x'), 'ex', 'm')}
                {sl('ey', t('Eksentrisitas titik berat y', 'Centre-of-gravity offset y'), 'ey', 'm')}
              </div>
              <div className="card">
                <h3>{t('Sling', 'Slings')}</h3>
                {sl('ea', t('Kekakuan aksial sling', 'Sling axial stiffness'), 'EA', 'kN', t('sling kaku lebih peka terhadap selisih panjang', 'stiff slings are more sensitive to length mismatch'))}
                {sl('d1', t('Selisih panjang sling 1', 'Length error of sling 1'), 'Δ1', 'mm', t('+ = lebih pendek dari nominal', '+ = shorter than nominal'))}
                <BanyakTable p={p} />
              </div>
            </>
          )}
          {tab === 'spreader' && (
            <>
              <div className="card">
                <h3>{t('Geometri', 'Geometry')}</h3>
                {sl('a3', t('Panjang balok = jarak titik angkat', 'Beam length = lifting-point spacing'), 'a', 'm')}
                {sl('h3', t('Tinggi hook di atas balok', 'Hook height above the beam'), 'h', 'm')}
                {sl('e3', t('Eksentrisitas titik berat', 'Centre-of-gravity offset'), 'e', 'm')}
              </div>
              <div className="card">
                <h3>{t('Balok spreader', 'Spreader beam')}</h3>
                {sl('wb', t('Berat balok', 'Beam weight'), 'Wb', 'kN')}
                {sl('inr', t('Momen inersia (baja, E = 200 GPa)', 'Moment of inertia (steel, E = 200 GPa)'), 'I', 'cm⁴')}
                <SpreaderTable p={p} />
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
const pct = (T: number, wll: number) => `${fmt((100 * T) / wll, 0)}%`

function DuaTable({ p }: { p: Params }) {
  const o = bridle(bridleOf(p))
  if (o.state === 'geom') return <small className="slider-hint" style={{ marginTop: 8 }}>{t('Sling tidak bisa terpasang dengan panjang ini.', 'The slings cannot be rigged with these lengths.')}</small>
  if (o.state === 'kendur') return <small className="slider-hint" style={{ marginTop: 8 }}>{t('Satu sling kendur: kurangi eksentrisitas atau geser titik angkat.', 'One sling is slack: reduce the offset or move the lifting points.')}</small>
  const tmax = Math.max(o.T1, o.T2)
  return (
    <>
      <Tbl rows={[
        ['T1 / T2', `${fmt(o.T1, 2)} / ${fmt(o.T2, 2)} kN`],
        [t('α1 / α2 (dari horizontal)', 'α1 / α2 (from horizontal)'), `${fmt(90 - o.th1, 1)}° / ${fmt(90 - o.th2, 1)}°`],
        [t('Faktor sudut T maks / (W/2)', 'Angle factor max T / (W/2)'), fmt(tmax / (p.W / 2), 3)],
        [t('Pemakaian WLL', 'WLL utilisation'), pct(tmax, p.wll)],
        [t('Kemiringan beban β', 'Load tilt β'), `${fmt(o.beta, 2)}°`],
        [t('Gaya tekan pada beban', 'Compression in the load'), `${fmt(o.H, 2)} kN`],
        [t('Cek ΣFy', 'Check ΣFy'), `${fmt(o.T1 * Math.cos(o.th1 * RAD) + o.T2 * Math.cos(o.th2 * RAD), 2)} kN`],
      ]} />
      <small className="slider-hint" style={{ marginTop: 6 }}>{t('Komponen vertikal kedua sling selalu berjumlah W; yang membesar saat sling landai adalah komponen horizontalnya.', 'The vertical components of the two slings always add up to W; what grows as the slings flatten is the horizontal component.')}</small>
    </>
  )
}
function BanyakTable({ p }: { p: Params }) {
  const o = solveLegs(legsOf(p))
  const ideal = solveLegs(legsOf(p, 0))
  if (!o.ok) return <small className="slider-hint" style={{ marginTop: 8 }}>{t('Tidak seimbang: kecilkan eksentrisitas titik berat.', 'No equilibrium: reduce the centre-of-gravity offset.')}</small>
  const thMax = Math.max(...o.theta)
  const rows: [string, string][] = o.T.map((T, j) => [`T${j + 1}`, o.slack[j] ? t('kendur', 'slack') : `${fmt(T, 2)} kN · α = ${fmt(90 - o.theta[j], 1)}° · ${pct(T, p.wll)}`])
  rows.push([t('T maks tanpa selisih panjang', 'Max T without length error'), `${fmt(Math.max(...ideal.T), 2)} kN`])
  rows.push([t('Aturan praktis: 2 kaki memikul', 'Rule of thumb: 2 legs carry'), `${fmt(p.W / (2 * Math.cos(thMax * RAD)), 2)} kN`])
  rows.push([t('Regang elastis sling (rata-rata)', 'Elastic sling stretch (mean)'), `${fmt((1000 * ideal.T.reduce((s, T, j) => s + (T * ideal.L[j]) / p.ea, 0)) / p.n, 1)} mm`])
  return (
    <>
      <Tbl rows={rows} />
      <small className="slider-hint" style={{ marginTop: 6 }}>{p.n === 4 ? t('Selisih panjang seukuran regang elastis sling sudah cukup untuk mengendurkan dua kaki: karena itu sling 4 kaki untuk beban kaku biasanya dihitung seolah hanya 2 kaki yang bekerja.', 'A length error about the size of the elastic stretch is enough to slacken two legs: that is why a 4-leg sling on a rigid load is usually rated as if only 2 legs work.') : t('Tiga gaya dari tiga persamaan keseimbangan: tidak ada yang bisa diperebutkan.', 'Three forces from three equilibrium equations: nothing is left to redistribute.')}</small>
    </>
  )
}
function SpreaderTable({ p }: { p: Params }) {
  const o = spreader(spreaderOf(p))
  const pcr = euler(E_STEEL, inertia(p), p.a3)
  const noBeam = spreader({ ...spreaderOf(p), Wb: 0 })
  return (
    <>
      <Tbl rows={[
        [t('Sling bawah V1 / V2', 'Lower slings V1 / V2'), `${fmt(o.V1, 2)} / ${fmt(o.V2, 2)} kN`],
        [t('Sling atas T1 / T2', 'Top slings T1 / T2'), `${fmt(o.T1, 2)} / ${fmt(o.T2, 2)} kN`],
        ['α1 / α2', `${fmt(o.al1, 1)}° / ${fmt(o.al2, 1)}°`],
        [t('Gaya tekan balok C', 'Beam compression C'), `${fmt(o.C, 2)} kN`],
        [t('Tekuk Euler Pcr', 'Euler buckling Pcr'), `${fmt(pcr, 0)} kN`],
        ['Pcr / C', fmt(pcr / Math.max(1e-9, o.C), 2)],
        [t('Beban di hook', 'Hook load'), `${fmt(o.hook, 1)} kN`],
        [t('Tanpa balok: tekan pada beban', 'Without beam: compression in the load'), `${fmt(noBeam.C, 2)} kN`],
      ]} />
      <small className="slider-hint" style={{ marginTop: 6 }}>{t('Pcr di sini Euler murni (sendi–sendi, tanpa faktor keamanan dan imperfeksi); desain nyata memakai kurva kolom.', 'Pcr here is plain Euler (pin-ended, no safety factor or imperfection); real design uses a column curve.')}</small>
    </>
  )
}

function Notes({ tab }: { tab: Tab }) {
  const concept =
    tab === 'dua'
      ? [
          t('Tiga gaya bertemu di hook: W dan dua gaya sling. Komponen vertikal sling menahan W, komponen horizontalnya saling meniadakan.', 'Three forces meet at the hook: W and the two sling forces. The vertical sling components carry W, the horizontal components cancel each other.'),
          t('Sling simetris: T = W / (2 sin α). Pada α = 60° T = 0,58 W; pada 30° T = W; di bawah 30° gaya melonjak sehingga sudut itu dilarang.', 'Symmetric slings: T = W / (2 sin α). At α = 60° T = 0.58 W; at 30° T = W; below 30° the force soars, so that angle is prohibited.'),
          t('Benda yang digantung selalu berputar sampai titik beratnya tepat di bawah hook. Titik berat eksentris berarti beban miring, kecuali panjang sling disesuaikan.', 'A suspended body always rotates until its centre of gravity is directly below the hook. An off-centre centre of gravity means a tilted load, unless the sling lengths are adjusted.'),
          t('Komponen horizontal sling menekan beban di antara titik angkat: beban ramping atau getas bisa menekuk atau retak.', 'The horizontal sling component compresses the load between the lifting points: a slender or brittle load can buckle or crack.'),
        ]
      : tab === 'banyak'
        ? [
            t('Semua sling bertemu di hook, jadi hanya ada 3 persamaan keseimbangan gaya. Tiga kaki: statis tertentu. Empat kaki: satu gaya berlebih (statis tak tentu).', 'All slings meet at the hook, so there are only 3 force-equilibrium equations. Three legs: statically determinate. Four legs: one redundant force (statically indeterminate).'),
            t('Pada 4 kaki pembagian gaya ditentukan oleh kompatibilitas: T = k (d·q + Δ) dengan k = EA/L. Selisih panjang Δ menimbulkan pola gaya diagonal (+, −, +, −).', 'With 4 legs the split is set by compatibility: T = k (d·q + Δ) with k = EA/L. A length error Δ produces a diagonal force pattern (+, −, +, −).'),
            t('Sling hanya bisa menarik. Begitu gaya hitung menjadi negatif, sling itu kendur dan beban dipikul kaki yang tersisa.', 'Slings can only pull. Once a computed force turns negative, that sling goes slack and the remaining legs carry the load.'),
            t('Model ini menganggap panjang sling sudah disetel sehingga beban datar dengan hook di atas titik berat.', 'This model assumes the sling lengths are set so the load hangs level with the hook above the centre of gravity.'),
          ]
        : [
            t('Spreader beam memisahkan dua tugas: sling atas yang miring menghasilkan gaya horizontal, balok menahannya sebagai gaya tekan, dan sling bawah tetap vertikal.', 'A spreader beam separates two jobs: the inclined top slings create a horizontal force, the beam resists it in compression, and the lower slings stay vertical.'),
            t('Gaya tekan C = V / tan α: hook yang rendah (α kecil) membuat C besar. Tanpa balok, gaya yang sama menekan beban itu sendiri.', 'Compression C = V / tan α: a low hook (small α) makes C large. Without the beam, the same force compresses the load itself.'),
            t('Balok tekan gagal karena tekuk, bukan leleh: Pcr = π²EI / L². Menggandakan panjang menurunkan kapasitas menjadi seperempat.', 'A compression beam fails by buckling, not yielding: Pcr = π²EI / L². Doubling the length cuts the capacity to a quarter.'),
            t('Titik berat eksentris membagi sling bawah menurut hukum tuas, dan hook harus digeser ke atas titik berat gabungan agar balok tetap datar.', 'An off-centre centre of gravity splits the lower slings by the lever rule, and the hook must move above the combined centre of gravity to keep the beam level.'),
          ]
  const tryThis =
    tab === 'dua'
      ? [
          t('Pendekkan kedua sling bersama-sama sampai α < 30°: lihat titik di grafik naik tajam dan sling menjadi merah.', 'Shorten both slings together until α < 30°: watch the dots climb steeply on the graph and the slings turn red.'),
          t('Geser titik berat e = 0,5 m: beban miring dan sling di sisi titik berat memikul lebih besar.', 'Shift the centre of gravity to e = 0.5 m: the load tilts and the sling on the heavy side carries more.'),
          t('Tekan "Datarkan beban": L2 berubah, beban datar, tetapi gaya kedua sling tetap tidak sama.', 'Press "Level the load": L2 changes and the load levels, but the two sling forces remain unequal.'),
          t('Turunkan titik berat (hg besar) pada e yang sama: kemiringan mengecil.', 'Lower the centre of gravity (large hg) at the same e: the tilt becomes smaller.'),
        ]
      : tab === 'banyak'
        ? [
            t('Dengan 4 kaki, naikkan Δ1 perlahan: sling 1 dan 3 bertambah, 2 dan 4 berkurang sampai kendur.', 'With 4 legs, raise Δ1 slowly: slings 1 and 3 gain, 2 and 4 lose until they go slack.'),
            t('Bandingkan Δ1 saat sling mulai kendur dengan baris "regang elastis sling".', 'Compare the Δ1 at which slings go slack with the "elastic sling stretch" row.'),
            t('Ganti ke 3 kaki dan ubah Δ1: garis di grafik datar.', 'Switch to 3 legs and change Δ1: the lines on the graph are flat.'),
            t('Turunkan EA: sling lentur lebih memaafkan selisih panjang.', 'Lower EA: flexible slings are more forgiving of length mismatch.'),
          ]
        : [
            t('Turunkan hook dari 3 m ke 1 m: gaya tekan balok naik tiga kali.', 'Lower the hook from 3 m to 1 m: the beam compression triples.'),
            t('Kecilkan I sampai Pcr / C < 1: balok menekuk.', 'Reduce I until Pcr / C < 1: the beam buckles.'),
            t('Geser titik berat e = 1 m: V1 dan V2 mengikuti hukum tuas, hook bergeser.', 'Shift the centre of gravity to e = 1 m: V1 and V2 follow the lever rule and the hook moves.'),
            t('Bandingkan baris "tanpa balok" dengan C: gaya yang sama, hanya berpindah dari beban ke balok.', 'Compare the "without beam" row with C: the same force, just moved from the load to the beam.'),
          ]
  return (
    <div className="notes">
      <div className="card"><h3>{t('Catatan konsep', 'Concept notes')}</h3><ul>{concept.map((c, i) => <li key={i}>{c}</li>)}</ul></div>
      <div className="card"><h3>{t('Coba ini', 'Try this')}</h3><ol>{tryThis.map((c, i) => <li key={i}>{c}</li>)}</ol></div>
    </div>
  )
}
