import { useEffect, useMemo, useRef, useState } from 'react'
import { fmt } from '../../lab/chart'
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
          Zone Tanah › <b>Room Soil Stress</b>
        </span>
        <Segmented value={tab} options={TABS.map((x) => ({ id: x.id, label: x.label, title: x.hint }))} onChange={setTab} />
        <button className="btn ghost sm" onClick={() => navigator.clipboard?.writeText(location.href)} title="Salin tautan eksperimen ini (parameter tersimpan di URL)">
          Salin tautan
        </button>
      </div>

      <div className="room-grid">
        <section className="stage-col">
          <div className="card stage-card">
            <canvas ref={stageRef} className="stage" style={{ height: 520 }} />
            <div className="stage-tip wide-only">
              {tab === 'efektif'
                ? 'Geser garis muka air dan kedalaman uji: u hanya muncul di bawah muka air, σ′ = σ − u. Beban merata menaikkan σ dan σ′ sama besar.'
                : 'Isobar Δσz membentuk "bulb" yang makin lebar dan dalam; beban lebar mempengaruhi tanah lebih dalam daripada beban sempit.'}
            </div>
          </div>
          <div className="card plot-card">
            <div className="plot-head">
              <b>{tab === 'efektif' ? "σ′ pada kedalaman uji terhadap posisi muka air" : 'Δσz di sumbu dan di kedalaman uji'}</b>
              <span style={{ color: 'var(--mute)', fontSize: 13 }}>
                {tab === 'efektif' ? "σ′ = σv − u, u = γw (z − zw)" : ld === 'titik' ? 'Δσz = 3Q z³ / (2π R⁵)' : 'integral Boussinesq; pembanding: sebaran 2:1'}
              </span>
            </div>
            <canvas ref={plotRef} className="plot" style={{ height: 290 }} />
          </div>
        </section>

        <aside className="side-col">
          {tab === 'efektif' ? (
            <>
              <div className="card">
                <h3>Profil tanah</h3>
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
                {sl('h1', 'Tebal lapis 1', 'H1', 'm')}
                {sl('h2', 'Tebal lapis 2', 'H2', 'm', 'lapis 3 sampai kedalaman 15 m')}
              </div>
              <div className="card">
                <h3>Air dan beban</h3>
                {sl('zw', 'Kedalaman muka air tanah', 'zw', 'm')}
                {sl('hc', 'Kenaikan kapiler', 'hc', 'm', 'zona jenuh di atas muka air dengan u negatif (isap)')}
                {sl('q', 'Beban merata di permukaan', 'q', 'kPa')}
                {sl('z', 'Kedalaman titik uji', 'z', 'm')}
              </div>
              <div className="card">
                <h3>Pada z = {fmt(p.z, 2)} m</h3>
                <EffTable p={p} soil={soil} />
              </div>
            </>
          ) : (
            <>
              <div className="card">
                <h3>Beban</h3>
                <Segmented value={ld} options={LOADS.map((x) => ({ id: x.id, label: x.label, title: x.hint }))} onChange={setLd} />
                <div style={{ height: 8 }} />
                {ld === 'titik' ? sl('Q', 'Beban terpusat', 'Q', 'kN') : sl('qb', 'Tekanan beban', 'q', 'kPa')}
                {ld !== 'titik' && sl('B', 'Lebar beban', 'B', 'm')}
                {ld === 'persegi' && sl('L', 'Panjang beban', 'L', 'm', 'penampang digambar melalui sumbu panjang')}
                {sl('zp', 'Kedalaman titik uji', 'z', 'm')}
              </div>
              <div className="card">
                <h3>Pada z = {fmt(p.zp, 2)} m</h3>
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
          <Row lab="Lapisan" v={layerIndex(P, p.z) + 1} unit="" d={0} />
          <Row lab="σv total" v={sigmaV(P, p.z)} unit="kPa" />
          <Row lab="u tekanan pori" v={poreU(P, p.z)} unit="kPa" />
          <Row lab="σ′ efektif" v={sigmaEff(P, p.z)} unit="kPa" />
          <Row lab="σ′ jika MAT sangat dalam" v={dry} unit="kPa" />
          <Row lab="σ′ jika MAT di permukaan" v={wet} unit="kPa" />
        </tbody>
      </table>
      <small className="slider-hint" style={{ marginTop: 6 }}>
        Penurunan muka air menaikkan σ′ (penurunan tanah); naiknya muka air menurunkannya. γw = {GW} kN/m³.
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
          <Row lab="Δσz di sumbu" v={sz} unit="kPa" />
          {spec.ld !== 'titik' && <Row lab="Faktor pengaruh Δσz / q" v={sz / spec.qb} unit="" d={3} />}
          <Row lab="Δσz sebaran 2:1" v={ap} unit="kPa" />
          <Row lab="Galat 2:1" v={ap === null ? null : ((ap - sz) / sz) * 100} unit="%" />
          <Row lab={spec.ld === 'titik' ? 'Σ gaya di bidang z' : 'Σ gaya di bidang z (per m)'} v={F} unit={spec.ld === 'titik' ? 'kN' : 'kN/m'} d={1} />
          <Row lab="Beban" v={spec.ld === 'persegi' ? null : load} unit={spec.ld === 'titik' ? 'kN' : 'kN/m'} d={1} />
        </tbody>
      </table>
      <small className="slider-hint" style={{ marginTop: 6 }}>
        {spec.ld === 'persegi' ? 'Persegi: superposisi empat sudut (faktor Fadum).' : 'Integral Δσz di seluruh bidang sama dengan beban: kesetimbangan gaya vertikal.'}
      </small>
    </>
  )
}

function Notes({ tab, ld }: { tab: Tab; ld: Load }) {
  const concept =
    tab === 'efektif'
      ? [
          "Tegangan efektif Terzaghi: σ′ = σ − u. Hanya σ′ yang mengendalikan kuat geser dan penurunan tanah.",
          'σv dihitung dengan menjumlahkan γ·H tiap lapis; di bawah muka air dipakai γsat. Tekanan pori hidrostatik u = γw (z − zw).',
          'Kapiler: tanah jenuh di atas muka air mengalami u negatif (isap), sehingga σ′ lebih besar di zona itu.',
          'Beban merata luas q menambah σv dan σ′ sebesar q (belum ada kelebihan tekanan pori pada kondisi jangka panjang).',
        ]
      : [
          ld === 'titik' ? 'Boussinesq titik: Δσz = 3Q z³ / (2π R⁵); di sumbu Δσz = 3Q / (2π z²), turun sebanding 1/z².' : 'Beban lajur/persegi diperoleh dengan mengintegralkan solusi titik atas luas beban (elastis, setengah-ruang homogen).',
          'Bulb tekanan: isobar Δσz/q = 0,1 biasanya dianggap batas pengaruh; lebar B memperdalamnya sekitar 2B.',
          'Metode 2:1 menyebar beban pada sudut kira-kira 26,6°: Δσz = qB/(B+z). Cepat, tetapi mengabaikan penurunan di tepi.',
          'Di bidang mana pun, ∫Δσz dA = beban total: ini uji kesetimbangan di tabel.',
        ]
  const tryThis =
    tab === 'efektif'
      ? [
          "Turunkan muka air dari 2 m ke 10 m: σ′ di z = 8 m naik beberapa puluh kPa (lihat grafik bawah).",
          'Pasang kapiler 2 m: u negatif di atas muka air, σ′ naik di zona itu.',
          'Pilih "Pasir homogen": σ′ di bawah muka air tumbuh dengan γ′ ≈ 10,2 kN/m³ (hampir separuh γsat).',
          'Beri q = 100 kPa: σv, σ′ naik 100 di seluruh kedalaman; u tidak berubah.',
        ]
      : [
          'Bandingkan Lajur B = 2 m dan B = 8 m: pada z = 6 m bulb yang lebih lebar menyalurkan Δσz jauh lebih besar.',
          'Pilih Persegi dan naikkan L: kurva menuju hasil Lajur (L ≫ B).',
          'Geser kedalaman uji: pada z = B galat 2:1 kecil, di dangkal atau sangat dalam galat membesar.',
          'Pilih Titik: lihat Δσz di sumbu turun tajam ~1/z² dan tabel mengonfirmasi Σ gaya = Q.',
        ]
  return (
    <div className="notes">
      <div className="card">
        <h3>Catatan konsep</h3>
        <ul>{concept.map((c, i) => <li key={i}>{c}</li>)}</ul>
      </div>
      <div className="card">
        <h3>Coba ini</h3>
        <ol>{tryThis.map((c, i) => <li key={i}>{c}</li>)}</ol>
      </div>
    </div>
  )
}
