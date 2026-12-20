// Tab "Kolam di Atap Gedung": gedung SDOF + mode sloshing pertama (tuned liquid damper), gerak tanah harmonik.
import { useEffect, useMemo, useRef, useState } from 'react'
import { chart, fmt } from '../../lab/chart'
import { fitCanvas } from '../../lab/draw'
import { rk4Vec } from '../../lab/ode'
import { drawPlot, PlotScale, type Sample } from '../../lab/plot'
import { C } from '../../lab/theme'
import { Check, Slider } from '../../ui/controls'
import { t } from '../../i18n'
import { defaults, niceGain, RANGES, type Key, type Params } from './model'
import { cabs, mode, tld, tldAcc, tldSteady, tuneL } from './physics'
import { drawRoof } from './stage'

const R = RANGES.atap
const WINDOW = 40
const H = 1 / 400
const SAMPLE_DT = 1 / 60
const CH_L = 54
const CH_R = 12
/** Massa modal gedung contoh (ton) untuk menerjemahkan rasio massa menjadi ukuran kolam. */
const M_BLDG = 20000

// keadaan: [x, ẋ, u, u̇, xf, ẋf, ψ]
const rest = (p: Params) => {
  const v = -p.ug * 2 * Math.PI * p.f // diam mutlak: kecepatan relatif = −u̇g(0)
  return [0, v, 0, 0, 0, v, 0]
}

export default function RoofTab({ p, setP }: { p: Params; setP: (p: Params) => void }) {
  const [running, setRunning] = useState(true)
  const [speed, setSpeed] = useState(4)
  const [show, setShow] = useState({ frozen: true })
  const [read, setRead] = useState({ t: 0, x: 0, ax: 0, af: 0, eta: 0 })

  const m1 = useMemo(() => mode(p.L, p.h, 1), [p.L, p.h])
  const ws = 2 * Math.PI * p.fs
  const sys = useMemo(() => tld({ mu: p.mu, r1: m1.mr, ws, zs: p.zs, w1: m1.w, z1: p.z }), [p.mu, m1, ws, p.zs, p.z])
  const w = 2 * Math.PI * p.f
  const st = tldSteady(sys, w, p.ug)
  const x0 = cabs(st.X)
  const xf0 = cabs(st.Xf)
  const eta0 = m1.alpha * cabs(st.U)
  const fr: [number, number] = [0.6 * p.fs, 1.4 * p.fs]
  const curves = useMemo(() => {
    const a: [number, number][] = []
    const b: [number, number][] = []
    let pa = 0
    let pb = 0
    for (let i = 0; i <= 500; i++) {
      const f = fr[0] + (i / 500) * (fr[1] - fr[0])
      const s = tldSteady(sys, 2 * Math.PI * f, 1)
      const xa = cabs(s.X)
      const xb = cabs(s.Xf)
      a.push([f, xa])
      b.push([f, xb])
      pa = Math.max(pa, xa)
      pb = Math.max(pb, xb)
    }
    return { a, b, pa, pb }
  }, [sys, fr[0], fr[1]]) // eslint-disable-line react-hooks/exhaustive-deps

  const live = useRef({ p, sys, m1, running, speed, show, x0, xf0, eta0, curves, fr })
  live.current = { p, sys, m1, running, speed, show, x0, xf0, eta0, curves, fr }

  const stageRef = useRef<HTMLCanvasElement>(null)
  const plotRef = useRef<HTMLCanvasElement>(null)
  const freqRef = useRef<HTMLCanvasElement>(null)
  const sim = useRef({ y: rest(p), t: 0 })
  const hist = useRef<Sample[]>([])
  const histF = useRef<Sample[]>([])
  const plotScale = useRef(new PlotScale())
  const view = useRef(0)
  const freqW = useRef(0)

  const clear = () => {
    hist.current = []
    histF.current = []
    plotScale.current = new PlotScale()
  }
  const restart = (steady: boolean) => {
    const L = live.current
    if (steady) {
      const wq = 2 * Math.PI * L.p.f
      const s = tldSteady(L.sys, wq, L.p.ug)
      sim.current = { y: [s.X.im, wq * s.X.re, s.U.im, wq * s.U.re, s.Xf.im, wq * s.Xf.re, 0], t: 0 }
    } else sim.current = { y: rest(L.p), t: 0 }
    clear()
    setRunning(true)
  }

  useEffect(() => {
    let raf = 0
    let last = performance.now()
    let lastRead = 0
    let lastSample = -1
    const frame = (now: number) => {
      const L = live.current
      const q = L.p
      const s = sim.current
      const dtReal = Math.max(0, Math.min((now - last) / 1000, 0.05))
      last = now
      const wq = 2 * Math.PI * q.f
      const wsq = L.sys.ws
      const deriv = (y: number[]) => {
        const ag = -wq * wq * q.ug * Math.sin(y[6])
        const [ax, au] = tldAcc(L.sys, y[0], y[1], y[2], y[3], ag)
        return [y[1], ax, y[3], au, y[5], -ag - 2 * L.sys.zs * wsq * y[5] - wsq * wsq * y[4], wq]
      }
      if (L.running) {
        let rem = dtReal * L.speed
        while (rem > 1e-12) {
          const h = Math.min(H, rem)
          s.y = rk4Vec(deriv, s.y, h)
          if (s.y[6] > 1e4) s.y[6] -= Math.floor(s.y[6] / (2 * Math.PI)) * 2 * Math.PI
          s.t += h
          rem -= h
        }
        if (s.t - lastSample >= SAMPLE_DT || lastSample < 0 || s.t < lastSample) {
          hist.current.push({ t: s.t, u: s.y[0] })
          histF.current.push({ t: s.t, u: s.y[4] })
          lastSample = s.t
          const cut = s.t - WINDOW - 1
          if (hist.current[0] && hist.current[0].t < cut) {
            hist.current = hist.current.filter((x) => x.t >= cut)
            histF.current = histF.current.filter((x) => x.t >= cut)
          }
        }
      }
      const beta1 = -L.m1.alpha * s.y[2]
      const win = 2 / q.f
      const peak = (arr: Sample[]) => {
        let m = 0
        for (let i = arr.length - 1; i >= 0 && arr[i].t >= s.t - win; i--) m = Math.max(m, Math.abs(arr[i].u))
        return m
      }
      const ax = peak(hist.current)
      const af = peak(histF.current)

      const sc = stageRef.current
      if (sc) {
        const { w: cw, h: ch, ctx } = fitCanvas(sc)
        const ampRef = Math.max(L.x0, L.show.frozen ? L.xf0 : 0, Math.abs(s.y[0]), L.show.frozen ? Math.abs(s.y[4]) : 0, q.ug, 1e-4)
        const target = 46 / ampRef
        view.current = view.current === 0 ? target : target < view.current ? target : view.current + (target - view.current) * 0.03
        drawRoof(ctx, cw, ch, {
          xs: s.y[0],
          xf: L.show.frozen ? s.y[4] : null,
          ug: q.ug * Math.sin(s.y[6]),
          sx: view.current,
          L: q.L,
          h: q.h,
          beta1,
          yk: niceGain(Math.max(L.eta0, Math.abs(beta1)), 24 / q.h, 14),
        })
      }
      const pc = plotRef.current
      if (pc) {
        const { w: cw, h: ch, ctx } = fitCanvas(pc)
        drawPlot(
          ctx,
          cw,
          ch,
          hist.current,
          {
            window: WINDOW,
            tNow: s.t,
            factor: 100,
            unit: 'cm',
            name: 'x',
            mainLabel: t('atap, air bebas berayun', 'roof, water free to slosh'),
            peaks: [],
            showAmplitude: false,
            showPeriod: false,
            envelope: null,
            extra: L.show.frozen ? [{ samples: histF.current, color: C.orange, dash: [6, 4], label: t('atap, air beku', 'roof, frozen water') }] : [],
            hlines: q.zs > 0 ? [{ v: L.x0, color: C.steel, label: t('±x₀ teori tunak', '±x₀ steady-state theory') }] : [],
          },
          plotScale.current,
        )
      }
      const fc = freqRef.current
      if (fc) {
        const { w: cw, h: ch, ctx } = fitCanvas(fc)
        freqW.current = cw
        ctx.fillStyle = C.bg
        ctx.fillRect(0, 0, cw, ch)
        const cv = L.curves
        const ymax = Math.max(L.show.frozen ? cv.pb : 0, cv.pa) * 1.1
        chart(ctx, 0, 0, cw, ch, {
          x: L.fr,
          y: [0, ymax],
          xlabel: 'f (Hz)',
          ylabel: 'x₀ / ug₀',
          series: [
            ...(L.show.frozen ? [{ pts: cv.b, color: C.orange, dash: [6, 4], label: t('air beku', 'frozen water') }] : []),
            { pts: cv.a, color: C.navy, label: t('air bebas berayun', 'water free to slosh') },
          ],
          vmarks: [
            { v: q.fs, color: C.greenSoft, label: 'fs' },
            { v: q.f, color: C.orange },
          ],
          dots: [
            { x: q.f, y: L.x0 / q.ug, color: C.navy, r: 5 },
            ...(L.show.frozen ? [{ x: q.f, y: L.xf0 / q.ug, color: C.orange, r: 5 }] : []),
          ],
        })
      }
      if (now - lastRead > 120) {
        lastRead = now
        setRead({ t: s.t, x: s.y[0], ax, af, eta: beta1 })
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [])

  const drag = useRef(false)
  const setFromPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const x = Math.max(0, Math.min(1, (e.clientX - r.left - CH_L) / Math.max(1, freqW.current - CH_L - CH_R)))
    const f = Math.min(R.f.max, Math.max(R.f.min, Math.round((fr[0] + x * (fr[1] - fr[0])) * 200) / 200))
    if (f !== p.f) setP({ ...p, f })
  }
  const set = (key: Key) => (v: number) => setP({ ...p, [key]: v })
  const clampL = (v: number) => Math.min(R.L.max, Math.max(R.L.min, Math.round(v * 10) / 10))
  const cmv = (v: number) => `${fmt(v * 100, 2)} cm`
  const tune = m1.f / p.fs
  const cut = 1 - curves.pa / curves.pb
  const mwT = p.mu * M_BLDG
  const nonlinear = eta0 > 0.3 * p.h

  return (
    <>
      <div className="room-grid">
        <section className="stage-col">
          <div className="card stage-card">
            <canvas ref={stageRef} className="stage" style={{ height: 400 }} />
            <div className="stage-tip">{t('Garis putus oranye: gedung yang sama bila airnya beku (tidak bisa berayun).', 'Dashed orange outline: the same building if its water were frozen (unable to slosh).')}</div>
            <div className="stage-live">
              <span>t = {fmt(read.t, 1)} s</span>
              <span>x = {cmv(read.x)}</span>
              <span>η = {cmv(read.eta)}</span>
            </div>
          </div>
          <div className="card plot-card">
            <div className="plot-head">
              <b>{t('Simpangan atap terhadap waktu', 'Roof displacement vs time')}</b>
              <div className="plot-opts">
                <Check label={t('Bandingkan dengan air beku', 'Compare with frozen water')} checked={show.frozen} onChange={(v) => setShow({ frozen: v })} />
              </div>
            </div>
            <canvas ref={plotRef} className="plot" />
          </div>
          <div className="card plot-card">
            <div className="plot-head">
              <b>{t('Respons frekuensi — simpangan atap per amplitudo tanah', 'Frequency response — roof displacement per ground amplitude')}</b>
            </div>
            <canvas
              ref={freqRef}
              className="plot"
              style={{ height: 300, cursor: 'ew-resize', touchAction: 'none' }}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId)
                drag.current = true
                setFromPointer(e)
              }}
              onPointerMove={(e) => drag.current && setFromPointer(e)}
              onPointerUp={() => (drag.current = false)}
              onPointerCancel={() => (drag.current = false)}
            />
          </div>
        </section>

        <aside className="side-col">
          <div className="card">
            <h3>{t('Gedung', 'Building')}</h3>
            <Slider label={t('Frekuensi gedung', 'Building frequency')} symbol="fs" unit="Hz" value={p.fs} {...R.fs} onChange={set('fs')} hint={t(`Ts = ${fmt(1 / p.fs, 2)} s (dengan air beku)`, `Ts = ${fmt(1 / p.fs, 2)} s (with frozen water)`)} />
            <Slider label={t('Redaman gedung', 'Building damping')} symbol="ζs" unit="" value={p.zs} {...R.zs} onChange={set('zs')} />
            <Slider label={t('Massa air / massa gedung', 'Water mass / building mass')} symbol="μ" unit="%" value={Number((p.mu * 100).toFixed(1))} min={R.mu.min * 100} max={R.mu.max * 100} step={R.mu.step * 100} onChange={(v) => setP({ ...p, mu: v / 100 })} hint={t(`massa modal gedung contoh ${fmt(M_BLDG, 0)} t → air ${fmt(mwT, 0)} t`, `example modal mass ${fmt(M_BLDG, 0)} t → water ${fmt(mwT, 0)} t`)} />
          </div>

          <div className="card">
            <h3>{t('Kolam / tangki', 'Pool / tank')}</h3>
            <Slider label={t('Panjang kolam', 'Pool length')} symbol="L" unit="m" value={p.L} {...R.L} onChange={set('L')} hint={`f₁ = ${fmt(m1.f, 3)} Hz · f₁/fs = ${fmt(tune, 3)}`} />
            <Slider label={t('Kedalaman air', 'Water depth')} symbol="h" unit="m" value={p.h} {...R.h} onChange={set('h')} hint={t(`lebar kolam untuk massa ini ≈ ${fmt(mwT / (p.L * p.h), 1)} m`, `pool width for this mass ≈ ${fmt(mwT / (p.L * p.h), 1)} m`)} />
            <Slider label={t('Redaman sloshing', 'Sloshing damping')} symbol="ζ" unit="" value={p.z} {...R.z} onChange={set('z')} hint={t('kolam polos ≈ 0,005; peredam cair memakai kasa/sekat (0,05–0,10)', 'plain pool ≈ 0.005; liquid dampers use screens/baffles (0.05–0.10)')} />
            <div className="btn-row">
              <button className="btn ghost sm" onClick={() => setP({ ...p, L: clampL(tuneL(p.h, p.fs)) })} title={t('Pilih L supaya f₁ = fs', 'Choose L so that f₁ = fs')}>
                {t('Setel L (f₁ = fs)', 'Tune L (f₁ = fs)')}
              </button>
              <button className="btn ghost sm" onClick={() => setP({ ...p, z: 0.005 })} title={t('Kolam renang biasa tanpa sekat', 'Ordinary pool without baffles')}>
                ζ = {t('0,5%', '0.5%')}
              </button>
              <button className="btn ghost sm" onClick={() => setP(defaults('atap'))}>
                {t('Bawaan', 'Default')}
              </button>
            </div>
          </div>

          <div className="card">
            <h3>{t('Gerak tanah', 'Ground motion')}</h3>
            <Slider label={t('Frekuensi', 'Frequency')} symbol="f" unit="Hz" value={p.f} {...R.f} onChange={set('f')} hint={`f/fs = ${fmt(p.f / p.fs, 3)}`} />
            <Slider label={t('Amplitudo tanah', 'Ground amplitude')} symbol="ug₀" unit="cm" value={Number((p.ug * 100).toFixed(1))} min={R.ug.min * 100} max={R.ug.max * 100} step={R.ug.step * 100} onChange={(v) => setP({ ...p, ug: v / 100 })} />
            <div className="btn-row">
              <button className="btn primary sm" onClick={() => setRunning(!running)}>
                {running ? t('❚❚ Jeda', '❚❚ Pause') : t('▶ Jalan', '▶ Run')}
              </button>
              <button className="btn ghost sm" onClick={() => setP({ ...p, f: Math.round(p.fs * 200) / 200 })}>
                f = fs
              </button>
              <button className="btn ghost sm" onClick={() => restart(false)}>
                {t('⟲ Dari diam', '⟲ From rest')}
              </button>
              <button className="btn ghost sm" onClick={() => restart(true)} title={t('Mulai langsung pada keadaan tunak', 'Start directly in the steady state')}>
                {t('Mulai tunak', 'Start steady')}
              </button>
              <select className="speed" value={speed} onChange={(e) => setSpeed(Number(e.target.value))} aria-label={t('Kecepatan', 'Speed')}>
                <option value={8}>8×</option>
                <option value={4}>4×</option>
                <option value={2}>2×</option>
                <option value={1}>1×</option>
              </select>
            </div>
          </div>

          <div className="card">
            <h3>{t('Efek peredaman', 'Damping effect')}</h3>
            <table className="readout">
              <tbody>
                <tr>
                  <th>f₁ {t('sloshing', 'sloshing')}</th>
                  <td>{fmt(m1.f, 3)} Hz</td>
                  <th>f₁/fs</th>
                  <td style={{ color: Math.abs(tune - 1) > 0.1 ? 'var(--orange)' : undefined }}>{fmt(tune, 3)}</td>
                </tr>
                <tr>
                  <th>m₁/mw</th>
                  <td>{fmt(m1.mr * 100, 1)}%</td>
                  <th>μ {t('efektif', 'effective')}</th>
                  <td>{fmt(m1.mr * p.mu * 100, 2)}%</td>
                </tr>
                <tr>
                  <th>{t('Puncak, air beku', 'Peak, frozen water')}</th>
                  <td>{fmt(curves.pb, 1)}</td>
                  <th>{t('Puncak, air berayun', 'Peak, sloshing water')}</th>
                  <td>{fmt(curves.pa, 1)}</td>
                </tr>
                <tr>
                  <th>{t('Reduksi puncak', 'Peak reduction')}</th>
                  <td style={{ color: cut > 0 ? 'var(--green)' : 'var(--orange)' }}>{fmt(cut * 100, 0)}%</td>
                  <th>{t('Redaman setara', 'Equivalent damping')}</th>
                  <td>≈ {fmt(50 / curves.pa, 1)}%</td>
                </tr>
                <tr>
                  <th>x₀ {t('teori', 'theory')}</th>
                  <td>{cmv(x0)}</td>
                  <th>x₀ {t('terukur', 'measured')}</th>
                  <td>{cmv(read.ax)}</td>
                </tr>
                <tr>
                  <th>x₀ {t('air beku', 'frozen')}</th>
                  <td>{cmv(xf0)}</td>
                  <th>{t('terukur', 'measured')}</th>
                  <td>{cmv(read.af)}</td>
                </tr>
                <tr>
                  <th>η₀ {t('di dinding kolam', 'at pool wall')}</th>
                  <td>{cmv(eta0)}</td>
                  <th>η₀/h</th>
                  <td style={{ color: nonlinear ? 'var(--orange)' : undefined }}>{fmt(eta0 / p.h, 2)}</td>
                </tr>
              </tbody>
            </table>
            <p className="slider-hint" style={{ marginTop: 6 }}>
              {nonlinear
                ? t('η₀/h > 0,3: gelombang terlalu besar untuk teori linear — air nyata akan pecah dan tumpah dari kolam.', 'η₀/h > 0.3: the wave is too large for linear theory — real water would break and spill out of the pool.')
                : t('Puncak = nilai tertinggi x₀/ug₀ pada rentang frekuensi grafik. Hanya mode sloshing pertama yang dimodelkan.', 'Peak = the highest x₀/ug₀ over the chart frequency range. Only the first sloshing mode is modelled.')}
            </p>
          </div>
        </aside>
      </div>

      <div className="notes">
        <div className="card">
          <h3>{t('Catatan konsep', 'Concept notes')}</h3>
          <ul>
            <li>
              <b>Tuned liquid damper (TLD).</b> {t('Bila frekuensi sloshing disetel dekat frekuensi gedung, air berayun tertinggal dari gedung dan gaya dorongnya melawan gerak atap. Satu puncak resonansi tajam berubah menjadi dua puncak rendah.', 'When the sloshing frequency is tuned close to the building frequency, the water lags the building and its push opposes the roof motion. One sharp resonance peak turns into two low peaks.')}
            </li>
            <li>
              {t('Hanya massa konvektif yang bekerja sebagai peredam:', 'Only the convective mass works as a damper:')} μ {t('efektif', 'effective')} = (m₁/mw)·μ = {fmt(m1.mr * p.mu * 100, 2)}%. {t('Kolam dangkal dan panjang lebih efisien karena m₁/mw besar.', 'A shallow, long pool is more efficient because m₁/mw is large.')}
            </li>
            <li>
              <b>{t('Redaman sloshing harus pas.', 'Sloshing damping must be right.')}</b> {t('Terlalu kecil (kolam polos): dua puncak tetap tinggi dan air mudah tumpah. Terlalu besar: air seperti beku. Peredam cair sungguhan memakai kasa atau sekat untuk mencapai ±5–10%.', 'Too little (a plain pool): the two peaks stay high and water spills easily. Too much: the water behaves as if frozen. Real liquid dampers use screens or baffles to reach ±5–10%.')}
            </li>
            <li>{t('Kolam yang tidak disetel hanya menambah massa — frekuensi gedung sedikit turun, redaman tidak bertambah. Itu yang dibandingkan garis “air beku”.', 'An untuned pool only adds mass — the building frequency drops slightly, damping is not increased. That is what the “frozen water” line compares against.')}</li>
            <li>{t('Peredam cair terutama dipakai untuk angin (kenyamanan penghuni). Untuk gempa kuat efeknya terbatas: gelombang cepat melewati batas linear dan butuh waktu untuk terbangun.', 'Liquid dampers are mainly used for wind (occupant comfort). For strong earthquakes their effect is limited: the wave quickly exceeds the linear range and takes time to build up.')}</li>
          </ul>
        </div>
        <div className="card">
          <h3>{t('Coba ini', 'Try this')}</h3>
          <ol>
            <li>{t('Klik “f = fs” lalu “⟲ Dari diam”: gedung dengan air beku terus membesar, gedung dengan air berayun berhenti di amplitudo jauh lebih kecil.', 'Click “f = fs” then “⟲ From rest”: the building with frozen water keeps growing, the one with sloshing water settles at a much smaller amplitude.')}</li>
            <li>{t('Geser L menjauh dari nilai setelan: f₁/fs berubah, reduksi puncak cepat hilang. Klik “Setel L” untuk mengembalikannya.', 'Move L away from the tuned value: f₁/fs changes and the peak reduction quickly disappears. Click “Tune L” to restore it.')}</li>
            <li>{t('Klik “ζ = 0,5%” (kolam renang biasa): muncul dua puncak tajam di kiri-kanan fs.', 'Click “ζ = 0.5%” (an ordinary swimming pool): two sharp peaks appear on either side of fs.')}</li>
            <li>{t('Naikkan μ dari 1% ke 4%: kedua puncak makin berjauhan dan makin rendah.', 'Raise μ from 1% to 4%: the two peaks move further apart and get lower.')}</li>
            <li>{t('Perdalam air dengan L disetel ulang: m₁/mw turun, jadi peredaman berkurang untuk massa air yang sama.', 'Deepen the water and re-tune L: m₁/mw drops, so the damping effect decreases for the same water mass.')}</li>
          </ol>
        </div>
      </div>
    </>
  )
}
