import { useEffect, useMemo, useRef, useState } from 'react'
import { fmt } from '../../lab/chart'
import { fitCanvas } from '../../lab/draw'
import { t } from '../../i18n'
import { Segmented, Slider } from '../../ui/controls'
import { drawChart } from './charts'
import { dst, G, moveEnd, omega, period, RAD_DEG, residual1, simSwing, simulate, swingPeriod, type Hist, type SwingHist } from './lift'
import { clampParams, parseQuery, RANGES, ropeOf, scnOf, swingOf, TABS, toQuery, type Params, type Tab } from './model'
import { dafFormula, drawStage, type StageIn } from './stage'

export default function DynamicLiftingRoom({ query, onQuery }: { query: string; onQuery: (q: string) => void }) {
  const init = useMemo(() => parseQuery(query), []) // eslint-disable-line react-hooks/exhaustive-deps
  const [tab, setTab] = useState<Tab>(init.tab)
  const [p, setP] = useState<Params>(init.p)
  const [slow, setSlow] = useState<'1' | '0.5' | '0.2'>('0.5')
  const [fast, setFast] = useState<'1' | '2' | '4'>('1')
  const [, setTick] = useState(0)
  const stageRef = useRef<HTMLCanvasElement>(null)
  const plotRef = useRef<HTMLCanvasElement>(null)
  const run = useRef({ t: 0, play: true })

  // riwayat waktu dihitung sekali per perubahan parameter, lalu diputar ulang
  const scene = useMemo<Omit<StageIn, 't'>>(() => {
    if (tab === 'ayun') return { kind: 'swing', sw: swingOf(p), hist: simSwing(swingOf(p)), W: p.W }
    const rope = ropeOf(p), scn = scnOf(tab, p)
    return { kind: 'hoist', rope, scn, hist: simulate(rope, scn), cap: p.cap }
  }, [tab, p])
  const speed = tab === 'ayun' ? Number(fast) : Number(slow)
  const live = useRef({ scene, speed })
  live.current = { scene, speed }

  useEffect(() => onQuery(toQuery({ tab, p })), [tab, p]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { run.current = { t: 0, play: true } }, [scene])

  useEffect(() => {
    let raf = 0
    let last = performance.now()
    let ui = 0
    const frame = (now: number) => {
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000))
      last = now
      const L = live.current
      const R = run.current
      if (R.play) {
        R.t += dt * L.speed
        if (R.t >= L.scene.hist.tEnd) { R.t = L.scene.hist.tEnd; R.play = false; setTick((x) => x + 1) }
      }
      const sg = fitCanvas(stageRef.current!)
      const pg = fitCanvas(plotRef.current!)
      const s = { ...L.scene, t: R.t } as StageIn
      drawStage(sg.ctx, sg.w, sg.h, s)
      drawChart(pg.ctx, pg.w, pg.h, s)
      if (now - ui > 250) { ui = now; setTick((x) => x + 1) }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [])

  const set = (key: keyof Params) => (v: number) => setP((o) => clampParams({ ...o, [key]: v }))
  const sl = (key: keyof Params, label: string, symbol: string, unit: string, hint?: string) => (
    <Slider label={label} symbol={symbol} unit={unit} value={p[key]} {...RANGES[key]} onChange={set(key)} hint={hint} />
  )
  const R = run.current
  const playCard = (
    <div className="card">
      <h3>{t('Putar', 'Playback')}</h3>
      <div className="btn-row">
        <button className="btn primary sm" onClick={() => { if (R.play) R.play = false; else { if (R.t >= scene.hist.tEnd) R.t = 0; R.play = true } setTick((x) => x + 1) }}>{R.play ? t('Jeda', 'Pause') : t('Mulai', 'Start')}</button>
        <button className="btn ghost sm" onClick={() => { R.t = 0; R.play = true; setTick((x) => x + 1) }}>{t('Ulang', 'Restart')}</button>
      </div>
      <div style={{ marginTop: 10 }}>
        {tab === 'ayun'
          ? <Segmented value={fast} options={[{ id: '1', label: '1×' }, { id: '2', label: '2×' }, { id: '4', label: '4×' }]} onChange={setFast} />
          : <Segmented value={slow} options={[{ id: '1', label: '1×' }, { id: '0.5', label: t('0,5×', '0.5×') }, { id: '0.2', label: t('0,2×', '0.2×') }]} onChange={setSlow} />}
      </div>
    </div>
  )
  const ropeCard = (
    <div className="card">
      <h3>{t('Beban dan tali', 'Load and rope')}</h3>
      {sl('W', t('Berat beban', 'Load weight'), 'W', 'kN')}
      {sl('lr', t('Panjang tali yang meregang', 'Stretching rope length'), 'L', 'm', t('tali panjang = lebih lentur', 'a long rope = more flexible'))}
      {sl('ea', t('Kekakuan aksial tali', 'Rope axial stiffness'), 'EA', 'kN')}
      {sl('zeta', t('Rasio redaman', 'Damping ratio'), 'ζ', '')}
      {sl('cap', t('Batas izin gaya tali', 'Allowable rope force'), 'T izin', 'kN')}
    </div>
  )

  return (
    <div className="room">
      <div className="room-bar">
        <a href="#/" className="crumb">← Lobby</a>
        <span className="crumb-path">Zone Lifting › <b>Room Dynamic Lifting</b></span>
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
              <b>{tab === 'ayun' ? t('Sudut ayunan terhadap waktu', 'Swing angle vs time') : t('Gaya tali terhadap waktu', 'Rope force vs time')}</b>
              <span style={{ color: 'var(--mute)', fontSize: 13 }}>{tab === 'ayun' ? 'T = 2π√(l/g)' : tab === 'angkat' && p.md === 1 ? 'DAF = 1 + √(1 + 2h/δst)' : 'DAF = 1 + v / √(g·δst)'}</span>
            </div>
            <canvas ref={plotRef} className="plot" style={{ height: 290 }} />
          </div>
        </section>
        <aside className="side-col">
          {playCard}
          {tab === 'angkat' && (
            <>
              <div className="card">
                <h3>{t('Kejadian', 'Event')}</h3>
                <Segmented value={String(p.md)} options={[{ id: '0', label: t('Disentak dari tanah', 'Snatched off the ground') }, { id: '1', label: t('Jatuh ke tali kendur', 'Dropped onto slack rope') }]} onChange={(v) => set('md')(Number(v))} />
                {p.md === 0 ? (
                  <>
                    {sl('v', t('Kecepatan angkat drum', 'Drum hoisting speed'), 'v', 'm/s')}
                    {sl('ta', t('Waktu mencapai kecepatan itu', 'Time to reach that speed'), 'ta', 's', t('0 = langsung kecepatan penuh', '0 = full speed at once'))}
                    {sl('s0', t('Tali kendur di awal', 'Initial rope slack'), 's0', 'm')}
                  </>
                ) : sl('h', t('Tinggi jatuh bebas', 'Free-fall height'), 'h', 'm', t('0 = beban dilepas tepat saat tali kencang', '0 = load released just as the rope is taut'))}
              </div>
              {ropeCard}
              <div className="card"><h3>{t('Hasil', 'Results')}</h3><HoistTable p={p} tab={tab} hist={scene.hist as Hist} /></div>
            </>
          )}
          {tab === 'rem' && (
            <>
              <div className="card">
                <h3>{t('Pengereman', 'Braking')}</h3>
                <Segmented value={String(p.dr)} options={[{ id: '0', label: t('Sedang turun', 'While lowering') }, { id: '1', label: t('Sedang naik', 'While hoisting') }]} onChange={(v) => set('dr')(Number(v))} />
                {sl('vb', t('Kecepatan sebelum direm', 'Speed before braking'), 'v', 'm/s')}
                {sl('tb', t('Lama pengereman', 'Braking time'), 'tb', 's', t('0 = berhenti seketika', '0 = instant stop'))}
                <button className="btn ghost sm" onClick={() => set('tb')(Math.round(period(ropeOf(p)) * 20) / 20)} title={t('lama pengereman = satu periode getar beban', 'braking time = one natural period of the load')}>{t('Atur tb = periode alami', 'Set tb = natural period')}</button>
              </div>
              {ropeCard}
              <div className="card"><h3>{t('Hasil', 'Results')}</h3><HoistTable p={p} tab={tab} hist={scene.hist as Hist} /></div>
            </>
          )}
          {tab === 'ayun' && (
            <>
              <div className="card">
                <h3>{t('Tali dan troli', 'Rope and trolley')}</h3>
                {sl('l', t('Panjang tali (troli ke titik berat beban)', 'Rope length (trolley to load centre of gravity)'), 'l', 'm')}
                {sl('ac', t('Percepatan dan perlambatan troli', 'Trolley acceleration and deceleration'), 'a', 'm/s²')}
                {sl('tac', t('Lama percepatan', 'Acceleration time'), 'ta', 's')}
                <button className="btn ghost sm" onClick={() => set('tac')(Math.round(swingPeriod(p.l) * 10) / 10)} title={t('lama percepatan = satu periode ayunan: ayunan saling meniadakan', 'acceleration time = one swing period: the swing cancels out')}>{t('Atur ta = periode ayunan', 'Set ta = swing period')}</button>
                {sl('tc', t('Lama melaju dengan kecepatan tetap', 'Cruising time at constant speed'), 'tc', 's')}
                {sl('zs', t('Rasio redaman ayunan', 'Swing damping ratio'), 'ζ', '')}
                {sl('W', t('Berat beban', 'Load weight'), 'W', 'kN')}
              </div>
              <div className="card"><h3>{t('Hasil', 'Results')}</h3><SwingTable p={p} hist={scene.hist as SwingHist} /></div>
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

function HoistTable({ p, tab, hist }: { p: Params; tab: Tab; hist: Hist }) {
  const r = ropeOf(p)
  const scn = scnOf(tab, p)
  const daf = dafFormula(r, scn)
  const sim = hist.Tmax / r.W
  const rows: [string, string][] = [
    [t('Kekakuan tali k = EA/L', 'Rope stiffness k = EA/L'), `${fmt(r.k, 0)} kN/m`],
    [t('Regang statis δst = W/k', 'Static stretch δst = W/k'), `${fmt(dst(r) * 1000, 1)} mm`],
    [t('Frekuensi / periode alami', 'Natural frequency / period'), `${fmt(omega(r) / (2 * Math.PI), 2)} Hz / ${fmt(period(r), 2)} s`],
    [t('DAF rumus (tanpa redaman)', 'DAF formula (undamped)'), fmt(daf, 3)],
    [t('DAF simulasi', 'DAF simulated'), fmt(sim, 3)],
    [t('Gaya tali puncak', 'Peak rope force'), `${fmt(hist.Tmax, 1)} kN`],
    [t('Gaya tali terkecil', 'Minimum rope force'), hist.Tmin <= 1e-6 ? t('0 (tali kendur lagi)', '0 (rope goes slack again)') : `${fmt(hist.Tmin, 1)} kN`],
    [t('Pemakaian batas izin', 'Limit utilisation'), `${fmt((100 * hist.Tmax) / p.cap, 0)}%`],
  ]
  if (scn.kind === 'rem' && scn.tb > 0) rows.splice(3, 0, [t('Perlambatan a = v/tb', 'Deceleration a = v/tb'), `${fmt(scn.v / scn.tb, 2)} m/s² (${fmt(scn.v / scn.tb / G, 3)} g)`])
  return (
    <>
      <Tbl rows={rows} />
      <small className="slider-hint" style={{ marginTop: 6 }}>
        {scn.kind === 'angkat' && scn.ta > 0
          ? t('Rumus berlaku untuk kecepatan penuh seketika (ta = 0); dengan percepatan halus puncaknya lebih rendah.', 'The formula applies to full speed at once (ta = 0); with a smooth start the peak is lower.')
          : t('Standar desain memakai DAF tetap (sering 1,1–1,3 di darat, lebih besar di lepas pantai); model ini menunjukkan dari mana angka itu berasal.', 'Design codes use a fixed DAF (often 1.1–1.3 onshore, larger offshore); this model shows where that number comes from.')}
      </small>
    </>
  )
}
function SwingTable({ p, hist }: { p: Params; hist: SwingHist }) {
  const s = swingOf(p)
  const T = swingPeriod(p.l)
  return (
    <>
      <Tbl rows={[
        [t('Periode ayunan T = 2π√(l/g)', 'Swing period T = 2π√(l/g)'), `${fmt(T, 2)} s`],
        [t('ta / T', 'ta / T'), fmt(p.tac / T, 2)],
        [t('Kecepatan melaju a·ta', 'Cruise speed a·ta'), `${fmt(p.ac * p.tac, 2)} m/s`],
        [t('Jarak tempuh troli', 'Trolley travel'), `${fmt(p.ac * p.tac * (p.tac + p.tc), 1)} m ${t('dalam', 'in')} ${fmt(moveEnd(s), 1)} s`],
        [t('Sudut setimbang semu atan(a/g)', 'Quasi-static angle atan(a/g)'), `${fmt(Math.atan(p.ac / G) * RAD_DEG, 2)}°`],
        [t('Ayunan maks', 'Max swing'), `${fmt(hist.thMax * RAD_DEG, 2)}° (±${fmt(p.l * Math.sin(hist.thMax), 2)} m)`],
        [t('Ayunan sisa setelah berhenti', 'Residual swing after stopping'), `${fmt(hist.resid * RAD_DEG, 2)}° (±${fmt(p.l * Math.sin(hist.resid), 2)} m)`],
        [t('Sisa satu pulsa (rumus)', 'One-pulse residual (formula)'), `${fmt(residual1(s) * RAD_DEG, 2)}°`],
        [t('Gaya tali maks', 'Max rope force'), `${fmt(hist.TrMax, 3)} W`],
        [t('Gaya datar maks pada troli', 'Max horizontal force on trolley'), `${fmt(p.W * Math.tan(hist.thMax), 1)} kN`],
      ]} />
      <small className="slider-hint" style={{ marginTop: 6 }}>{t('Ayunan sisa bergantung pada dua pulsa (percepatan dan pengereman) serta jeda di antaranya; rumus satu pulsa berlaku untuk sudut kecil tanpa redaman.', 'The residual swing depends on both pulses (acceleration and braking) and the gap between them; the one-pulse formula holds for small angles without damping.')}</small>
    </>
  )
}

function Notes({ tab }: { tab: Tab }) {
  const concept =
    tab === 'angkat'
      ? [
          t('Tali adalah pegas: k = EA/L. Beban di ujungnya bergetar dengan periode T = 2π√(δst/g), dengan δst regang statis akibat berat beban.', 'A rope is a spring: k = EA/L. The load on its end vibrates with period T = 2π√(δst/g), where δst is the static stretch under the load weight.'),
          t('Saat tali menjadi kencang dengan kecepatan relatif v, energi kinetik ½mv² harus diserap regangan tali: T maks = W (1 + v/√(g·δst)).', 'When the rope goes taut with relative speed v, the kinetic energy ½mv² must be absorbed by rope strain: max T = W (1 + v/√(g·δst)).'),
          t('Beban yang dilepas tiba-tiba tanpa jatuh (h = 0) sudah memberi 2W. Jatuh setinggi h: DAF = 1 + √(1 + 2h/δst).', 'A load released suddenly with no fall (h = 0) already gives 2W. Falling a height h: DAF = 1 + √(1 + 2h/δst).'),
          t('Tali pendek dan kaku (δst kecil) menghasilkan sentakan lebih besar daripada tali panjang dan lentur untuk kecepatan yang sama.', 'A short, stiff rope (small δst) produces a bigger jolt than a long, flexible one at the same speed.'),
        ]
      : tab === 'rem'
        ? [
            t('Beban yang turun dengan kecepatan v membawa energi kinetik. Bila drum berhenti seketika, tali harus menyerapnya: rumusnya sama dengan angkat mendadak.', 'A load lowering at speed v carries kinetic energy. If the drum stops instantly the rope must absorb it: the formula is the same as for a sudden lift.'),
            t('Rem dengan perlambatan a selama tb: gaya tali bergetar di sekitar W(1 + a/g). Bila tb lebih dari setengah periode, puncaknya W(1 + 2a/g).', 'Braking with deceleration a over tb: the rope force oscillates about W(1 + a/g). If tb exceeds half a period, the peak is W(1 + 2a/g).'),
            t('Rem saat naik lebih dulu mengurangi gaya tali; bila turun sampai nol, tali kendur lalu menyentak kembali.', 'Braking while hoisting first reduces the rope force; if it drops to zero, the rope goes slack and then snatches again.'),
            t('Lama pengereman yang sama dengan periode alami membuat getaran sisa hampir hilang.', 'A braking time equal to the natural period leaves almost no residual vibration.'),
          ]
        : [
            t('Beban yang digantung adalah bandul dengan periode T = 2π√(l/g): hanya bergantung pada panjang tali, bukan berat beban.', 'A suspended load is a pendulum with period T = 2π√(l/g): it depends only on rope length, not on the load weight.'),
            t('Saat troli dipercepat, beban tertinggal dan berayun di sekitar sudut setimbang semu atan(a/g), sampai dua kalinya.', 'When the trolley accelerates, the load lags and swings about the quasi-static angle atan(a/g), reaching up to twice that.'),
            t('Ayunan sisa setelah satu pulsa percepatan: (2a/g)·|sin(π·ta/T)|. Bila ta = T, ayunan saling meniadakan: dasar kendali anti-ayun.', 'Residual swing after one acceleration pulse: (2a/g)·|sin(π·ta/T)|. With ta = T the swing cancels: the basis of anti-sway control.'),
            t('Tali miring berarti gaya datar W·tan θ pada troli, jib, dan struktur crane, serta radius kerja yang berubah.', 'An inclined rope means a horizontal force W·tan θ on the trolley, jib, and crane structure, and a changed working radius.'),
          ]
  const tryThis =
    tab === 'angkat'
      ? [
          t('Naikkan kecepatan drum dari 0,5 ke 1,5 m/s: puncak gaya tali naik linear dan melewati batas izin.', 'Raise the drum speed from 0.5 to 1.5 m/s: the peak rope force rises linearly and exceeds the limit.'),
          t('Atur waktu percepatan ta = 1 s: sentakan hampir hilang.', 'Set the acceleration time ta = 1 s: the jolt almost disappears.'),
          t('Pendekkan tali dari 20 m ke 5 m pada kecepatan yang sama: DAF naik.', 'Shorten the rope from 20 m to 5 m at the same speed: the DAF rises.'),
          t('Pilih "Jatuh ke tali kendur" dengan h = 0: gaya tali tetap dua kali berat beban.', 'Choose "Dropped onto slack rope" with h = 0: the rope force is still twice the load weight.'),
        ]
      : tab === 'rem'
        ? [
            t('Rem seketika (tb = 0) saat turun 1 m/s: bandingkan puncak dengan rumus.', 'Instant stop (tb = 0) while lowering at 1 m/s: compare the peak with the formula.'),
            t('Naikkan tb perlahan: puncak turun, lalu mendatar di 1 + 2a/g.', 'Increase tb slowly: the peak drops, then levels off at 1 + 2a/g.'),
            t('Tekan "Atur tb = periode alami" dengan arah naik: hampir tidak ada getaran sisa.', 'Press "Set tb = natural period" in the hoisting direction: almost no residual vibration.'),
            t('Rem seketika saat naik 1,5 m/s: tali kendur lalu menyentak.', 'Instant stop while hoisting at 1.5 m/s: the rope goes slack and then snatches.'),
          ]
        : [
            t('Dengan tali 15 m, coba ta = 2 s lalu tekan "Atur ta = periode ayunan": bandingkan ayunan sisa.', 'With a 15 m rope, try ta = 2 s, then press "Set ta = swing period": compare the residual swing.'),
            t('Ubah berat beban: periode dan sudut tidak berubah, hanya gaya datarnya.', 'Change the load weight: period and angle do not change, only the horizontal force.'),
            t('Panjangkan tali: periode bertambah, simpangan dalam meter membesar.', 'Lengthen the rope: the period grows and the offset in metres gets larger.'),
            t('Ubah lama melaju tc: ayunan dari pengereman bisa menambah atau meniadakan ayunan dari percepatan.', 'Change the cruising time tc: the braking swing can add to or cancel the acceleration swing.'),
          ]
  return (
    <div className="notes">
      <div className="card"><h3>{t('Catatan konsep', 'Concept notes')}</h3><ul>{concept.map((c, i) => <li key={i}>{c}</li>)}</ul></div>
      <div className="card"><h3>{t('Coba ini', 'Try this')}</h3><ol>{tryThis.map((c, i) => <li key={i}>{c}</li>)}</ol></div>
    </div>
  )
}
