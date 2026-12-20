// Tab "Tangki saat Gempa": tangki besar di tanah, rekaman gempa sintetis, model impulsif + konvektif.
import { useEffect, useMemo, useRef, useState } from 'react'
import { chart, fmt } from '../../lab/chart'
import { fitCanvas } from '../../lab/draw'
import { groundMotion, MOTIONS, sdofResponse, synth, type MotionKind } from '../../lab/ground'
import { C } from '../../lab/theme'
import { Check, Slider } from '../../ui/controls'
import { t } from '../../i18n'
import { defaults, niceGain, RANGES, type Key, type Params } from './model'
import { G, pressureShapes, RHO, tank, wallPressure } from './physics'
import { drawTank, tankScale } from './stage'

const R = RANGES.gempa
const QUAKE = 20 // durasi rekaman (s)
const MODES = 8 // mode ganjil n = 1 … 15

/** Seluruh respons dihitung sekali per set parameter; animasi hanya memutar ulang hasilnya. */
function solve(p: Params, kind: MotionKind) {
  const rec0 = synth(kind, p.pga, p.seed, QUAKE)
  // gempa berpita lebar bisa mengenai mode tinggi (T₃, T₅, …), jadi dipakai lebih banyak mode daripada tab meja getar
  const tk = tank(p.L, p.h, MODES)
  const T1 = tk.modes[0].T
  // setelah gempa berhenti air masih berayun: tambahkan ekor getaran bebas
  const total = QUAKE + Math.max(10, Math.min(40, 4 * T1))
  const n = Math.round(total / rec0.dt) + 1
  const a = new Array<number>(n).fill(0)
  for (let i = 0; i < rec0.a.length; i++) a[i] = rec0.a[i]
  const rec = { dt: rec0.dt, a }
  const us = tk.modes.map((m) => {
    const out: number[] = []
    sdofResponse(rec, m.T, p.z, out)
    return out
  })
  const gm = groundMotion(rec0)
  const sh = pressureShapes(tk)
  let pMax = 0
  let pBaseMax = 0
  const eta = new Array<number>(n)
  const Fi = new Array<number>(n)
  const Fc = new Array<number>(n)
  let etaMax = 0
  let tEta = 0
  let FiMax = 0
  let FcMax = 0
  let FMax = 0
  let MMax = 0
  let Sd1 = 0
  for (let i = 0; i < n; i++) {
    let e = 0
    let fc = 0
    let mc = 0
    tk.modes.forEach((m, j) => {
      const u = us[j][i]
      e -= m.alpha * u
      const f = (m.mr * tk.mw * m.w * m.w * u) / 1000 // kN/m (percepatan semu)
      fc += f
      mc += f * m.hc
    })
    const fi = (-tk.m0r * tk.mw * a[i]) / 1000
    eta[i] = e
    Fi[i] = fi
    Fc[i] = fc
    if (Math.abs(e) > etaMax) {
      etaMax = Math.abs(e)
      tEta = i * rec.dt
    }
    FiMax = Math.max(FiMax, Math.abs(fi))
    FcMax = Math.max(FcMax, Math.abs(fc))
    FMax = Math.max(FMax, Math.abs(fi + fc))
    MMax = Math.max(MMax, Math.abs(fi * tk.h0 + mc))
    Sd1 = Math.max(Sd1, Math.abs(us[0][i]))
    const pw = wallPressure(sh, a[i], tk.modes.map((m, j) => m.w * m.w * us[j][i]))
    for (const v of pw) pMax = Math.max(pMax, Math.abs(v))
    pBaseMax = Math.max(pBaseMax, Math.abs(pw[pw.length - 1]))
  }
  const ser = (arr: number[], k: number, sc = 1): [number, number][] => {
    const out: [number, number][] = []
    for (let i = 0; i < arr.length; i += k) out.push([i * rec.dt, arr[i] * sc])
    return out
  }
  return {
    tk,
    sh,
    pMax,
    pBaseMax,
    rec,
    us,
    d: gm.d,
    pgd: gm.pgd,
    total,
    eta,
    etaMax,
    tEta,
    FiMax,
    FcMax,
    FMax,
    MMax,
    Sd1,
    Sa1: (tk.modes[0].w ** 2 * Sd1) / G,
    Fh: (RHO * G * p.h * p.h) / 2000,
    sAg: ser(a, 2, 1 / G),
    sEta: ser(eta, 4),
    sFi: ser(Fi, 2),
    sFc: ser(Fc, 4),
  }
}

export default function QuakeTab({ p, setP, kind, setKind }: { p: Params; setP: (p: Params) => void; kind: MotionKind; setKind: (k: MotionKind) => void }) {
  const [running, setRunning] = useState(true)
  const [speed, setSpeed] = useState(2)
  const [read, setRead] = useState({ t: 0, eta: 0 })
  const [press, setPress] = useState(true)
  const res = useMemo(() => solve(p, kind), [p, kind])

  const live = useRef({ p, res, running, speed, press })
  live.current = { p, res, running, speed, press }
  const stageRef = useRef<HTMLCanvasElement>(null)
  const chartRef = useRef<HTMLCanvasElement>(null)
  const time = useRef(0)

  // parameter apa pun berubah → putar ulang dari t = 0
  useEffect(() => {
    time.current = 0
    setRunning(true)
  }, [res])

  useEffect(() => {
    let raf = 0
    let last = performance.now()
    let lastRead = 0
    const frame = (now: number) => {
      const L = live.current
      const r = L.res
      const q = L.p
      const dtReal = Math.max(0, Math.min((now - last) / 1000, 0.05))
      last = now
      if (L.running) {
        time.current += dtReal * L.speed
        if (time.current >= r.total) {
          time.current = r.total
          setRunning(false)
        }
      }
      const tt = time.current
      const i = Math.min(r.eta.length - 1, Math.round(tt / r.rec.dt))
      const betas = r.tk.modes.map((m, j) => -m.alpha * r.us[j][i])
      const ug = r.d[Math.min(i, r.d.length - 1)]

      const sc = stageRef.current
      if (sc) {
        const { w, h, ctx } = fitCanvas(sc)
        const gs = tankScale(w, h, q.L, q.h, q.fb, false)
        drawTank(ctx, w, h, {
          L: q.L,
          h: q.h,
          fb: q.fb,
          ks: r.tk.modes.map((m) => m.k),
          betas,
          ug,
          xk: niceGain(r.pgd, gs, 16),
          yk: r.etaMax >= q.fb ? 1 : niceGain(r.etaMax, gs, 0.9 * q.fb * gs),
          ground: 'tanah',
          press: L.press ? { z: r.sh.z, p: wallPressure(r.sh, r.rec.a[i], r.tk.modes.map((m, j) => m.w * m.w * r.us[j][i])), ref: r.pMax, unit: 'kPa' } : undefined,
        })
      }
      const cc = chartRef.current
      if (cc) {
        const { w, h, ctx } = fitCanvas(cc)
        ctx.fillStyle = C.bg
        ctx.fillRect(0, 0, w, h)
        const ph = h / 3
        const now_ = [{ v: tt, color: C.orange }]
        const x: [number, number] = [0, r.total]
        const ya = Math.max(0.05, q.pga * 1.15)
        chart(ctx, 0, 0, w, ph, { x, y: [-ya, ya], xlabel: 't (s)', ylabel: t('ag (g) — percepatan tanah', 'ag (g) — ground acceleration'), series: [{ pts: r.sAg, color: C.steel, width: 1.2 }], vmarks: now_ })
        const ye = Math.max(r.etaMax * 1.2, Math.min(q.fb * 1.1, r.etaMax * 3), 0.01)
        chart(ctx, 0, ph, w, ph, {
          x,
          y: [-ye, ye],
          xlabel: 't (s)',
          ylabel: t('η (m) — muka air di dinding kiri', 'η (m) — water surface at left wall'),
          series: [{ pts: r.sEta, color: C.navy }],
          vmarks: now_,
          hmarks: [
            { v: q.fb, color: C.red, label: t('bibir tangki', 'tank rim') },
            { v: -q.fb, color: C.red },
          ],
          dots: [{ x: r.tEta, y: r.eta[Math.round(r.tEta / r.rec.dt)], color: C.green, label: t('maks', 'max') }],
        })
        const yf = Math.max(r.FiMax, r.FcMax, 1e-6) * 1.15
        chart(ctx, 0, 2 * ph, w, ph, {
          x,
          y: [-yf, yf],
          xlabel: 't (s)',
          ylabel: t('gaya air pada tangki (kN per m lebar)', 'water force on tank (kN per m width)'),
          series: [
            { pts: r.sFi, color: C.orange, width: 1.2, label: t('impulsif', 'impulsive') },
            { pts: r.sFc, color: C.navy, label: t('konvektif', 'convective') },
          ],
          vmarks: now_,
        })
      }
      if (now - lastRead > 120) {
        lastRead = now
        setRead({ t: tt, eta: r.eta[i] })
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [])

  const set = (key: Key) => (v: number) => setP({ ...p, [key]: v })
  const m1 = res.tk.modes[0]
  const spill = res.etaMax > p.fb
  const est1 = (4 / Math.PI ** 2) * p.L * res.Sa1
  const replay = () => {
    time.current = 0
    setRunning(true)
  }

  return (
    <>
      <div className="room-grid">
        <section className="stage-col">
          <div className="card stage-card">
            <canvas ref={stageRef} className="stage" style={{ height: 340 }} />
            <div className="stage-tip">{t('Gempa sintetis 20 s, lalu air dibiarkan berayun bebas.', 'A 20 s synthetic earthquake, then the water is left to slosh freely.')}</div>
            <div className="stage-live">
              <span>t = {fmt(read.t, 1)} s</span>
              <span>η = {fmt(read.eta, 3)} m</span>
              <span style={{ color: spill ? 'var(--orange)' : 'var(--green)' }}>
                {spill ? t(`melimpah: η maks ${fmt(res.etaMax, 2)} m > fb`, `overtops: η max ${fmt(res.etaMax, 2)} m > fb`) : t(`aman: η maks ${fmt(res.etaMax, 2)} m ≤ fb ✓`, `safe: η max ${fmt(res.etaMax, 2)} m ≤ fb ✓`)}
              </span>
            </div>
          </div>
          <div className="card plot-card">
            <div className="plot-head">
              <b>{t('Riwayat waktu: gempa, muka air, dan gaya', 'Time histories: earthquake, water surface, and force')}</b>
            </div>
            <canvas ref={chartRef} className="plot" style={{ height: 540 }} />
          </div>
        </section>

        <aside className="side-col">
          <div className="card">
            <h3>{t('Tangki & air', 'Tank & water')}</h3>
            <Slider label={t('Panjang tangki', 'Tank length')} symbol="L" unit="m" value={p.L} {...R.L} onChange={set('L')} hint={t('searah gempa', 'along the shaking direction')} />
            <Slider label={t('Kedalaman air', 'Water depth')} symbol="h" unit="m" value={p.h} {...R.h} onChange={set('h')} hint={`h/L = ${fmt(p.h / p.L, 2)} · T₁ = ${fmt(m1.T, 2)} s`} />
            <Slider label="Freeboard" symbol="fb" unit="m" value={p.fb} {...R.fb} onChange={set('fb')} />
            <Slider label={t('Redaman sloshing', 'Sloshing damping')} symbol="ζ" unit="" value={p.z} {...R.z} onChange={set('z')} hint={t('standar desain memakai 0,005 untuk mode konvektif', 'design codes use 0.005 for the convective mode')} />
            <div className="btn-row">
              <button className="btn ghost sm" onClick={() => setP({ ...p, fb: Math.min(R.fb.max, Math.ceil(res.etaMax * 20) / 20) })} title={t('Setel freeboard = η maks (dibulatkan ke atas)', 'Set freeboard = η max (rounded up)')}>
                fb = η {t('maks', 'max')}
              </button>
              <button className="btn ghost sm" onClick={() => setP(defaults('gempa'))}>
                {t('Bawaan', 'Default')}
              </button>
            </div>
          </div>

          <div className="card">
            <h3>{t('Gempa (sintetis)', 'Earthquake (synthetic)')}</h3>
            <label className="slider">
              <span className="slider-head">
                <span>{t('Jenis gerak tanah', 'Ground motion type')}</span>
                <select className="speed" value={kind} onChange={(e) => setKind(e.target.value as MotionKind)} aria-label={t('Jenis gerak tanah', 'Ground motion type')}>
                  {MOTIONS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </span>
              <small className="slider-hint">{MOTIONS.find((m) => m.id === kind)?.hint}</small>
            </label>
            <Slider label={t('Percepatan puncak', 'Peak acceleration')} symbol="PGA" unit="g" value={p.pga} {...R.pga} onChange={set('pga')} />
            <Slider label={t('Acak', 'Random')} symbol="seed" unit="" value={p.seed} {...R.seed} onChange={set('seed')} hint={t('seed sama → rekaman sama', 'same seed → same record')} />
          </div>

          <div className="card">
            <h3>{t('Kontrol', 'Controls')}</h3>
            <div className="btn-row">
              <button className="btn primary sm" onClick={() => (read.t >= res.total ? replay() : setRunning(!running))}>
                {running ? t('❚❚ Jeda', '❚❚ Pause') : t('▶ Jalan', '▶ Run')}
              </button>
              <button className="btn ghost sm" onClick={replay}>
                {t('⟲ Ulang', '⟲ Replay')}
              </button>
              <select className="speed" value={speed} onChange={(e) => setSpeed(Number(e.target.value))} aria-label={t('Kecepatan', 'Speed')}>
                <option value={4}>4×</option>
                <option value={2}>2×</option>
                <option value={1}>1×</option>
                <option value={0.5}>{t('0,5×', '0.5×')}</option>
              </select>
              <Check label={t('Tekanan di dinding', 'Wall pressure')} checked={press} onChange={setPress} />
            </div>
          </div>

          <div className="card">
            <h3>{t('Hasil', 'Results')}</h3>
            <table className="readout">
              <tbody>
                <tr>
                  <th>T₁ / T₃</th>
                  <td>
                    {fmt(m1.T, 2)} / {fmt(res.tk.modes[1].T, 2)} s
                  </td>
                  <th>m₀ / m₁</th>
                  <td>
                    {fmt(res.tk.m0r * 100, 0)}% / {fmt(m1.mr * 100, 0)}%
                  </td>
                </tr>
                <tr>
                  <th>η {t('maks (simulasi)', 'max (simulation)')}</th>
                  <td style={{ color: spill ? 'var(--orange)' : undefined }}>
                    {fmt(res.etaMax, 3)} m @ {fmt(res.tEta, 1)} s
                  </td>
                  <th>{t('rumus mode 1', 'mode-1 formula')}</th>
                  <td>{fmt(est1, 3)} m</td>
                </tr>
                <tr>
                  <th>Sa(T₁)</th>
                  <td>{fmt(res.Sa1, 3)} g</td>
                  <th>Sd(T₁)</th>
                  <td>{fmt(res.Sd1, 3)} m</td>
                </tr>
                <tr>
                  <th>F {t('impulsif maks', 'impulsive max')}</th>
                  <td>{fmt(res.FiMax, 1)} kN/m</td>
                  <th>F {t('konvektif maks', 'convective max')}</th>
                  <td>{fmt(res.FcMax, 1)} kN/m</td>
                </tr>
                <tr>
                  <th>F {t('total maks', 'total max')}</th>
                  <td>{fmt(res.FMax, 1)} kN/m</td>
                  <th>F / {t('hidrostatik', 'hydrostatic')}</th>
                  <td>{fmt(res.FMax / res.Fh, 2)}</td>
                </tr>
                <tr>
                  <th>p {t('hidrodinamik maks di dasar', 'hydrodynamic max at base')}</th>
                  <td>{fmt(res.pBaseMax / 1000, 2)} kPa</td>
                  <th>{t('hidrostatik', 'hydrostatic')} ρgh</th>
                  <td>{fmt((RHO * G * p.h) / 1000, 1)} kPa</td>
                </tr>
                <tr>
                  <th>M {t('guling maks', 'overturning max')}</th>
                  <td>{fmt(res.MMax, 0)} kN·m/m</td>
                  <th>PGD</th>
                  <td>{fmt(res.pgd * 100, 1)} cm</td>
                </tr>
              </tbody>
            </table>
            <p className="slider-hint" style={{ marginTop: 6 }}>
              {t('Diagram di dinding = tekanan hidrodinamik (tambahan di atas hidrostatik): oranye bertambah, abu-abu berkurang. Gaya dan momen per meter lebar tangki, dari tekanan air pada dinding (tekanan dasar tidak dihitung). Tangki dianggap kaku dan terjepit ke tanah; massa dinding tidak dihitung.', 'The diagram on the walls = hydrodynamic pressure (on top of hydrostatic): orange increased, grey reduced. Force and moment per metre of tank width, from water pressure on the walls (base pressure excluded). The tank is assumed rigid and fixed to the ground; wall mass is not included.')}
            </p>
          </div>
        </aside>
      </div>

      <div className="notes">
        <div className="card">
          <h3>{t('Catatan konsep', 'Concept notes')}</h3>
          <ul>
            <li>
              <b>{t('Dua bagian air, dua perilaku.', 'Two parts of water, two behaviours.')}</b> {t('Massa impulsif m₀ ikut percepatan tanah seketika: gayanya', 'The impulsive mass m₀ follows the ground acceleration instantly: its force')} <code>m₀·ag</code> {t('berfrekuensi tinggi dan berhenti saat gempa berhenti. Massa konvektif m₁ berayun pelan pada T₁ =', 'is high-frequency and stops when the earthquake stops. The convective mass m₁ sloshes slowly at T₁ =')} {fmt(m1.T, 1)} s {t('dan terus bergerak lama setelahnya.', 'and keeps moving long afterwards.')}
            </li>
            <li>
              {t('Tinggi gelombang di dinding dari mode pertama:', 'Wave height at the wall from the first mode:')} <code>η ≈ (4/π²)·L·Sa(T₁)/g ≈ 0,405·L·Sa/g</code>. {t('Standar desain (ACI 350.3, API 650) memakai bentuk yang sama dengan Sa konvektif pada redaman 0,5%, dan hanya menghitung mode pertama.', 'Design standards (ACI 350.3, API 650) use the same form with the convective Sa at 0.5% damping, and consider only the first mode.')}
            </li>
            <li>{t('Sloshing peka terhadap isi periode panjang gempa. PGA besar belum tentu membuat gelombang tinggi; gempa jauh di tanah lunak bisa lebih berbahaya untuk tangki besar.', 'Sloshing is sensitive to the long-period content of an earthquake. A large PGA does not necessarily make tall waves; a distant earthquake on soft soil can be more dangerous for large tanks.')}</li>
            <li>{t('Freeboard kurang → air menghantam atap tangki atau tumpah. Pada tangki minyak beratap apung, inilah pemicu kebakaran pascagempa.', 'Insufficient freeboard → water hits the tank roof or spills. In floating-roof oil tanks this is what triggers post-earthquake fires.')}</li>
          </ul>
        </div>
        <div className="card">
          <h3>{t('Coba ini', 'Try this')}</h3>
          <ol>
            <li>{t('Bandingkan “Tanah keras” dan “Tanah lunak” pada PGA yang sama: gaya impulsif mirip, tetapi tinggi gelombangnya sangat berbeda.', 'Compare “Stiff soil” and “Soft soil” at the same PGA: the impulsive force is similar, but the wave height is very different.')}</li>
            <li>{t('Perhatikan grafik setelah t = 20 s: gaya impulsif nol, air masih berayun.', 'Watch the charts after t = 20 s: the impulsive force is zero, the water still sloshes.')}</li>
            <li>{t('Perkecil L sampai T₁ mendekati periode dominan gempa (≈ 1,7 s untuk tanah lunak): gelombang membesar.', 'Reduce L until T₁ approaches the dominant period of the earthquake (≈ 1.7 s for soft soil): the wave grows.')}</li>
            <li>{t('Klik “fb = η maks”, lalu ganti seed: freeboard yang cukup untuk satu rekaman belum tentu cukup untuk rekaman lain.', 'Click “fb = η max”, then change the seed: a freeboard that is enough for one record may not be enough for another.')}</li>
            <li>{t('Bandingkan “rumus mode 1” dengan η maks simulasi (8 mode). Pada “Tanah keras” keduanya dekat; pada “Tanah lunak” simulasi bisa jauh lebih besar karena periode dominan gempa mengenai mode tinggi (T₃, T₅, …).', 'Compare the “mode-1 formula” with the simulated η max (8 modes). On “Stiff soil” they are close; on “Soft soil” the simulation can be much larger because the dominant earthquake period hits higher modes (T₃, T₅, …).')}</li>
          </ol>
        </div>
      </div>
    </>
  )
}
