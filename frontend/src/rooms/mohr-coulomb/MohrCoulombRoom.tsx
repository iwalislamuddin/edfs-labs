import { useEffect, useMemo, useRef, useState } from 'react'
import { fmt } from '../../lab/chart'
import { fitCanvas } from '../../lab/draw'
import { Segmented, Slider } from '../../ui/controls'
import { COLS, drawChart } from './charts'
import { clampParams, parseQuery, RANGES, SOILS, soilById, TABS, toQuery, type Drain, type Tab } from './model'
import { advance, computeFits, endOf, measure, newSpecs, type Spec } from './run'
import { dsPeak, dsRes, failureAngle, phiRes, triFail, type Params } from './soil'
import { drawStage } from './stage'

/** Detik per benda uji pada kecepatan 1×. */
const SECONDS = 6

export default function MohrCoulombRoom({ query, onQuery }: { query: string; onQuery: (q: string) => void }) {
  const init = useMemo(() => parseQuery(query), []) // eslint-disable-line react-hooks/exhaustive-deps
  const [tab, setTab] = useState<Tab>(init.tab)
  const [soil, setSoil] = useState(init.soil)
  const [drain, setDrain] = useState<Drain>(init.drain)
  const [p, setP] = useState<Params>(init.p)
  const [, setTick] = useState(0)
  const [stageH, setStageH] = useState(520)

  useEffect(() => onQuery(toQuery({ tab, soil, drain, p })), [tab, soil, drain, p]) // eslint-disable-line react-hooks/exhaustive-deps

  /** Benda uji + status jalan (di luar React, diubah tiap frame). */
  const run = useRef({ specs: newSpecs(p), active: -1, auto: false })
  const stageRef = useRef<HTMLCanvasElement>(null)
  const plotRef = useRef<HTMLCanvasElement>(null)
  const live = useRef({ p, tab, drain })
  live.current = { p, tab, drain }

  // panggung bertumpuk (apparatus di atas diagram) bila sempit: butuh lebih tinggi
  useEffect(() => {
    const c = stageRef.current
    if (!c) return
    const ro = new ResizeObserver(() => setStageH(c.clientWidth >= 640 ? 520 : 820))
    ro.observe(c)
    return () => ro.disconnect()
  }, [])

  const reset = () => {
    run.current = { specs: newSpecs(live.current.p), active: -1, auto: false }
    setTick((t) => t + 1)
  }
  // benda uji baru bila parameter fisik, jumlah, tab, atau drainase berubah
  useEffect(reset, [tab, drain, p.c, p.phi, p.phir, p.dp, p.af, p.ef, p.n, p.smax, p.nz]) // eslint-disable-line react-hooks/exhaustive-deps

  const draw = () => {
    const { p, tab, drain } = live.current
    const sc = stageRef.current
    const pc = plotRef.current
    if (!sc || !pc) return
    const R = run.current
    const sg = fitCanvas(sc)
    const pg = fitCanvas(pc)
    const fits = computeFits(tab, drain, R.specs)
    drawStage(sg.ctx, sg.w, sg.h, { p, tab, drain, specs: R.specs, active: R.active, fits })
    drawChart(pg.ctx, pg.w, pg.h, { p, tab, drain, specs: R.specs, active: R.active })
  }

  useEffect(() => {
    let raf = 0
    let last = performance.now()
    let lastUi = 0
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const L = live.current
      const R = run.current
      if (R.active >= 0) {
        const sp = R.specs[R.active]
        const end = endOf(L.p, L.tab, sp.s)
        advance(L.p, L.tab, L.drain, sp, sp.pos + (end / SECONDS) * dt * L.p.v)
        if (sp.done) {
          const nxt = R.auto ? R.specs.findIndex((s) => !s.done) : -1
          R.active = nxt
          if (nxt < 0) R.auto = false
          setTick((t) => t + 1)
        }
      }
      if (now - lastUi > 90) {
        lastUi = now
        setTick((t) => t + 1)
      }
      draw()
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // ---- aksi ----
  const R = run.current
  const set = (key: keyof Params) => (v: number) => setP((o) => clampParams({ ...o, [key]: v }))
  const choose = (id: string) => {
    const s = soilById(id)
    setSoil(id)
    setDrain(s.drain)
    setP((o) => clampParams({ ...o, ...s.p }))
  }
  const runOne = (i: number) => {
    const sp = R.specs[i]
    if (sp.done) R.specs[i] = { ...newSpecs(p)[i] }
    R.auto = false
    R.active = i
    setTick((t) => t + 1)
  }
  const runNext = () => {
    const i = R.specs.findIndex((s) => !s.done)
    if (i >= 0) runOne(i)
  }
  const runAll = () => {
    run.current = { specs: newSpecs(p), active: 0, auto: true }
    setTick((t) => t + 1)
  }
  const pause = () => {
    R.active = -1
    R.auto = false
    setTick((t) => t + 1)
  }

  const fits = computeFits(tab, drain, R.specs)
  const cu = tab === 'triaksial' && drain === 'cu'
  const allDone = R.specs.every((s) => s.done)
  const soilNote = soilById(soil).note
  const tip =
    tab === 'geser'
      ? 'Tiap benda uji digeser pada σn berbeda. Titik puncak (biru) dan residu (oranye) di diagram kanan membentuk selubung Mohr–Coulomb.'
      : 'Tiap benda uji dikonsolidasi pada σ3, lalu σ1 dinaikkan sampai runtuh. Lingkaran Mohr tiap uji menyinggung satu selubung.'

  return (
    <div className="room">
      <div className="room-bar">
        <a href="#/" className="crumb">
          ← Lobby
        </a>
        <span className="crumb-path">
          Zone Tanah › <b>Room Mohr–Coulomb</b>
        </span>
        <Segmented value={tab} options={TABS.map((x) => ({ id: x.id, label: x.label, title: x.hint }))} onChange={setTab} />
        <button className="btn ghost sm" onClick={() => navigator.clipboard?.writeText(location.href)} title="Salin tautan eksperimen ini (parameter tersimpan di URL)">
          Salin tautan
        </button>
      </div>

      <div className="room-grid">
        <section className="stage-col">
          <div className="card stage-card">
            <canvas ref={stageRef} className="stage" style={{ height: stageH }} />
            <div className="stage-tip wide-only">{tip}</div>
          </div>
          <div className="card plot-card">
            <div className="plot-head">
              <b>{tab === 'geser' ? 'Kurva τ–δ tiap benda uji (puncak lalu residu)' : cu ? 'q–ε dan tekanan pori u–ε tiap benda uji' : 'q–ε dan lintasan tegangan efektif tiap benda uji'}</b>
              <span style={{ color: 'var(--mute)', fontSize: 13 }}>
                {tab === 'geser' ? 'τ = c + σn·tan φ' : cu ? "σ1′ = σ3′·Kp + 2c′√Kp, σ′ = σ − u" : 'σ1 = σ3·tan²(45° + φ/2) + 2c·tan(45° + φ/2)'}
              </span>
            </div>
            <canvas ref={plotRef} className="plot" style={{ height: 290 }} />
          </div>
        </section>

        <aside className="side-col">
          <div className="card">
            <h3>Uji</h3>
            <div className="btn-row" style={{ marginTop: 0 }}>
              {R.active >= 0 ? (
                <button className="btn primary sm" onClick={pause}>
                  Jeda
                </button>
              ) : (
                <button className="btn primary sm" onClick={runNext} disabled={allDone}>
                  {R.specs.some((s) => s.done) ? 'Uji berikutnya' : 'Mulai uji'}
                </button>
              )}
              <button className="btn ghost sm" onClick={runAll} title="jalankan semua benda uji berurutan dari awal">
                Jalankan semua
              </button>
              <button className="btn ghost sm" onClick={reset}>
                Reset
              </button>
            </div>
            <table className="readout" style={{ marginTop: 10 }}>
              <thead>
                <tr>
                  <th />
                  <th>{tab === 'geser' ? 'σn (kPa)' : 'σ3 (kPa)'}</th>
                  <th>status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {R.specs.map((s, i) => (
                  <tr key={s.k}>
                    <th style={{ color: COLS[s.k] }}>● {s.k + 1}</th>
                    <td>{s.s}</td>
                    <td>{s.done ? 'selesai' : R.active === i ? `${Math.round((s.pos / endOf(p, tab, s.s)) * 100)}%` : s.pos > 0 ? 'dijeda' : '—'}</td>
                    <td>
                      <button className="btn ghost sm" onClick={() => runOne(i)} title="jalankan (ulang) benda uji ini">
                        {s.done ? 'Ulang' : 'Uji'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {tab === 'triaksial' && (
              <div style={{ marginTop: 12 }}>
                <Segmented
                  value={drain}
                  options={[
                    { id: 'cd', label: 'Terdrainase (CD)', title: 'katup terbuka, u = 0: tegangan total = efektif' },
                    { id: 'cu', label: 'Tak terdrainase (CU)', title: 'katup tertutup, tekanan pori u diukur: σ′ = σ − u' },
                  ]}
                  onChange={setDrain}
                />
              </div>
            )}
            <Slider label="Kecepatan animasi" symbol="×" unit="" value={p.v} {...RANGES.v} onChange={set('v')} />
          </div>

          <div className="card">
            <h3>Tanah</h3>
            <div className="btn-row" style={{ marginTop: 0, marginBottom: 8, flexWrap: 'wrap' }}>
              {SOILS.map((s) => (
                <button key={s.id} className={`btn sm ${s.id === soil ? 'primary' : 'ghost'}`} onClick={() => choose(s.id)} title={s.note}>
                  {s.label}
                </button>
              ))}
            </div>
            <small className="slider-hint" style={{ marginTop: 0, marginBottom: 10 }}>
              {soilNote}
            </small>
            <Slider label="Kohesi" symbol="c" unit="kPa" value={p.c} {...RANGES.c} onChange={set('c')} />
            <Slider label="Sudut geser dalam puncak" symbol="φ" unit="°" value={p.phi} {...RANGES.phi} onChange={set('phi')} />
            <Slider label="Sudut geser residu" symbol="φr" unit="°" value={p.phir} {...RANGES.phir} onChange={set('phir')} hint="φr = φ: tanpa pelunakan; di bawah φ: ada puncak lalu turun" />
            {tab === 'geser' && <Slider label="Perpindahan di puncak" symbol="δp" unit="mm" value={p.dp} {...RANGES.dp} onChange={set('dp')} hint="tanah padat/kaku: kecil; lepas/lunak: besar" />}
            {tab === 'triaksial' && <Slider label="Regangan aksial di puncak" symbol="εf" unit="%" value={p.ef} {...RANGES.ef} onChange={set('ef')} />}
            {cu && <Slider label="Parameter Skempton saat runtuh" symbol="Af" unit="" value={p.af} {...RANGES.af} onChange={set('af')} hint="Af = Δu/q: > 0 kontraktif (u naik), < 0 dilatan (u turun)" />}
          </div>

          <div className="card">
            <h3>Benda uji</h3>
            <Slider label="Jumlah benda uji" symbol="n" unit="" value={p.n} {...RANGES.n} onChange={set('n')} />
            <Slider label={tab === 'geser' ? 'Tegangan normal terbesar' : 'Tegangan sel terbesar'} symbol={tab === 'geser' ? 'σn,maks' : 'σ3,maks'} unit="kPa" value={p.smax} {...RANGES.smax} onChange={set('smax')} hint={`bertahap: ${R.specs.map((s) => s.s).join(' · ')} kPa`} />
            <Slider label="Sebaran antar benda uji" symbol="" unit="%" value={p.nz} {...RANGES.nz} onChange={set('nz')} hint="0 % = data sempurna: regresi = input" />
          </div>

          <div className="card">
            <h3>Teori vs terukur</h3>
            {tab === 'geser' ? <ShearTable p={p} specs={R.specs} fits={fits} /> : <TriTable p={p} specs={R.specs} fits={fits} cu={cu} />}
          </div>
        </aside>
      </div>

      <Notes tab={tab} cu={cu} />
    </div>
  )
}

// ---------- tabel ----------

type Row = [string, number | null, number | null, string, number?]

function Readout({ rows, first, second }: { rows: Row[]; first: string; second: string }) {
  return (
    <table className="readout">
      <thead>
        <tr>
          <th />
          <th>{first}</th>
          <th>{second}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([lab, a, b, u, d = 1], i) => (
          <tr key={i}>
            <th>{lab}</th>
            <td>
              {a === null ? '—' : fmt(a, d)} <small>{u}</small>
            </td>
            <td>{b === null ? '—' : fmt(b, d)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

type FitsT = ReturnType<typeof computeFits>

function ShearTable({ p, specs, fits }: { p: Params; specs: Spec[]; fits: FitsT }) {
  const rows: Row[] = [
    ['c (puncak)', p.c, fits.main ? fits.main.c : null, 'kPa'],
    ['φ (puncak)', p.phi, fits.main ? fits.main.phi : null, '°'],
    ['R² regresi', null, fits.main ? fits.main.r2 : null, '', 4],
    ['φr (residu)', phiRes(p), fits.resPhi, '°'],
  ]
  const done = specs.filter((s) => s.done)
  return (
    <>
      <Readout rows={rows} first="input" second="regresi" />
      <table className="readout" style={{ marginTop: 10 }}>
        <thead>
          <tr>
            <th>σn</th>
            <th>τp teori</th>
            <th>τp ukur</th>
            <th>τr teori</th>
            <th>τr ukur</th>
          </tr>
        </thead>
        <tbody>
          {specs.map((s) => {
            const m = s.done ? measure(s) : null
            return (
              <tr key={s.k}>
                <th style={{ color: COLS[s.k] }}>{s.s}</th>
                <td>{fmt(dsPeak(p, s.s), 1)}</td>
                <td>{m ? fmt(m.peak, 1) : '—'}</td>
                <td>{fmt(dsRes(p, s.s), 1)}</td>
                <td>{m ? fmt(m.res, 1) : '—'}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <small className="slider-hint" style={{ marginTop: 6 }}>
        {done.length < 2 ? 'Selesaikan minimal dua benda uji untuk regresi (τp terhadap σn).' : 'Regresi kuadrat terkecil τp = c + σn·tan φ; residu melalui titik asal (c = 0).'}
      </small>
    </>
  )
}

function TriTable({ p, specs, fits, cu }: { p: Params; specs: Spec[]; fits: FitsT; cu: boolean }) {
  const phiFit = fits.main ? fits.main.phi : null
  const rows: Row[] = [
    [cu ? "c′" : 'c', p.c, fits.main ? fits.main.c : null, 'kPa'],
    [cu ? "φ′" : 'φ', p.phi, phiFit, '°'],
    ['R² regresi', null, fits.main ? fits.main.r2 : null, '', 4],
    ['θ bidang runtuh = 45° + φ/2', failureAngle(p.phi), phiFit === null ? null : failureAngle(phiFit), '°'],
  ]
  if (cu) {
    rows.push(['ccu (total)', null, fits.total ? fits.total.c : null, 'kPa'], ['φcu (total)', null, fits.total ? fits.total.phi : null, '°'])
  }
  return (
    <>
      <Readout rows={rows} first="input" second="regresi" />
      <table className="readout" style={{ marginTop: 10 }}>
        <thead>
          <tr>
            <th>σ3</th>
            <th>qf teori</th>
            <th>qf ukur</th>
            {cu && <th>uf teori</th>}
            {cu && <th>uf ukur</th>}
          </tr>
        </thead>
        <tbody>
          {specs.map((s) => {
            const m = s.done ? measure(s) : null
            const f = triFail(p, s.s, cu, s.k)
            return (
              <tr key={s.k}>
                <th style={{ color: COLS[s.k] }}>{s.s}</th>
                <td>{fmt(f.q, 1)}</td>
                <td>{m ? fmt(m.peak, 1) : '—'}</td>
                {cu && <td>{fmt(f.u, 1)}</td>}
                {cu && <td>{m ? fmt(m.uPeak, 1) : '—'}</td>}
              </tr>
            )
          })}
        </tbody>
      </table>
      <small className="slider-hint" style={{ marginTop: 6 }}>
        {cu
          ? 'Selubung efektif memberi c′ dan φ′ sebenarnya; selubung total (φcu) lebih landai karena u menggeser lingkaran ke kiri.'
          : 'Garis singgung semua lingkaran memberi c dan φ; titik singgung berada di 2θ = 90° + φ dari σ1.'}
      </small>
    </>
  )
}

// ---------- catatan ----------

function Notes({ tab, cu }: { tab: Tab; cu: boolean }) {
  const concept: string[] =
    tab === 'geser'
      ? [
          'Kriteria Mohr–Coulomb: kuat geser τf = c + σn·tan φ. Dari beberapa uji pada σn berbeda, garis lurus τp–σn memberi c (intersep) dan φ (kemiringan).',
          'Tanah padat atau lempung terkonsolidasi lebih menunjukkan puncak, lalu turun ke kuat residu τr = σn·tan φr (c hilang). Tanah lepas atau lempung NC hampir tanpa puncak.',
          'Bidang geser pada kotak dipaksa horizontal; tegangan lain di benda uji tidak diketahui, sehingga lingkaran Mohr tidak bisa digambar penuh — itu keterbatasan uji ini.',
          'Sebaran antar benda uji membuat titik tidak tepat segaris: regresi menyerap sebaran, R² < 1. Semakin banyak benda uji dan rentang σn lebih lebar, semakin pasti c dan φ.',
        ]
      : cu
        ? [
            'Tak terdrainase (CU): u berubah saat q naik. Tegangan efektif σ′ = σ − u; lingkaran efektif (putus-putus) bergeser ke kiri dari lingkaran total dan menyinggung selubung c′, φ′.',
            'Lingkaran total dan efektif berdiameter sama (q), hanya posisinya berbeda sebesar u; karena itu selubung total (φcu) lebih landai daripada φ′ dan bergantung pada Af.',
            'Af > 0 (kontraktif): u positif, σ3′ turun, q gagal lebih kecil. Af < 0 (dilatan): u turun, kekuatan naik.',
            'Bidang runtuh membentuk sudut 45° + φ′/2 terhadap bidang utama besar; di lingkaran Mohr titik singgungnya berada di 2θ = 90° + φ′ dari titik σ1′.',
          ]
        : [
            'Terdrainase (CD): u = 0 sehingga tegangan total = efektif; σ1f = σ3·tan²(45° + φ/2) + 2c·tan(45° + φ/2).',
            'Selubung keruntuhan adalah garis singgung semua lingkaran Mohr runtuh; titik singgung memberi tegangan pada bidang runtuh.',
            'Bidang runtuh membentuk sudut 45° + φ/2 terhadap bidang utama besar (horizontal pada benda uji), dan 2θ = 90° + φ pada lingkaran Mohr.',
            'Pelunakan pasca-puncak (φr < φ) tampak pada kurva q–ε; lintasan tegangan efektif naik sampai garis Kf lalu berhenti di sana.',
          ]
  const tryThis: string[] =
    tab === 'geser'
      ? [
          'Tekan "Jalankan semua" dan amati titik puncak/residu terbentuk satu per satu; bandingkan c dan φ regresi dengan input di tabel.',
          'Naikkan sebaran ke 8 %: titik menyebar, R² turun, c bisa meleset puluhan persen sementara φ masih dekat.',
          'Pilih Pasir padat lalu Pasir lepas: lihat puncak kuat pada pasir padat dan φr kritis di bawah φ.',
          'Set φr = φ dan c = 0: garis puncak dan residu berimpit (tanpa pelunakan).',
        ]
      : [
          'Jalankan semua dan perhatikan lingkaran Mohr tumbuh sampai menyinggung selubung hijau; sudut 2θ ditandai di benda uji terakhir.',
          'Ubah φ dan lihat bidang runtuh di benda uji berputar (45° + φ/2); pasir padat φ = 40° → 65°.',
          'Beralih ke Tak terdrainase (CU): lingkaran efektif bergeser ke kiri sebesar u; bandingkan φcu dengan φ′ di tabel.',
          'Pada CU, ubah Af dari −0,1 ke 1,5: kuat q turun drastis walau c′ dan φ′ tidak berubah — kuat tak terdrainase tergantung u.',
        ]
  return (
    <div className="notes">
      <div className="card">
        <h3>Catatan konsep</h3>
        <ul>
          {concept.map((c, i) => (
            <li key={i}>{c}</li>
          ))}
        </ul>
      </div>
      <div className="card">
        <h3>Coba ini</h3>
        <ol>
          {tryThis.map((c, i) => (
            <li key={i}>{c}</li>
          ))}
        </ol>
      </div>
    </div>
  )
}
