import { useEffect, useMemo, useRef, useState } from 'react'
import { fmt } from '../../lab/chart'
import { t } from '../../i18n'
import { fitCanvas } from '../../lab/draw'
import { Segmented, Slider } from '../../ui/controls'
import { drawChart } from './charts'
import { clampParams, LOADS, parseQuery, profileOf, RANGES, SOILS, soilById, TABS, toQuery, type Params, type Tab } from './model'
import { drawStage } from './stage'
import { GW, layerIndex, planeForce, poreU, sigApprox, sigmaEff, sigmaV, sigmaZ, type Load, type LoadSpec } from './stress'

export default function SoilStressRoom({ query, onQuery }: { query: string; onQuery: (q: string) => void }) {
  const init = useMemo(() => parseQuery(query), []) // eslint-disable-line react-hooks/exhaustive-deps
  const [tab, setTab] = useState<Tab>(init.tab)
  const [soil, setSoil] = useState(init.soil)
  const [ld, setLd] = useState<Load>(init.ld)
  const [p, setP] = useState<Params>(init.p)
  const stageRef = useRef<HTMLCanvasElement>(null)
  const plotRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => onQuery(toQuery({ tab, soil, ld, p })), [tab, soil, ld, p]) // eslint-disable-line react-hooks/exhaustive-deps

  const P = profileOf(soil, p)
  const spec: LoadSpec = { ld, Q: p.Q, qb: p.qb, B: p.B, L: p.L }

  useEffect(() => {
    const draw = () => {
      const sc = stageRef.current
      const pc = plotRef.current
      if (!sc || !pc) return
      const sg = fitCanvas(sc)
      const pg = fitCanvas(pc)
      drawStage(sg.ctx, sg.w, sg.h, { tab, P, p, spec })
      drawChart(pg.ctx, pg.w, pg.h, { tab, P, p, spec })
    }
    draw()
    const ro = new ResizeObserver(draw)
    if (stageRef.current) ro.observe(stageRef.current)
    return () => ro.disconnect()
  }) // gambar ulang tiap render (statis, murah)

  const set = (key: keyof Params) => (v: number) => setP((o) => clampParams({ ...o, [key]: v }))
  const sl = (key: keyof Params, label: string, symbol: string, unit: string, hint?: string) => (
    <Slider label={label} symbol={symbol} unit={unit} value={p[key]} {...RANGES[key]} onChange={set(key)} hint={hint} />
  )

  return (
    <div className="room">
      <div className="room-bar">
        <a href="#/" className="crumb">
          ← Lobby
        </a>
        <span className="crumb-path">
          Zone {t('Tanah', 'Soil')} › <b>Room Soil Stress</b>
        </span>
        <Segmented value={tab} options={TABS.map((x) => ({ id: x.id, label: x.label, title: x.hint }))} onChange={setTab} />
        <button className="btn ghost sm" onClick={() => navigator.clipboard?.writeText(location.href)} title={t('Salin tautan eksperimen ini (parameter tersimpan di URL)', 'Copy the link to this experiment (parameters are stored in the URL)')}>
          {t('Salin tautan', 'Copy link')}
        </button>
      </div>

      <div className="room-grid">
        <section className="stage-col">
          <div className="card stage-card">
            <canvas ref={stageRef} className="stage" style={{ height: 520 }} />
            <div className="stage-tip wide-only">
              {tab === 'efektif'
                ? t('Geser garis muka air dan kedalaman uji: u hanya muncul di bawah muka air, σ′ = σ − u. Beban merata menaikkan σ dan σ′ sama besar.', 'Move the water table line and the test depth: u appears only below the water table, σ′ = σ − u. A uniform surcharge raises σ and σ′ by the same amount.')
                : t('Isobar Δσz membentuk "bulb" yang makin lebar dan dalam; beban lebar mempengaruhi tanah lebih dalam daripada beban sempit.', 'The Δσz isobars form a "bulb" that gets wider and deeper; a wide load stresses deeper soil than a narrow one.')}
            </div>
          </div>
          <div className="card plot-card">
            <div className="plot-head">
              <b>{tab === 'efektif' ? t("σ′ pada kedalaman uji terhadap posisi muka air", 'σ′ at the test depth vs water table position') : t('Δσz di sumbu dan di kedalaman uji', 'Δσz on the axis and at the test depth')}</b>
              <span style={{ color: 'var(--mute)', fontSize: 13 }}>
                {tab === 'efektif' ? "σ′ = σv − u, u = γw (z − zw)" : ld === 'titik' ? 'Δσz = 3Q z³ / (2π R⁵)' : t('integral Boussinesq; pembanding: sebaran 2:1', 'Boussinesq integral; comparison: 2:1 spread')}
              </span>
            </div>
            <canvas ref={plotRef} className="plot" style={{ height: 290 }} />
          </div>
        </section>

        <aside className="side-col">
          {tab === 'efektif' ? (
            <>
              <div className="card">
                <h3>{t('Profil tanah', 'Soil profile')}</h3>
                <div className="btn-row" style={{ marginTop: 0, marginBottom: 8, flexWrap: 'wrap' }}>
                  {SOILS.map((s) => (
                    <button key={s.id} className={`btn sm ${s.id === soil ? 'primary' : 'ghost'}`} onClick={() => setSoil(s.id)} title={s.note}>
                      {s.label}
                    </button>
                  ))}
                </div>
                <small className="slider-hint" style={{ marginTop: 0, marginBottom: 10 }}>
                  {soilById(soil).note}
                </small>
                {sl('h1', t('Tebal lapis 1', 'Layer 1 thickness'), 'H1', 'm')}
                {sl('h2', t('Tebal lapis 2', 'Layer 2 thickness'), 'H2', 'm', t('lapis 3 sampai kedalaman 15 m', 'layer 3 extends to 15 m depth'))}
              </div>
              <div className="card">
                <h3>{t('Air dan beban', 'Water and load')}</h3>
                {sl('zw', t('Kedalaman muka air tanah', 'Groundwater depth'), 'zw', 'm')}
                {sl('hc', t('Kenaikan kapiler', 'Capillary rise'), 'hc', 'm', t('zona jenuh di atas muka air dengan u negatif (isap)', 'saturated zone above the water table with negative u (suction)'))}
                {sl('q', t('Beban merata di permukaan', 'Surface surcharge'), 'q', 'kPa')}
                {sl('z', t('Kedalaman titik uji', 'Test point depth'), 'z', 'm')}
              </div>
              <div className="card">
                <h3>{t('Pada', 'At')} z = {fmt(p.z, 2)} m</h3>
                <EffTable p={p} soil={soil} />
              </div>
            </>
          ) : (
            <>
              <div className="card">
                <h3>{t('Beban', 'Load')}</h3>
                <Segmented value={ld} options={LOADS.map((x) => ({ id: x.id, label: x.label, title: x.hint }))} onChange={setLd} />
                <div style={{ height: 8 }} />
                {ld === 'titik' ? sl('Q', t('Beban terpusat', 'Concentrated load'), 'Q', 'kN') : sl('qb', t('Tekanan beban', 'Load pressure'), 'q', 'kPa')}
                {ld !== 'titik' && sl('B', t('Lebar beban', 'Load width'), 'B', 'm')}
                {ld === 'persegi' && sl('L', t('Panjang beban', 'Load length'), 'L', 'm', t('penampang digambar melalui sumbu panjang', 'section drawn through the long axis'))}
                {sl('zp', t('Kedalaman titik uji', 'Test point depth'), 'z', 'm')}
              </div>
              <div className="card">
                <h3>{t('Pada', 'At')} z = {fmt(p.zp, 2)} m</h3>
                <BousTable spec={spec} z={p.zp} />
              </div>
            </>
          )}
        </aside>
      </div>
      <Notes tab={tab} ld={ld} />
    </div>
  )
}

function Row({ lab, v, unit, d = 1 }: { lab: string; v: number | null; unit: string; d?: number }) {
  return (
    <tr>
      <th>{lab}</th>
      <td>
        {v === null ? '—' : fmt(v, d)} <small>{unit}</small>
      </td>
    </tr>
  )
}

function EffTable({ p, soil }: { p: Params; soil: string }) {
  const P = profileOf(soil, p)
  const dry = sigmaEff({ ...P, zw: 99, hc: 0 }, p.z)
  const wet = sigmaEff({ ...P, zw: 0, hc: 0 }, p.z)
  return (
    <>
      <table className="readout">
        <tbody>
          <Row lab={t('Lapisan', 'Layer')} v={layerIndex(P, p.z) + 1} unit="" d={0} />
          <Row lab={t('σv total', 'σv total')} v={sigmaV(P, p.z)} unit="kPa" />
          <Row lab={t('u tekanan pori', 'u pore pressure')} v={poreU(P, p.z)} unit="kPa" />
          <Row lab={t('σ′ efektif', 'σ′ effective')} v={sigmaEff(P, p.z)} unit="kPa" />
          <Row lab={t('σ′ jika MAT sangat dalam', 'σ′ if GWT very deep')} v={dry} unit="kPa" />
          <Row lab={t('σ′ jika MAT di permukaan', 'σ′ if GWT at surface')} v={wet} unit="kPa" />
        </tbody>
      </table>
      <small className="slider-hint" style={{ marginTop: 6 }}>
        {t('Penurunan muka air menaikkan σ′ (penurunan tanah); naiknya muka air menurunkannya.', 'Lowering the water table raises σ′ (land subsidence); raising it lowers σ′.')} γw = {GW} kN/m³.
      </small>
    </>
  )
}

function BousTable({ spec, z }: { spec: LoadSpec; z: number }) {
  const sz = sigmaZ(spec, 0, z)
  const ap = sigApprox(spec, z)
  const F = planeForce(spec, z)
  const load = spec.ld === 'titik' ? spec.Q : spec.qb * spec.B
  return (
    <>
      <table className="readout">
        <tbody>
          <Row lab={t('Δσz di sumbu', 'Δσz on axis')} v={sz} unit="kPa" />
          {spec.ld !== 'titik' && <Row lab={t('Faktor pengaruh Δσz / q', 'Influence factor Δσz / q')} v={sz / spec.qb} unit="" d={3} />}
          <Row lab={t('Δσz sebaran 2:1', 'Δσz 2:1 spread')} v={ap} unit="kPa" />
          <Row lab={t('Galat 2:1', '2:1 error')} v={ap === null ? null : ((ap - sz) / sz) * 100} unit="%" />
          <Row lab={spec.ld === 'titik' ? t('Σ gaya di bidang z', 'Σ force on plane z') : t('Σ gaya di bidang z (per m)', 'Σ force on plane z (per m)')} v={F} unit={spec.ld === 'titik' ? 'kN' : 'kN/m'} d={1} />
          <Row lab={t('Beban', 'Load')} v={spec.ld === 'persegi' ? null : load} unit={spec.ld === 'titik' ? 'kN' : 'kN/m'} d={1} />
        </tbody>
      </table>
      <small className="slider-hint" style={{ marginTop: 6 }}>
        {spec.ld === 'persegi' ? t('Persegi: superposisi empat sudut (faktor Fadum).', 'Rectangle: superposition of four corners (Fadum factor).') : t('Integral Δσz di seluruh bidang sama dengan beban: kesetimbangan gaya vertikal.', 'The integral of Δσz over the whole plane equals the load: vertical force equilibrium.')}
      </small>
    </>
  )
}

function Notes({ tab, ld }: { tab: Tab; ld: Load }) {
  const concept =
    tab === 'efektif'
      ? [
          t("Tegangan efektif Terzaghi: σ′ = σ − u. Hanya σ′ yang mengendalikan kuat geser dan penurunan tanah.", "Terzaghi effective stress: σ′ = σ − u. Only σ′ controls soil shear strength and settlement."),
          t('σv dihitung dengan menjumlahkan γ·H tiap lapis; di bawah muka air dipakai γsat. Tekanan pori hidrostatik u = γw (z − zw).', 'σv is computed by summing γ·H of each layer; γsat is used below the water table. Hydrostatic pore pressure u = γw (z − zw).'),
          t('Kapiler: tanah jenuh di atas muka air mengalami u negatif (isap), sehingga σ′ lebih besar di zona itu.', 'Capillarity: saturated soil above the water table has negative u (suction), so σ′ is larger in that zone.'),
          t('Beban merata luas q menambah σv dan σ′ sebesar q (belum ada kelebihan tekanan pori pada kondisi jangka panjang).', 'A wide uniform load q adds q to both σv and σ′ (no excess pore pressure in the long-term condition).'),
        ]
      : [
          ld === 'titik' ? t('Boussinesq titik: Δσz = 3Q z³ / (2π R⁵); di sumbu Δσz = 3Q / (2π z²), turun sebanding 1/z².', 'Boussinesq point load: Δσz = 3Q z³ / (2π R⁵); on the axis Δσz = 3Q / (2π z²), decreasing in proportion to 1/z².') : t('Beban lajur/persegi diperoleh dengan mengintegralkan solusi titik atas luas beban (elastis, setengah-ruang homogen).', 'Strip/rectangular loads are obtained by integrating the point solution over the loaded area (elastic, homogeneous half-space).'),
          t('Bulb tekanan: isobar Δσz/q = 0,1 biasanya dianggap batas pengaruh; lebar B memperdalamnya sekitar 2B.', 'Pressure bulb: the Δσz/q = 0.1 isobar is usually taken as the limit of influence; a width B extends it to about 2B deep.'),
          t('Metode 2:1 menyebar beban pada sudut kira-kira 26,6°: Δσz = qB/(B+z). Cepat, tetapi mengabaikan penurunan di tepi.', 'The 2:1 method spreads the load at roughly 26.6°: Δσz = qB/(B+z). Quick, but ignores the decrease toward the edges.'),
          t('Di bidang mana pun, ∫Δσz dA = beban total: ini uji kesetimbangan di tabel.', 'On any plane, ∫Δσz dA = total load: this is the equilibrium check in the table.'),
        ]
  const tryThis =
    tab === 'efektif'
      ? [
          t("Turunkan muka air dari 2 m ke 10 m: σ′ di z = 8 m naik beberapa puluh kPa (lihat grafik bawah).", "Lower the water table from 2 m to 10 m: σ′ at z = 8 m rises by several tens of kPa (see the lower chart)."),
          t('Pasang kapiler 2 m: u negatif di atas muka air, σ′ naik di zona itu.', 'Set capillary rise to 2 m: u is negative above the water table, and σ′ increases in that zone.'),
          t('Pilih "Pasir homogen": σ′ di bawah muka air tumbuh dengan γ′ ≈ 10,2 kN/m³ (hampir separuh γsat).', 'Choose "Homogeneous sand": σ′ below the water table grows with γ′ ≈ 10.2 kN/m³ (almost half of γsat).'),
          t('Beri q = 100 kPa: σv, σ′ naik 100 di seluruh kedalaman; u tidak berubah.', 'Apply q = 100 kPa: σv and σ′ increase by 100 at all depths; u is unchanged.'),
        ]
      : [
          t('Bandingkan Lajur B = 2 m dan B = 8 m: pada z = 6 m bulb yang lebih lebar menyalurkan Δσz jauh lebih besar.', 'Compare Strip B = 2 m and B = 8 m: at z = 6 m the wider bulb transmits a much larger Δσz.'),
          t('Pilih Persegi dan naikkan L: kurva menuju hasil Lajur (L ≫ B).', 'Choose Rectangle and increase L: the curve approaches the Strip result (L ≫ B).'),
          t('Geser kedalaman uji: pada z = B galat 2:1 kecil, di dangkal atau sangat dalam galat membesar.', 'Move the test depth: at z = B the 2:1 error is small; at shallow or very deep levels the error grows.'),
          t('Pilih Titik: lihat Δσz di sumbu turun tajam ~1/z² dan tabel mengonfirmasi Σ gaya = Q.', 'Choose Point: see Δσz on the axis fall sharply as ~1/z², and the table confirms Σ force = Q.'),
        ]
  return (
    <div className="notes">
      <div className="card">
        <h3>{t('Catatan konsep', 'Concept notes')}</h3>
        <ul>{concept.map((c, i) => <li key={i}>{c}</li>)}</ul>
      </div>
      <div className="card">
        <h3>{t('Coba ini', 'Try this')}</h3>
        <ol>{tryThis.map((c, i) => <li key={i}>{c}</li>)}</ol>
      </div>
    </div>
  )
}
