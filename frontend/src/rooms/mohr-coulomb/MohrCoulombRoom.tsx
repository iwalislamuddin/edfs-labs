import { useEffect, useMemo, useRef, useState } from 'react'
import { fmt } from '../../lab/chart'
import { fitCanvas } from '../../lab/draw'
import { Segmented, Slider } from '../../ui/controls'
import { COLS, drawChart } from './charts'
import { clampParams, parseQuery, RANGES, SOILS, soilById, TABS, toQuery, type Drain, type Tab } from './model'
import { advance, computeFits, endOf, measure, newSpecs, type Spec } from './run'
import { dsPeak, dsRes, failureAngle, phiRes, triFail, type Params } from './soil'
import { drawStage } from './stage'
import { t } from '../../i18n'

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
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000))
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
      ? t('Tiap benda uji digeser pada σn berbeda. Titik puncak (biru) dan residu (oranye) di diagram kanan membentuk selubung Mohr–Coulomb.', 'Each specimen is sheared at a different σn. The peak (blue) and residual (orange) points in the right-hand diagram form the Mohr–Coulomb envelope.')
      : t('Tiap benda uji dikonsolidasi pada σ3, lalu σ1 dinaikkan sampai runtuh. Lingkaran Mohr tiap uji menyinggung satu selubung.', 'Each specimen is consolidated at σ3, then σ1 is raised to failure. The Mohr circle of each test is tangent to a single envelope.')

  return (
    <div className="room">
      <div className="room-bar">
        <a href="#/" className="crumb">
          ← Lobby
        </a>
        <span className="crumb-path">
          {t('Zone Tanah', 'Zone Soil')} › <b>Room Mohr–Coulomb</b>
        </span>
        <Segmented value={tab} options={TABS.map((x) => ({ id: x.id, label: x.label, title: x.hint }))} onChange={setTab} />
        <button className="btn ghost sm" onClick={() => navigator.clipboard?.writeText(location.href)} title={t('Salin tautan eksperimen ini (parameter tersimpan di URL)', 'Copy the link to this experiment (parameters are stored in the URL)')}>
          {t('Salin tautan', 'Copy link')}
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
              <b>{tab === 'geser' ? t('Kurva τ–δ tiap benda uji (puncak lalu residu)', 'τ–δ curve of each specimen (peak then residual)') : cu ? t('q–ε dan tekanan pori u–ε tiap benda uji', 'q–ε and pore pressure u–ε of each specimen') : t('q–ε dan lintasan tegangan efektif tiap benda uji', 'q–ε and effective stress path of each specimen')}</b>
              <span style={{ color: 'var(--mute)', fontSize: 13 }}>
                {tab === 'geser' ? 'τ = c + σn·tan φ' : cu ? "σ1′ = σ3′·Kp + 2c′√Kp, σ′ = σ − u" : 'σ1 = σ3·tan²(45° + φ/2) + 2c·tan(45° + φ/2)'}
              </span>
            </div>
            <canvas ref={plotRef} className="plot" style={{ height: 290 }} />
          </div>
        </section>

        <aside className="side-col">
          <div className="card">
            <h3>{t('Uji', 'Test')}</h3>
            <div className="btn-row" style={{ marginTop: 0 }}>
              {R.active >= 0 ? (
                <button className="btn primary sm" onClick={pause}>
                  {t('Jeda', 'Pause')}
                </button>
              ) : (
                <button className="btn primary sm" onClick={runNext} disabled={allDone}>
                  {R.specs.some((s) => s.done) ? t('Uji berikutnya', 'Next test') : t('Mulai uji', 'Start test')}
                </button>
              )}
              <button className="btn ghost sm" onClick={runAll} title={t('jalankan semua benda uji berurutan dari awal', 'run all specimens in sequence from the start')}>
                {t('Jalankan semua', 'Run all')}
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
                  <th>{t('status', 'status')}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {R.specs.map((s, i) => (
                  <tr key={s.k}>
                    <th style={{ color: COLS[s.k] }}>● {s.k + 1}</th>
                    <td>{s.s}</td>
                    <td>{s.done ? t('selesai', 'done') : R.active === i ? `${Math.round((s.pos / endOf(p, tab, s.s)) * 100)}%` : s.pos > 0 ? t('dijeda', 'paused') : '—'}</td>
                    <td>
                      <button className="btn ghost sm" onClick={() => runOne(i)} title={t('jalankan (ulang) benda uji ini', 'run (re-run) this specimen')}>
                        {s.done ? t('Ulang', 'Redo') : t('Uji', 'Test')}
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
                    { id: 'cd', label: t('Terdrainase (CD)', 'Drained (CD)'), title: t('katup terbuka, u = 0: tegangan total = efektif', 'valve open, u = 0: total stress = effective') },
                    { id: 'cu', label: t('Tak terdrainase (CU)', 'Undrained (CU)'), title: t('katup tertutup, tekanan pori u diukur: σ′ = σ − u', 'valve closed, pore pressure u measured: σ′ = σ − u') },
                  ]}
                  onChange={setDrain}
                />
              </div>
            )}
            <Slider label={t('Kecepatan animasi', 'Animation speed')} symbol="×" unit="" value={p.v} {...RANGES.v} onChange={set('v')} />
          </div>

          <div className="card">
            <h3>{t('Tanah', 'Soil')}</h3>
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
            <Slider label={t('Kohesi', 'Cohesion')} symbol="c" unit="kPa" value={p.c} {...RANGES.c} onChange={set('c')} />
            <Slider label={t('Sudut geser dalam puncak', 'Peak friction angle')} symbol="φ" unit="°" value={p.phi} {...RANGES.phi} onChange={set('phi')} />
            <Slider label={t('Sudut geser residu', 'Residual friction angle')} symbol="φr" unit="°" value={p.phir} {...RANGES.phir} onChange={set('phir')} hint={t('φr = φ: tanpa pelunakan; di bawah φ: ada puncak lalu turun', 'φr = φ: no softening; below φ: peak then drop')} />
            {tab === 'geser' && <Slider label={t('Perpindahan di puncak', 'Displacement at peak')} symbol="δp" unit="mm" value={p.dp} {...RANGES.dp} onChange={set('dp')} hint={t('tanah padat/kaku: kecil; lepas/lunak: besar', 'dense/stiff soil: small; loose/soft: large')} />}
            {tab === 'triaksial' && <Slider label={t('Regangan aksial di puncak', 'Axial strain at peak')} symbol="εf" unit="%" value={p.ef} {...RANGES.ef} onChange={set('ef')} />}
            {cu && <Slider label={t('Parameter Skempton saat runtuh', 'Skempton parameter at failure')} symbol="Af" unit="" value={p.af} {...RANGES.af} onChange={set('af')} hint={t('Af = Δu/q: > 0 kontraktif (u naik), < 0 dilatan (u turun)', 'Af = Δu/q: > 0 contractive (u rises), < 0 dilatant (u falls)')} />}
          </div>

          <div className="card">
            <h3>{t('Benda uji', 'Specimens')}</h3>
            <Slider label={t('Jumlah benda uji', 'Number of specimens')} symbol="n" unit="" value={p.n} {...RANGES.n} onChange={set('n')} />
            <Slider label={tab === 'geser' ? t('Tegangan normal terbesar', 'Largest normal stress') : t('Tegangan sel terbesar', 'Largest cell stress')} symbol={tab === 'geser' ? 'σn,maks' : 'σ3,maks'} unit="kPa" value={p.smax} {...RANGES.smax} onChange={set('smax')} hint={t(`bertahap: ${R.specs.map((s) => s.s).join(' · ')} kPa`, `stepped: ${R.specs.map((s) => s.s).join(' · ')} kPa`)} />
            <Slider label={t('Sebaran antar benda uji', 'Scatter between specimens')} symbol="" unit="%" value={p.nz} {...RANGES.nz} onChange={set('nz')} hint={t('0 % = data sempurna: regresi = input', '0 % = perfect data: regression = input')} />
          </div>

          <div className="card">
            <h3>{t('Teori vs terukur', 'Theory vs measured')}</h3>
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
    [t('c (puncak)', 'c (peak)'), p.c, fits.main ? fits.main.c : null, 'kPa'],
    [t('φ (puncak)', 'φ (peak)'), p.phi, fits.main ? fits.main.phi : null, '°'],
    [t('R² regresi', 'R² regression'), null, fits.main ? fits.main.r2 : null, '', 4],
    [t('φr (residu)', 'φr (residual)'), phiRes(p), fits.resPhi, '°'],
  ]
  const done = specs.filter((s) => s.done)
  return (
    <>
      <Readout rows={rows} first={t('input', 'input')} second={t('regresi', 'regression')} />
      <table className="readout" style={{ marginTop: 10 }}>
        <thead>
          <tr>
            <th>σn</th>
            <th>{t('τp teori', 'τp theory')}</th>
            <th>{t('τp ukur', 'τp meas.')}</th>
            <th>{t('τr teori', 'τr theory')}</th>
            <th>{t('τr ukur', 'τr meas.')}</th>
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
        {done.length < 2 ? t('Selesaikan minimal dua benda uji untuk regresi (τp terhadap σn).', 'Complete at least two specimens for the regression (τp against σn).') : t('Regresi kuadrat terkecil τp = c + σn·tan φ; residu melalui titik asal (c = 0).', 'Least-squares regression τp = c + σn·tan φ; residual passes through the origin (c = 0).')}
      </small>
    </>
  )
}

function TriTable({ p, specs, fits, cu }: { p: Params; specs: Spec[]; fits: FitsT; cu: boolean }) {
  const phiFit = fits.main ? fits.main.phi : null
  const rows: Row[] = [
    [cu ? "c′" : 'c', p.c, fits.main ? fits.main.c : null, 'kPa'],
    [cu ? "φ′" : 'φ', p.phi, phiFit, '°'],
    [t('R² regresi', 'R² regression'), null, fits.main ? fits.main.r2 : null, '', 4],
    [t('θ bidang runtuh = 45° + φ/2', 'θ failure plane = 45° + φ/2'), failureAngle(p.phi), phiFit === null ? null : failureAngle(phiFit), '°'],
  ]
  if (cu) {
    rows.push([t('ccu (total)', 'ccu (total)'), null, fits.total ? fits.total.c : null, 'kPa'], ['φcu (total)', null, fits.total ? fits.total.phi : null, '°'])
  }
  return (
    <>
      <Readout rows={rows} first={t('input', 'input')} second={t('regresi', 'regression')} />
      <table className="readout" style={{ marginTop: 10 }}>
        <thead>
          <tr>
            <th>σ3</th>
            <th>{t('qf teori', 'qf theory')}</th>
            <th>{t('qf ukur', 'qf meas.')}</th>
            {cu && <th>{t('uf teori', 'uf theory')}</th>}
            {cu && <th>{t('uf ukur', 'uf meas.')}</th>}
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
          ? t('Selubung efektif memberi c′ dan φ′ sebenarnya; selubung total (φcu) lebih landai karena u menggeser lingkaran ke kiri.', 'The effective envelope gives the true c′ and φ′; the total envelope (φcu) is flatter because u shifts the circles to the left.')
          : t('Garis singgung semua lingkaran memberi c dan φ; titik singgung berada di 2θ = 90° + φ dari σ1.', 'The line tangent to all circles gives c and φ; the tangent point lies at 2θ = 90° + φ from σ1.')}
      </small>
    </>
  )
}

// ---------- catatan ----------

function Notes({ tab, cu }: { tab: Tab; cu: boolean }) {
  const concept: string[] =
    tab === 'geser'
      ? [
          t('Kriteria Mohr–Coulomb: kuat geser τf = c + σn·tan φ. Dari beberapa uji pada σn berbeda, garis lurus τp–σn memberi c (intersep) dan φ (kemiringan).', 'Mohr–Coulomb criterion: shear strength τf = c + σn·tan φ. From several tests at different σn, the straight line τp–σn gives c (intercept) and φ (slope).'),
          t('Tanah padat atau lempung terkonsolidasi lebih menunjukkan puncak, lalu turun ke kuat residu τr = σn·tan φr (c hilang). Tanah lepas atau lempung NC hampir tanpa puncak.', 'Dense soil or overconsolidated clay shows a peak, then drops to the residual strength τr = σn·tan φr (c vanishes). Loose soil or NC clay shows almost no peak.'),
          t('Bidang geser pada kotak dipaksa horizontal; tegangan lain di benda uji tidak diketahui, sehingga lingkaran Mohr tidak bisa digambar penuh — itu keterbatasan uji ini.', 'The shear plane in the box is forced to be horizontal; the other stresses in the specimen are unknown, so the Mohr circle cannot be drawn in full — a limitation of this test.'),
          t('Sebaran antar benda uji membuat titik tidak tepat segaris: regresi menyerap sebaran, R² < 1. Semakin banyak benda uji dan rentang σn lebih lebar, semakin pasti c dan φ.', 'Scatter between specimens means the points are not exactly collinear: the regression absorbs the scatter, R² < 1. The more specimens and the wider the σn range, the better c and φ are determined.'),
        ]
      : cu
        ? [
            t('Tak terdrainase (CU): u berubah saat q naik. Tegangan efektif σ′ = σ − u; lingkaran efektif (putus-putus) bergeser ke kiri dari lingkaran total dan menyinggung selubung c′, φ′.', 'Undrained (CU): u changes as q rises. Effective stress σ′ = σ − u; the effective circle (dashed) shifts left of the total circle and touches the c′, φ′ envelope.'),
            t('Lingkaran total dan efektif berdiameter sama (q), hanya posisinya berbeda sebesar u; karena itu selubung total (φcu) lebih landai daripada φ′ dan bergantung pada Af.', 'The total and effective circles have the same diameter (q) and differ only in position by u; hence the total envelope (φcu) is flatter than φ′ and depends on Af.'),
            t('Af > 0 (kontraktif): u positif, σ3′ turun, q gagal lebih kecil. Af < 0 (dilatan): u turun, kekuatan naik.', 'Af > 0 (contractive): u positive, σ3′ decreases, q at failure is smaller. Af < 0 (dilatant): u decreases, strength increases.'),
            t('Bidang runtuh membentuk sudut 45° + φ′/2 terhadap bidang utama besar; di lingkaran Mohr titik singgungnya berada di 2θ = 90° + φ′ dari titik σ1′.', 'The failure plane makes an angle 45° + φ′/2 with the major principal plane; on the Mohr circle the tangent point lies at 2θ = 90° + φ′ from the σ1′ point.'),
          ]
        : [
            t('Terdrainase (CD): u = 0 sehingga tegangan total = efektif; σ1f = σ3·tan²(45° + φ/2) + 2c·tan(45° + φ/2).', 'Drained (CD): u = 0 so total stress = effective; σ1f = σ3·tan²(45° + φ/2) + 2c·tan(45° + φ/2).'),
            t('Selubung keruntuhan adalah garis singgung semua lingkaran Mohr runtuh; titik singgung memberi tegangan pada bidang runtuh.', 'The failure envelope is the line tangent to all failure Mohr circles; the tangent point gives the stresses on the failure plane.'),
            t('Bidang runtuh membentuk sudut 45° + φ/2 terhadap bidang utama besar (horizontal pada benda uji), dan 2θ = 90° + φ pada lingkaran Mohr.', 'The failure plane makes an angle 45° + φ/2 with the major principal plane (horizontal in the specimen), and 2θ = 90° + φ on the Mohr circle.'),
            t('Pelunakan pasca-puncak (φr < φ) tampak pada kurva q–ε; lintasan tegangan efektif naik sampai garis Kf lalu berhenti di sana.', 'Post-peak softening (φr < φ) appears on the q–ε curve; the effective stress path rises to the Kf line and stops there.'),
          ]
  const tryThis: string[] =
    tab === 'geser'
      ? [
          t('Tekan "Jalankan semua" dan amati titik puncak/residu terbentuk satu per satu; bandingkan c dan φ regresi dengan input di tabel.', 'Press "Run all" and watch the peak/residual points form one by one; compare the regression c and φ with the input in the table.'),
          t('Naikkan sebaran ke 8 %: titik menyebar, R² turun, c bisa meleset puluhan persen sementara φ masih dekat.', 'Raise the scatter to 8 %: points spread out, R² drops, c can be off by tens of percent while φ stays close.'),
          t('Pilih Pasir padat lalu Pasir lepas: lihat puncak kuat pada pasir padat dan φr kritis di bawah φ.', 'Select Dense sand then Loose sand: see the strong peak in dense sand and the critical φr below φ.'),
          t('Set φr = φ dan c = 0: garis puncak dan residu berimpit (tanpa pelunakan).', 'Set φr = φ and c = 0: the peak and residual lines coincide (no softening).'),
        ]
      : [
          t('Jalankan semua dan perhatikan lingkaran Mohr tumbuh sampai menyinggung selubung hijau; sudut 2θ ditandai di benda uji terakhir.', 'Run all and watch the Mohr circles grow until they touch the green envelope; the 2θ angle is marked on the last specimen.'),
          t('Ubah φ dan lihat bidang runtuh di benda uji berputar (45° + φ/2); pasir padat φ = 40° → 65°.', 'Change φ and watch the failure plane in the specimen rotate (45° + φ/2); dense sand φ = 40° → 65°.'),
          t('Beralih ke Tak terdrainase (CU): lingkaran efektif bergeser ke kiri sebesar u; bandingkan φcu dengan φ′ di tabel.', 'Switch to Undrained (CU): the effective circle shifts left by u; compare φcu with φ′ in the table.'),
          t('Pada CU, ubah Af dari −0,1 ke 1,5: kuat q turun drastis walau c′ dan φ′ tidak berubah — kuat tak terdrainase tergantung u.', 'In CU, change Af from −0.1 to 1.5: the strength q drops drastically even though c′ and φ′ do not change — undrained strength depends on u.'),
        ]
  return (
    <div className="notes">
      <div className="card">
        <h3>{t('Catatan konsep', 'Concept notes')}</h3>
        <ul>
          {concept.map((c, i) => (
            <li key={i}>{c}</li>
          ))}
        </ul>
      </div>
      <div className="card">
        <h3>{t('Coba ini', 'Try this')}</h3>
        <ol>
          {tryThis.map((c, i) => (
            <li key={i}>{c}</li>
          ))}
        </ol>
      </div>
    </div>
  )
}
