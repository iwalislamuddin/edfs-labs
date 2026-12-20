// Tab "Tangki Digetarkan": tangki di atas meja getar harmonik, tiga mode sloshing ganjil pertama.
import { useEffect, useMemo, useRef, useState } from 'react'
import { chart, fmt } from '../../lab/chart'
import { fitCanvas } from '../../lab/draw'
import { step, type FState } from '../../lab/forced'
import { drawPlot, PlotScale, type Sample } from '../../lab/plot'
import { C } from '../../lab/theme'
import { Check, Slider } from '../../ui/controls'
import { t } from '../../i18n'
import { defaults, niceGain, RANGES, type Key, type Params } from './model'
import { G, pressureShapes, RHO, tank, wallPressure, wallRatio, waterForce } from './physics'
import { drawTank, tankScale } from './stage'

const WINDOW = 12
const H = 1 / 2000
const SAMPLE_DT = 1 / 120
const R = RANGES.meja
// margin grafik lab/chart.ts (untuk memetakan pointer → frekuensi)
const CH_L = 54
const CH_R = 12

const rest = (p: Params): FState[] => [0, 1, 2].map(() => ({ u: 0, v: -p.ug * 2 * Math.PI * p.f, psi: 0 }))

export default function ShakeTab({ p, setP }: { p: Params; setP: (p: Params) => void }) {
  const [running, setRunning] = useState(true)
  const [speed, setSpeed] = useState(1)
  const [show, setShow] = useState({ exc: true, theo: true, mech: true, press: true })
  const [read, setRead] = useState({ t: 0, eta: 0, amp: 0, F: 0, Fpk: 0, pb: 0, pbPk: 0 })

  const tk = useMemo(() => tank(p.L, p.h, 3), [p.L, p.h])
  const sh = useMemo(() => pressureShapes(tk), [tk])
  const w = 2 * Math.PI * p.f
  const ratio = wallRatio(tk, p.z, w)
  const amp = ratio * p.ug
  const m1 = tk.modes[0]
  const m3 = tk.modes[1]
  const xmax = Math.min(R.f.max, Math.max(1, 1.3 * m3.f))
  const curve = useMemo(() => {
    const pts: [number, number][] = []
    for (let i = 1; i <= 400; i++) {
      const f = (i / 400) * xmax
      pts.push([f, wallRatio(tk, p.z, 2 * Math.PI * f)])
    }
    return pts
  }, [tk, p.z, xmax])
  const ymax = Math.max(3, Math.min(40, Math.max(...curve.map((c) => c[1]))) * 1.15)

  const live = useRef({ p, tk, sh, running, speed, show, amp, curve, xmax, ymax, measured: 0 })
  live.current = { ...live.current, p, tk, sh, running, speed, show, amp, curve, xmax, ymax }

  const stageRef = useRef<HTMLCanvasElement>(null)
  const plotRef = useRef<HTMLCanvasElement>(null)
  const freqRef = useRef<HTMLCanvasElement>(null)
  const sim = useRef({ st: rest(p), t: 0 })
  const hist = useRef<Sample[]>([])
  const histE = useRef<Sample[]>([])
  /** Riwayat gaya air (u = F, N/m) dan tekanan dasar dinding (u = p, Pa) untuk membaca puncaknya. */
  const histF = useRef<Sample[]>([])
  const histP = useRef<Sample[]>([])
  const plotScale = useRef(new PlotScale())
  const freqW = useRef(0)

  const restart = () => {
    sim.current = { st: rest(live.current.p), t: 0 }
    hist.current = []
    histE.current = []
    histF.current = []
    histP.current = []
    plotScale.current = new PlotScale()
    setRunning(true)
  }

  useEffect(() => {
    let raf = 0
    let last = performance.now()
    let lastRead = 0
    let lastSample = -1
    const frame = (now: number) => {
      const L = live.current
      const dtReal = Math.max(0, Math.min((now - last) / 1000, 0.05))
      last = now
      const s = sim.current
      const q = L.p
      const wq = 2 * Math.PI * q.f
      if (L.running) {
        let rem = dtReal * L.speed
        while (rem > 1e-12) {
          const h = Math.min(H, rem)
          s.st = s.st.map((x, i) => {
            const m = L.tk.modes[i]
            return step({ m: 1, k: m.w * m.w, c: 2 * q.z * m.w, p0: wq * wq * q.ug, w: wq }, x, h)
          })
          s.t += h
          rem -= h
        }
      }
      const psi = s.st[0].psi
      const ug = q.ug * Math.sin(psi)
      const betas = s.st.map((x, i) => -L.tk.modes[i].alpha * x.u)
      const etaL = betas.reduce((a, b) => a + b, 0)
      // gaya inersia: ag = −ω²·ug, sn = ωn²·un + 2ζωn·u̇n
      const ag = -wq * wq * ug
      const sn = s.st.map((x, i) => L.tk.modes[i].w ** 2 * x.u + 2 * q.z * L.tk.modes[i].w * x.v)
      const pw = wallPressure(L.sh, ag, sn)
      const pBase = pw[pw.length - 1]
      const F = waterForce(L.tk, ag, sn)
      if (L.running && (s.t - lastSample >= SAMPLE_DT || lastSample < 0 || s.t < lastSample)) {
        hist.current.push({ t: s.t, u: etaL })
        histE.current.push({ t: s.t, u: ug })
        histF.current.push({ t: s.t, u: F })
        histP.current.push({ t: s.t, u: pBase })
        lastSample = s.t
        const cut = s.t - WINDOW - 1
        if (hist.current[0] && hist.current[0].t < cut) {
          hist.current = hist.current.filter((x) => x.t >= cut)
          histE.current = histE.current.filter((x) => x.t >= cut)
          histF.current = histF.current.filter((x) => x.t >= cut)
          histP.current = histP.current.filter((x) => x.t >= cut)
        }
      }
      // amplitudo terukur: puncak |η| pada dua periode terakhir (eksitasi atau mode 1, yang lebih panjang)
      const win = 2 * Math.max(1 / q.f, L.tk.modes[0].T)
      let measured = 0
      for (let i = hist.current.length - 1; i >= 0 && hist.current[i].t >= s.t - win; i--) measured = Math.max(measured, Math.abs(hist.current[i].u))
      L.measured = measured
      const peakOf = (arr: Sample[]) => {
        let m = 0
        for (let i = arr.length - 1; i >= 0 && arr[i].t >= s.t - win; i--) m = Math.max(m, Math.abs(arr[i].u))
        return m
      }
      const Fpk = peakOf(histF.current)
      const pbPk = peakOf(histP.current)

      const sc = stageRef.current
      if (sc) {
        const { w: cw, h: ch, ctx } = fitCanvas(sc)
        const gs = tankScale(cw, ch, q.L, q.h, q.fb, L.show.mech)
        const ref = Math.min(q.fb, Math.max(measured, Number.isFinite(L.amp) ? L.amp : 0))
        const peakU = Math.max(1e-9, ...s.st.slice(0, 1).map((x) => Math.abs(x.u)), measured / L.tk.modes[0].alpha)
        drawTank(ctx, cw, ch, {
          L: q.L,
          h: q.h,
          fb: q.fb,
          ks: L.tk.modes.map((m) => m.k),
          betas,
          ug,
          xk: niceGain(q.ug, gs, 14),
          yk: niceGain(ref, gs, 10),
          ground: 'meja',
          press: L.show.press ? { z: L.sh.z, p: pw, ref: Math.max(pbPk, RHO * G * measured, ...pw.map(Math.abs), 1e-6), unit: 'Pa' } : undefined,
          mech: L.show.mech ? { m0r: L.tk.m0r, m1r: L.tk.modes[0].mr, h0: L.tk.h0, h1: L.tk.modes[0].hc, u1n: Math.max(-1, Math.min(1, s.st[0].u / peakU)) } : undefined,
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
            name: 'η',
            mainLabel: t('η di dinding kiri', 'η at left wall'),
            peaks: [],
            showAmplitude: false,
            showPeriod: false,
            envelope: null,
            extra: L.show.exc ? [{ samples: histE.current, color: C.orange, dash: [6, 4], label: t('ug meja', 'ug table') }] : [],
            hlines: [
              ...(L.show.theo && q.z > 0 && Number.isFinite(L.amp) ? [{ v: L.amp, color: C.steel, label: t('±η₀ teori tunak', '±η₀ steady-state theory') }] : []),
              // garis bibir tangki hanya saat gelombang sudah mendekatinya (supaya skala grafik tidak mengecilkan gelombang kecil)
              ...(measured > 0.5 * q.fb ? [{ v: q.fb, color: C.red, label: t('bibir tangki (freeboard)', 'tank rim (freeboard)') }] : []),
            ],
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
        const [f1, f3] = [L.tk.modes[0].f, L.tk.modes[1].f]
        chart(ctx, 0, 0, cw, ch, {
          x: [0, L.xmax],
          y: [0, L.ymax],
          xlabel: 'f (Hz)',
          ylabel: 'η₀ / ug₀',
          series: [{ pts: L.curve, color: C.navy, label: t('teori (3 mode)', 'theory (3 modes)') }],
          vmarks: [
            { v: f1, color: C.greenSoft, label: 'f₁' },
            ...(f3 < L.xmax ? [{ v: f3, color: C.greenSoft, label: 'f₃' }] : []),
            { v: q.f, color: C.orange },
          ],
          dots: [
            { x: q.f, y: Math.min(L.ymax, L.amp / q.ug), color: C.orange, r: 5 },
            ...(measured > 0 ? [{ x: q.f, y: Math.min(L.ymax, measured / q.ug), color: C.green, label: t('terukur', 'measured') }] : []),
          ],
        })
      }
      if (now - lastRead > 120) {
        lastRead = now
        setRead({ t: s.t, eta: etaL, amp: measured, F, Fpk, pb: pBase, pbPk })
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [])

  const drag = useRef(false)
  const setFromPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const x = (e.clientX - r.left - CH_L) / Math.max(1, freqW.current - CH_L - CH_R)
    const f = Math.min(R.f.max, Math.max(R.f.min, Math.round(x * xmax * 100) / 100))
    if (f !== p.f) setP({ ...p, f })
  }
  const set = (key: Key) => (v: number) => setP({ ...p, [key]: v })
  const setF = (f: number) => setP({ ...p, f: Math.min(R.f.max, Math.max(R.f.min, Math.round(f * 100) / 100)) })
  const cmv = (v: number) => `${fmt(v * 100, 2)} cm`
  const spill = read.amp > p.fb
  const nonlinear = read.amp > 0.3 * p.h
  /** Gaya inersia bila seluruh air bergerak kaku bersama tangki (N/m). */
  const Frigid = tk.mw * w * w * p.ug

  return (
    <>
      <div className="room-grid">
        <section className="stage-col">
          <div className="card stage-card">
            <canvas ref={stageRef} className="stage" style={{ height: 340 }} />
            <div className="stage-tip">{t('Geser grafik respons frekuensi untuk mengubah frekuensi meja.', 'Drag the frequency response chart to change the table frequency.')}</div>
            <div className="stage-live">
              <span>t = {fmt(read.t, 2)} s</span>
              <span>η = {cmv(read.eta)}</span>
              <span style={{ color: spill ? 'var(--orange)' : 'var(--green)' }}>{spill ? t('air melimpah', 'water overtops') : t('di bawah bibir tangki ✓', 'below the rim ✓')}</span>
            </div>
          </div>
          <div className="card plot-card">
            <div className="plot-head">
              <b>{t('Elevasi muka air di dinding terhadap waktu', 'Water surface elevation at the wall vs time')}</b>
              <div className="plot-opts">
                <Check label={t('Gerak meja', 'Table motion')} checked={show.exc} onChange={(v) => setShow({ ...show, exc: v })} />
                <Check label={t('Amplitudo tunak teori', 'Steady-state amplitude (theory)')} checked={show.theo} onChange={(v) => setShow({ ...show, theo: v })} />
              </div>
            </div>
            <canvas ref={plotRef} className="plot" />
          </div>
          <div className="card plot-card">
            <div className="plot-head">
              <b>{t('Respons frekuensi — amplitudo gelombang di dinding per amplitudo meja', 'Frequency response — wave amplitude at the wall per table amplitude')}</b>
            </div>
            <canvas
              ref={freqRef}
              className="plot"
              style={{ height: 280, cursor: 'ew-resize', touchAction: 'none' }}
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
            <h3>{t('Tangki & air', 'Tank & water')}</h3>
            <Slider label={t('Panjang tangki', 'Tank length')} symbol="L" unit="m" value={p.L} {...R.L} onChange={set('L')} hint={t('searah getaran', 'along the shaking direction')} />
            <Slider label={t('Kedalaman air', 'Water depth')} symbol="h" unit="m" value={p.h} {...R.h} onChange={set('h')} hint={`h/L = ${fmt(p.h / p.L, 2)} · f₁ = ${fmt(m1.f, 3)} Hz`} />
            <Slider label="Freeboard" symbol="fb" unit="m" value={p.fb} {...R.fb} onChange={set('fb')} hint={t('jarak muka air diam ke bibir tangki', 'still water level to the tank rim')} />
            <Slider label={t('Redaman sloshing', 'Sloshing damping')} symbol="ζ" unit="" value={p.z} {...R.z} onChange={set('z')} hint={t('air polos ≈ 0,005; dengan sekat/kasa lebih besar', 'plain water ≈ 0.005; larger with baffles/screens')} />
            <div className="btn-row">
              <button className="btn ghost sm" onClick={() => setP({ ...p, z: 0.005 })}>
                ζ = {t('0,5%', '0.5%')}
              </button>
              <button className="btn ghost sm" onClick={() => setP({ ...p, z: 0.02 })}>
                ζ = 2%
              </button>
              <button className="btn ghost sm" onClick={() => setP(defaults('meja'))}>
                {t('Bawaan', 'Default')}
              </button>
            </div>
          </div>

          <div className="card">
            <h3>{t('Meja getar', 'Shake table')}</h3>
            <Slider label={t('Frekuensi', 'Frequency')} symbol="f" unit="Hz" value={p.f} {...R.f} onChange={set('f')} hint={`f/f₁ = ${fmt(p.f / m1.f, 3)}`} />
            <Slider label={t('Amplitudo meja', 'Table amplitude')} symbol="ug₀" unit="cm" value={Number((p.ug * 100).toFixed(1))} min={R.ug.min * 100} max={R.ug.max * 100} step={R.ug.step * 100} onChange={(v) => setP({ ...p, ug: v / 100 })} />
            <div className="btn-row">
              <button className="btn ghost sm" onClick={() => setF(m1.f)} title={t('Resonansi mode pertama', 'First-mode resonance')}>
                f = f₁
              </button>
              <button className="btn ghost sm" onClick={() => setF(m3.f)} title={t('Resonansi mode ketiga', 'Third-mode resonance')}>
                f = f₃
              </button>
              <button className="btn ghost sm" onClick={() => setF(0.5 * m1.f)}>
                {t('0,5 f₁', '0.5 f₁')}
              </button>
              <button className="btn ghost sm" onClick={() => setF(1.5 * m1.f)}>
                {t('1,5 f₁', '1.5 f₁')}
              </button>
            </div>
          </div>

          <div className="card">
            <h3>{t('Kontrol', 'Controls')}</h3>
            <div className="btn-row">
              <button className="btn primary sm" onClick={() => setRunning(!running)}>
                {running ? t('❚❚ Jeda', '❚❚ Pause') : t('▶ Jalan', '▶ Run')}
              </button>
              <button className="btn ghost sm" onClick={restart} title={t('Air diam saat meja mulai bergetar', 'Water at rest when the table starts')}>
                {t('⟲ Dari diam', '⟲ From rest')}
              </button>
              <select className="speed" value={speed} onChange={(e) => setSpeed(Number(e.target.value))} aria-label={t('Kecepatan', 'Speed')}>
                <option value={2}>2×</option>
                <option value={1}>1×</option>
                <option value={0.5}>{t('0,5×', '0.5×')}</option>
                <option value={0.25}>{t('0,25×', '0.25×')}</option>
              </select>
            </div>
            <div className="btn-row">
              <Check label={t('Model mekanis', 'Mechanical model')} checked={show.mech} onChange={(v) => setShow({ ...show, mech: v })} />
              <Check label={t('Tekanan di dinding', 'Wall pressure')} checked={show.press} onChange={(v) => setShow({ ...show, press: v })} />
            </div>
          </div>

          <div className="card">
            <h3>{t('Gaya & tekanan lateral', 'Lateral force & pressure')}</h3>
            <table className="readout">
              <tbody>
                <tr>
                  <th>F {t('air → tangki', 'water → tank')}</th>
                  <td>{fmt(read.F, 1)} N/m</td>
                  <th>F {t('puncak', 'peak')}</th>
                  <td>{fmt(read.Fpk, 1)} N/m</td>
                </tr>
                <tr>
                  <th>{t('bila air kaku', 'if water were rigid')} mw·ag₀</th>
                  <td>{fmt(Frigid, 1)} N/m</td>
                  <th>F {t('puncak', 'peak')} / {t('kaku', 'rigid')}</th>
                  <td>{fmt(read.Fpk / Frigid, 2)}</td>
                </tr>
                <tr>
                  <th>p {t('dasar dinding', 'at wall base')}</th>
                  <td>{fmt(read.pb, 0)} Pa</td>
                  <th>p {t('puncak', 'peak')}</th>
                  <td>{fmt(read.pbPk, 0)} Pa</td>
                </tr>
                <tr>
                  <th>{t('hidrostatik', 'hydrostatic')} ρgh</th>
                  <td>{fmt(RHO * G * p.h, 0)} Pa</td>
                  <th>p {t('puncak', 'peak')} / ρgh</th>
                  <td>{fmt(read.pbPk / (RHO * G * p.h), 3)}</td>
                </tr>
              </tbody>
            </table>
            <p className="slider-hint" style={{ marginTop: 6 }}>
              {t('Per meter lebar tangki. Tekanan yang digambar adalah tambahan di atas hidrostatik: oranye = bertambah, abu-abu = berkurang. Puncak dibaca dari dua periode terakhir.', 'Per metre of tank width. The pressure drawn is the addition on top of hydrostatic: orange = increased, grey = reduced. Peaks are read from the last two periods.')}
            </p>
          </div>

          <div className="card">
            <h3>{t('Teori vs terukur', 'Theory vs measured')}</h3>
            <table className="readout">
              <tbody>
                <tr>
                  <th>f₁ / T₁</th>
                  <td>
                    {fmt(m1.f, 3)} Hz / {fmt(m1.T, 2)} s
                  </td>
                  <th>f₃</th>
                  <td>{fmt(m3.f, 3)} Hz</td>
                </tr>
                <tr>
                  <th>η₀/ug₀ {t('teori', 'theory')}</th>
                  <td>{fmt(ratio, 2)}</td>
                  <th>η₀/ug₀ {t('terukur', 'measured')}</th>
                  <td>{fmt(read.amp / p.ug, 2)}</td>
                </tr>
                <tr>
                  <th>η₀ {t('teori', 'theory')}</th>
                  <td>{Number.isFinite(amp) ? cmv(amp) : '∞'}</td>
                  <th>η₀ {t('terukur', 'measured')}</th>
                  <td>{cmv(read.amp)}</td>
                </tr>
                <tr>
                  <th>m₁/mw ({t('konvektif', 'convective')})</th>
                  <td>{fmt(m1.mr * 100, 1)}%</td>
                  <th>m₀/mw ({t('impulsif', 'impulsive')})</th>
                  <td>{fmt(tk.m0r * 100, 1)}%</td>
                </tr>
                <tr>
                  <th>h₁</th>
                  <td>{fmt(m1.hc, 3)} m</td>
                  <th>h₀</th>
                  <td>{fmt(tk.h0, 3)} m</td>
                </tr>
                <tr>
                  <th>Freeboard</th>
                  <td style={{ color: spill ? 'var(--orange)' : undefined }}>{spill ? t('terlampaui', 'exceeded') : t('cukup', 'sufficient')}</td>
                  <th>η₀/h</th>
                  <td style={{ color: nonlinear ? 'var(--orange)' : undefined }}>{fmt(read.amp / p.h, 2)}</td>
                </tr>
              </tbody>
            </table>
            <p className="slider-hint" style={{ marginTop: 6 }}>
              {nonlinear
                ? t('η₀/h > 0,3: di luar batas teori linear. Gelombang nyata akan pecah dan menghantam dinding; angka di sini hanya indikasi.', 'η₀/h > 0.3: beyond linear theory. Real waves would break and slam the wall; the numbers here are only indicative.')
                : t('Model linear (amplitudo kecil). Air yang melimpah tidak dikeluarkan dari tangki.', 'Linear model (small amplitude). Overtopping water is not removed from the tank.')}
            </p>
          </div>
        </aside>
      </div>

      <div className="notes">
        <div className="card">
          <h3>{t('Catatan konsep', 'Concept notes')}</h3>
          <ul>
            <li>
              {t('Frekuensi sloshing tangki persegi:', 'Sloshing frequency of a rectangular tank:')} <code>ωn² = (nπg/L)·tanh(nπh/L)</code>. {t('Hanya bergantung pada geometri — bukan massa jenis cairan. Mode 1 di sini:', 'It depends only on geometry — not on the liquid density. Mode 1 here:')} <b>{fmt(m1.f, 3)} Hz</b>.
            </li>
            <li>
              {t('Gerak horizontal hanya membangkitkan mode', 'Horizontal motion only excites')} <b>{t('ganjil', 'odd')}</b> {t('(n = 1, 3, 5…): satu sisi naik, sisi lain turun. Mode genap simetris dan tidak tereksitasi.', 'modes (n = 1, 3, 5…): one side rises, the other falls. Even modes are symmetric and are not excited.')}
            </li>
            <li>
              <b>{t('Model mekanis ekuivalen', 'Equivalent mechanical model')}</b> (Housner): {t('sebagian air', 'part of the water')} (m₀ = {fmt(tk.m0r * 100, 0)}%) {t('bergerak kaku bersama tangki, sisanya', 'moves rigidly with the tank, the rest')} (m₁ = {fmt(m1.mr * 100, 0)}%) {t('berayun seperti massa berpegas dengan frekuensi f₁. Tangki dangkal: hampir semua air berayun. Tangki tinggi: hampir semua air ikut tangki.', 'sloshes like a sprung mass at frequency f₁. Shallow tank: nearly all water sloshes. Tall tank: nearly all water moves with the tank.')}
            </li>
            <li>
              {t('Air dangkal (h/L kecil):', 'Shallow water (small h/L):')} <code>T₁ → 2L/√(gh)</code> {t('— rumus Merian untuk seiche di danau dan pelabuhan.', '— Merian’s formula for seiches in lakes and harbours.')}
            </li>
            <li>
              <b>{t('Gaya lateral berasal dari inersia air.', 'The lateral force comes from the inertia of the water.')}</b> <code>F = −m₀·ag − Σ mn·(ün + ag)</code>. {t('Bagian impulsif memberi tekanan yang membesar ke dasar; bagian konvektif memberi tekanan terbesar di dekat permukaan (ρgη). Di resonansi, gaya total bisa berkali-kali gaya “air kaku” mw·ag.', 'The impulsive part gives a pressure that grows towards the base; the convective part gives its largest pressure near the surface (ρgη). At resonance the total force can be many times the “rigid water” force mw·ag.')}
            </li>
            <li>{t('Redaman air polos sangat kecil (≈ 0,5%), sehingga puncak resonansi sangat tajam dan gelombang lama hilangnya.', 'Plain water has very little damping (≈ 0.5%), so the resonance peak is very sharp and waves take a long time to die out.')}</li>
          </ul>
        </div>
        <div className="card">
          <h3>{t('Coba ini', 'Try this')}</h3>
          <ol>
            <li>{t('Klik “f = f₁” lalu “⟲ Dari diam”: gelombang tumbuh sampai melewati bibir tangki walau meja hanya bergerak beberapa milimeter.', 'Click “f = f₁” then “⟲ From rest”: the wave grows past the rim even though the table moves only a few millimetres.')}</li>
            <li>{t('Klik “f = f₃”: muncul bentuk gelombang dengan tiga setengah-gelombang, amplitudonya jauh lebih kecil.', 'Click “f = f₃”: a shape with three half-waves appears, with a much smaller amplitude.')}</li>
            <li>{t('Naikkan frekuensi jauh di atas f₁: meja bergetar cepat tetapi air nyaris diam.', 'Raise the frequency well above f₁: the table shakes fast but the water barely moves.')}</li>
            <li>{t('Perkecil h dengan L tetap: f₁ turun dan m₁ naik. Perbesar h: f₁ mendekati batas air dalam √(πg/L)/2π.', 'Reduce h with L fixed: f₁ drops and m₁ rises. Increase h: f₁ approaches the deep-water limit √(πg/L)/2π.')}</li>
            <li>{t('Naikkan ζ ke 0,08 (seperti memasang sekat): puncak resonansi turun drastis.', 'Raise ζ to 0.08 (like adding baffles): the resonance peak drops sharply.')}</li>
          </ol>
        </div>
      </div>
    </>
  )
}
