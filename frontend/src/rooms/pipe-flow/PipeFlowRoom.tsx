import { useEffect, useMemo, useRef, useState } from 'react'
import { fmt } from '../../lab/chart'
import { fitCanvas } from '../../lab/draw'
import { Segmented, Slider } from '../../ui/controls'
import { NotesCards, Readout, type Row } from '../../ui/readout'
import { drawChart } from './charts'
import {
  clampParams,
  FLUIDS,
  parallelPipes,
  parseQuery,
  RANGES,
  resSys,
  SETUPS,
  toQuery,
  venturiOf,
  type Params,
  type Setup,
} from './model'
import {
  area,
  CAV_LIMIT,
  profile,
  solveParallel,
  solveReservoir,
  venturi,
  venturiQ,
  type Prof,
  type ResSol,
} from './pipe'
import { drawParallel, drawReservoir, drawVenturi, type Layout } from './stage'

function computeRes(p: Params) {
  const sys = resSys(p)
  const sol = solveReservoir(sys)
  const sj = solveReservoir(sys, 'swamee')
  const prof = profile(sys, sol, p.zi, p.zh, p.xh)
  return { sys, sol, sj, prof }
}

export default function PipeFlowRoom({ query, onQuery }: { query: string; onQuery: (q: string) => void }) {
  const init = useMemo(() => parseQuery(query), []) // eslint-disable-line react-hooks/exhaustive-deps
  const [setup, setSetup] = useState<Setup>(init.setup)
  const [p, setP] = useState<Params>(init.params)
  const [grabbing, setGrabbing] = useState(false)

  useEffect(() => onQuery(toQuery(setup, p)), [setup, p]) // eslint-disable-line react-hooks/exhaustive-deps

  const res = useMemo(() => computeRes(p), [p.H, p.zi, p.zh, p.xh, p.L, p.D, p.e, p.kin, p.kv, p.nu]) // eslint-disable-line react-hooks/exhaustive-deps
  const ven = useMemo(() => venturi(venturiOf(p)), [p.vQ, p.vD1, p.vD2, p.vCd, p.vh]) // eslint-disable-line react-hooks/exhaustive-deps
  const par = useMemo(() => {
    const { p1, p2, Qt, nu } = parallelPipes(p)
    return { p1, p2, nu, sol: solveParallel(p1, p2, nu, Qt), sj: solveParallel(p1, p2, nu, Qt, 'swamee') }
  }, [p.qT, p.d1, p.l1, p.d2, p.l2, p.e, p.k2, p.nu]) // eslint-disable-line react-hooks/exhaustive-deps

  const live = useRef({ setup, p, res, ven, par })
  live.current = { setup, p, res, ven, par }
  const stageRef = useRef<HTMLCanvasElement>(null)
  const plotRef = useRef<HTMLCanvasElement>(null)
  const layout = useRef<Layout | null>(null)
  const drag = useRef(false)

  useEffect(() => {
    let raf = 0
    const t0 = performance.now()
    const frame = (now: number) => {
      const L = live.current
      const t = (now - t0) / 1e3
      const c = stageRef.current
      if (c) {
        const { w, h, ctx } = fitCanvas(c)
        if (L.setup === 'reservoir') layout.current = drawReservoir(ctx, w, h, { p: L.p, sol: L.res.sol, prof: L.res.prof, t })
        else if (L.setup === 'venturi') layout.current = drawVenturi(ctx, w, h, { p: L.p, s: L.ven, t })
        else layout.current = drawParallel(ctx, w, h, { p: L.p, s: L.par.sol, t })
      }
      const pc = plotRef.current
      if (pc) {
        const { w, h, ctx } = fitCanvas(pc)
        drawChart(ctx, w, h, {
          setup: L.setup,
          p: L.p,
          res: { sys: L.res.sys, Q: L.res.sol.Q },
          par: { p1: L.par.p1, p2: L.par.p2, nu: L.par.nu, Q1: L.par.sol.Q1, Q2: L.par.sol.Q2, h: L.par.sol.h },
        })
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [])

  const set = (key: keyof Params) => (val: number) => setP((old) => clampParams({ ...old, [key]: val }))
  const setMany = (o: Partial<Params>) => setP((old) => clampParams({ ...old, ...o }))

  const local = (e: React.PointerEvent) => {
    const r = (e.target as HTMLCanvasElement).getBoundingClientRect()
    return [e.clientX - r.left, e.clientY - r.top] as const
  }
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const l = layout.current
    if (!l || setup !== 'reservoir') return
    const [x, y] = local(e)
    if (!l.hit(x, y)) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = true
    setGrabbing(true)
  }
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const l = layout.current
    if (!l) return
    const [x, y] = local(e)
    if (!drag.current) {
      e.currentTarget.style.cursor = l.hit(x, y) ? 'grab' : 'default'
      return
    }
    if (l.toZ) setMany({ zh: Math.round(Math.max(0, l.toZ(y)) * 10) / 10 })
  }
  const onUp = () => {
    drag.current = false
    setGrabbing(false)
  }

  const tip =
    setup === 'reservoir'
      ? 'Tarik titik oranye (puncak pipa) naik-turun: tekanan di puncak = HGL − z, turun di bawah −10 m berarti kavitasi / kolom air putus.'
      : setup === 'venturi'
        ? 'Ubah debit dan diameter leher: beda tekan naik ∝ Q², manometer membaca Δh; leher yang terlalu sempit memicu kavitasi.'
        : 'Pipa lebih besar dan lebih pendek menyalurkan debit lebih banyak; katup di pipa 2 menggeser pembagian debit.'

  return (
    <div className="room">
      <div className="room-bar">
        <a href="#/" className="crumb">
          ← Lobby
        </a>
        <span className="crumb-path">
          Zone Fluida › <b>Room Pipe Flow</b>
        </span>
        <Segmented value={setup} options={SETUPS.map((x) => ({ id: x.id, label: x.label, title: x.hint }))} onChange={setSetup} />
        <button className="btn ghost sm" onClick={() => navigator.clipboard?.writeText(location.href)} title="Salin tautan eksperimen ini (parameter tersimpan di URL)">
          Salin tautan
        </button>
      </div>

      <div className="room-grid">
        <section className="stage-col">
          <div className="card stage-card">
            <canvas
              ref={stageRef}
              className={`stage ${grabbing ? 'grabbing' : ''}`}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
            />
            <div className="stage-tip wide-only">{tip}</div>
          </div>
          <div className="card plot-card">
            <div className="plot-head">
              <b>{setup === 'reservoir' ? 'Kurva sistem: tinggi energi vs debit' : setup === 'venturi' ? 'Manometer vs debit' : 'Kehilangan tinggi vs debit tiap pipa'}</b>
              <span style={{ color: 'var(--mute)', fontSize: 13 }}>
                {setup === 'reservoir' ? 'perpotongan dengan H tersedia = debit kerja' : setup === 'venturi' ? 'Δh ∝ Q²' : 'debit dijumlahkan pada hf yang sama'}
              </span>
            </div>
            <canvas ref={plotRef} className="plot" />
          </div>
        </section>

        <aside className="side-col">
          {setup === 'reservoir' && <ResPanel p={p} set={set} setMany={setMany} />}
          {setup === 'venturi' && <VenPanel p={p} set={set} />}
          {setup === 'paralel' && <ParPanel p={p} set={set} setMany={setMany} />}
          <div className="card">
            <h3>{setup === 'reservoir' ? 'Hasil (Colebrook vs Swamee–Jain)' : setup === 'venturi' ? 'Hasil venturimeter' : 'Hasil pipa paralel (Colebrook vs Swamee–Jain)'}</h3>
            {setup === 'reservoir' && <ResTable p={p} sol={res.sol} sj={res.sj} prof={res.prof} />}
            {setup === 'venturi' && <VenTable p={p} />}
            {setup === 'paralel' && <ParTable sol={par.sol} sj={par.sj} p1D={par.p1.D} p2D={par.p2.D} />}
          </div>
        </aside>
      </div>

      <Notes setup={setup} />
    </div>
  )
}

// ---------- panel ----------

type SetFn = (key: keyof Params) => (v: number) => void

function FluidSelect({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const match = FLUIDS.find((f) => f.nu === value)
  return (
    <label className="check" style={{ marginBottom: 10, display: 'flex', justifyContent: 'space-between' }}>
      <span>Fluida</span>
      <select className="speed" value={match ? String(match.nu) : ''} onChange={(e) => e.target.value && onChange(Number(e.target.value))}>
        {!match && <option value="">ν = {fmt(value, 1)}</option>}
        {FLUIDS.map((f) => (
          <option key={f.label} value={f.nu}>
            {f.label} (ν = {f.nu})
          </option>
        ))}
      </select>
    </label>
  )
}

function ResPanel({ p, set, setMany }: { p: Params; set: SetFn; setMany: (o: Partial<Params>) => void }) {
  return (
    <>
      <div className="card">
        <h3>Reservoir & profil pipa</h3>
        <Slider label="Selisih muka air – ujung keluar" symbol="H" unit="m" value={p.H} {...RANGES.H} onChange={set('H')} />
        <Slider label="Elevasi pipa masuk" symbol="zi" unit="m" value={p.zi} {...RANGES.zi} onChange={set('zi')} />
        <Slider label="Elevasi puncak pipa" symbol="zh" unit="m" value={p.zh} {...RANGES.zh} onChange={set('zh')} hint="Di atas muka reservoir = sifon; puncak tertinggi dibatasi H + 9 m" />
        <Slider label="Posisi puncak (× L)" symbol="xh" unit="" value={p.xh} {...RANGES.xh} onChange={set('xh')} />
        <div className="btn-row" style={{ marginTop: 0 }}>
          <button className="btn ghost sm" onClick={() => setMany({ zh: Math.round((p.H + 4) * 10) / 10 })}>
            Sifon (puncak di atas muka air)
          </button>
          <button className="btn ghost sm" onClick={() => setMany({ zh: 0, zi: Math.min(p.zi, 0) })}>
            Pipa turun
          </button>
        </div>
      </div>
      <div className="card">
        <h3>Pipa & fluida</h3>
        <Slider label="Panjang" symbol="L" unit="m" value={p.L} {...RANGES.L} onChange={set('L')} />
        <Slider label="Diameter" symbol="D" unit="mm" value={p.D} {...RANGES.D} onChange={set('D')} />
        <Slider label="Kekasaran" symbol="ε" unit="mm" value={p.e} {...RANGES.e} onChange={set('e')} hint="PVC ≈ 0,0015 · baja ≈ 0,045 · besi cor ≈ 0,26 · beton ≈ 1" />
        <Slider label="Koefisien masuk" symbol="Kin" unit="" value={p.kin} {...RANGES.kin} onChange={set('kin')} hint="Tajam 0,5 · membulat ≈ 0,05" />
        <Slider label="Koefisien katup (di 0,6 L)" symbol="Kv" unit="" value={p.kv} {...RANGES.kv} onChange={set('kv')} />
        <FluidSelect value={p.nu} onChange={set('nu')} />
        <Slider label="Viskositas kinematik" symbol="ν" unit="×10⁻⁶ m²/s" value={p.nu} {...RANGES.nu} onChange={set('nu')} />
      </div>
    </>
  )
}

function VenPanel({ p, set }: { p: Params; set: SetFn }) {
  return (
    <div className="card">
      <h3>Venturimeter</h3>
      <Slider label="Debit" symbol="Q" unit="L/s" value={p.vQ} {...RANGES.vQ} onChange={set('vQ')} />
      <Slider label="Diameter pipa" symbol="D₁" unit="mm" value={p.vD1} {...RANGES.vD1} onChange={set('vD1')} />
      <Slider label="Diameter leher" symbol="D₂" unit="mm" value={p.vD2} {...RANGES.vD2} onChange={set('vD2')} hint="Dibatasi ≤ 0,9 D₁" />
      <Slider label="Koefisien debit" symbol="Cd" unit="" value={p.vCd} {...RANGES.vCd} onChange={set('vCd')} hint="Cd = 1: fluida ideal tanpa kehilangan" />
      <Slider label="Tinggi piezometrik di hulu" symbol="h₁" unit="m" value={p.vh} {...RANGES.vh} onChange={set('vh')} hint="Tinggi tekan gauge di penampang 1" />
    </div>
  )
}

function ParPanel({ p, set, setMany }: { p: Params; set: SetFn; setMany: (o: Partial<Params>) => void }) {
  return (
    <>
      <div className="card">
        <h3>Debit & fluida</h3>
        <Slider label="Debit total" symbol="Qt" unit="L/s" value={p.qT} {...RANGES.qT} onChange={set('qT')} />
        <Slider label="Kekasaran (kedua pipa)" symbol="ε" unit="mm" value={p.e} {...RANGES.e} onChange={set('e')} />
        <FluidSelect value={p.nu} onChange={set('nu')} />
      </div>
      <div className="card">
        <h3>Pipa 1</h3>
        <Slider label="Diameter" symbol="D₁" unit="mm" value={p.d1} {...RANGES.d1} onChange={set('d1')} />
        <Slider label="Panjang" symbol="L₁" unit="m" value={p.l1} {...RANGES.l1} onChange={set('l1')} />
      </div>
      <div className="card">
        <h3>Pipa 2</h3>
        <Slider label="Diameter" symbol="D₂" unit="mm" value={p.d2} {...RANGES.d2} onChange={set('d2')} />
        <Slider label="Panjang" symbol="L₂" unit="m" value={p.l2} {...RANGES.l2} onChange={set('l2')} />
        <Slider label="Koefisien katup" symbol="K₂" unit="" value={p.k2} {...RANGES.k2} onChange={set('k2')} />
        <div className="btn-row" style={{ marginTop: 0 }}>
          <button className="btn ghost sm" onClick={() => setMany({ d2: p.d1, l2: p.l1, k2: 0 })}>
            Pipa 2 = pipa 1
          </button>
        </div>
      </div>
    </>
  )
}

// ---------- tabel ----------

const kPa = 9.81

function ResTable({ p, sol, sj, prof }: { p: Params; sol: ResSol; sj: ResSol; prof: Prof }) {
  const cav = prof.pmin < CAV_LIMIT
  const xh = p.xh * p.L
  const pTop = p.H - p.kin * sol.hv - sol.Sf * xh - (xh > 0.6 * p.L ? p.kv * sol.hv : 0) - sol.hv - p.zh
  const rows: Row[] = [
    ['Debit Q', sol.Q * 1000, sj.Q * 1000, 'L/s', 2],
    ['Kecepatan V', sol.V, sj.V, 'm/s', 3],
    ['Bilangan Reynolds Re', sol.Re, sj.Re, '', 0],
    ['Faktor gesek f', sol.f, sj.f, '', 4],
    ['Tinggi kecepatan V²/2g', sol.hv, sj.hv, 'm', 3],
    ['Kehilangan gesekan hf = f·L/D·V²/2g', sol.hf, sj.hf, 'm', 3],
    ['Kehilangan minor (masuk + katup)', sol.hin + sol.hvalve, sj.hin + sj.hvalve, 'm', 3],
    ['Kemiringan garis energi Sf', sol.Sf, sj.Sf, '', 5],
    ['Tinggi tekan di puncak p/γ', pTop, null, 'm', 2],
    ['Tekanan di puncak', pTop * kPa, null, 'kPa', 1],
    ['Tinggi tekan terendah di pipa', prof.pmin, null, 'm', 2],
  ]
  const regime = sol.Re < 2000 ? 'laminar' : sol.Re < 4000 ? 'peralihan' : 'turbulen'
  return (
    <>
      <Readout rows={rows} first="Colebrook" second="Swamee–Jain" />
      <p style={{ fontSize: 13, margin: '8px 0 0' }}>
        Aliran <b>{regime}</b>.{' '}
        {cav ? (
          <b style={{ color: 'var(--red, #b5452f)' }}>
            Tekanan puncak mencapai tekanan uap: kolom air putus, hasil hitung tidak berlaku — turunkan puncak atau kurangi debit (perbesar K katup).
          </b>
        ) : (
          <>
            Neraca energi: <code>H = (1 + Kin + Kv + f·L/D)·V²/2g</code> = {fmt(p.H, 2)} m.
          </>
        )}
      </p>
      <small className="slider-hint" style={{ marginTop: 6 }}>
        V dicari dengan bagi-dua sampai H cocok. f dari Colebrook–White (kolom kiri) dan pendekatan eksplisit Swamee–Jain (kanan); laminar 64/Re,
        peralihan Re 2000–4000 diinterpolasi. Ujung keluar bebas: tekanan 0, energi sisa = V²/2g.
      </small>
    </>
  )
}

function VenTable({ p }: { p: Params }) {
  const v = venturiOf(p)
  const s = venturi(v)
  const Qm = venturiQ(v.D1, v.D2, v.Cd, s.dhMeas)
  const cav = s.p2abs < 0.24
  const rows: Row[] = [
    ['Kecepatan hulu V₁', s.V1, null, 'm/s', 3],
    ['Kecepatan leher V₂ = V₁·(D₁/D₂)²', s.V2, null, 'm/s', 3],
    ['Beda piezometrik ideal (V₂²−V₁²)/2g', s.dhIdeal, null, 'm', 3],
    ['Beda piezometrik terukur ÷ Cd²', s.dhMeas, null, 'm', 3],
    ['Simpangan raksa Δh', s.hg * 1000, null, 'mm', 1],
    ['Debit dari manometer', Qm * 1000, p.vQ, 'L/s', 2],
    ['Beda tekan p₁ − p₂', s.dhMeas * kPa, null, 'kPa', 2],
    ['Kehilangan energi 1→2', s.loss12, null, 'm', 4],
    ['Kehilangan difusor 2→3', s.loss23, null, 'm', 4],
    ['Tekanan absolut di leher', s.p2abs, null, 'm air', 2],
  ]
  return (
    <>
      <Readout rows={rows} first="Hitung" second="Masukan" />
      <p style={{ fontSize: 13, margin: '8px 0 0' }}>
        {cav ? (
          <b style={{ color: 'var(--red, #b5452f)' }}>Kavitasi di leher: tekanan absolut turun ke tekanan uap air (0,24 m). Naikkan h₁ atau perlebar leher.</b>
        ) : (
          <>
            Bernoulli 1→2: <code>h₁ + V₁²/2g = h₂ + V₂²/2g + kehilangan</code>; debit dibaca dari <code>Q = Cd·A₂·√(2gΔh/(1−β⁴))</code>.
          </>
        )}
      </p>
    </>
  )
}

function ParTable({ sol, sj, p1D, p2D }: { sol: ReturnType<typeof solveParallel>; sj: ReturnType<typeof solveParallel>; p1D: number; p2D: number }) {
  const rows: Row[] = [
    ['Kehilangan tinggi A–B hf', sol.h, sj.h, 'm', 3],
    ['Debit pipa 1', sol.Q1 * 1000, sj.Q1 * 1000, 'L/s', 2],
    ['Debit pipa 2', sol.Q2 * 1000, sj.Q2 * 1000, 'L/s', 2],
    ['Kecepatan pipa 1', sol.V1, sj.V1, 'm/s', 3],
    ['Kecepatan pipa 2', sol.V2, sj.V2, 'm/s', 3],
    ['Re pipa 1', sol.Re1, sj.Re1, '', 0],
    ['Re pipa 2', sol.Re2, sj.Re2, '', 0],
    ['f pipa 1', sol.f1, sj.f1, '', 4],
    ['f pipa 2', sol.f2, sj.f2, '', 4],
    ['Rasio luas A₁/A₂', area(p1D) / area(p2D), null, '', 2],
    ['Rasio debit Q₁/Q₂', sol.Q1 / sol.Q2, sj.Q1 / sj.Q2, '', 3],
  ]
  return (
    <>
      <Readout rows={rows} first="Colebrook" second="Swamee–Jain" />
      <small className="slider-hint" style={{ marginTop: 6 }}>
        Syarat paralel: hf pipa 1 = hf pipa 2 = hf A–B dan Q₁ + Q₂ = Qt. hf dicari dengan bagi-dua; tiap Q dihitung dari hf (kebalikan Darcy–Weisbach).
      </small>
    </>
  )
}

// ---------- catatan ----------

function Notes({ setup }: { setup: Setup }) {
  if (setup === 'reservoir') {
    return (
      <NotesCards
        concept={[
          <>
            <b>Bernoulli dengan kehilangan:</b> <code>z₁ + p₁/γ + V₁²/2g = z₂ + p₂/γ + V₂²/2g + hL</code>. Garis energi (EGL) turun akibat gesekan
            (landai) dan komponen (patah); garis hidrolis (HGL) selalu V²/2g di bawahnya.
          </>,
          <>
            <b>Darcy–Weisbach:</b> <code>hf = f·(L/D)·V²/2g</code>. Faktor gesek dari Colebrook; laminar <code>f = 64/Re</code> tidak bergantung kekasaran.
          </>,
          <>
            <b>Tekanan = HGL − z.</b> Di mana pipa naik di atas HGL tekanan gauge negatif; bila p/γ ≈ −(Patm − Pv) ≈ −10 m air berubah menjadi uap
            (kavitasi), kolom putus dan debit hitungan tidak lagi berlaku.
          </>,
        ]}
        tryThis={[
          'Naikkan puncak zh sampai kira-kira H + 4 (sifon): amati HGL memotong pipa dan tekanan puncak menjadi negatif.',
          'Naikkan terus zh atau debit (perkecil Kv): bagi kavitasi muncul — peringatan merah di atas panggung.',
          'Pasang katup Kv = 20: EGL jatuh tiba-tiba di 0,6 L dan debit turun; bandingkan dengan menambah panjang pipa.',
          'Pilih "Minyak berat": Re < 2000, f = 64/Re, kekasaran tak berpengaruh dan Colebrook = Swamee–Jain.',
          'Diameter 2× lebih besar: hf turun ≈ 2⁵ = 32× pada debit sama (hf ∝ Q²/D⁵).',
        ]}
      />
    )
  }
  if (setup === 'venturi') {
    return (
      <NotesCards
        concept={[
          <>
            <b>Kontinuitas:</b> <code>V₁A₁ = V₂A₂</code>, jadi di leher kecepatan naik dan tinggi tekan turun: <code>h₁ − h₂ = (V₂² − V₁²)/2g</code>.
          </>,
          <>
            <b>Pembacaan debit:</b> <code>Q = Cd·A₂·√(2gΔh / (1 − β⁴))</code>, β = D₂/D₁. Cd &lt; 1 memperhitungkan kehilangan 1→2; manometer raksa membaca <code>Δh·(γ/(γHg − γ))</code>.
          </>,
          <>
            <b>Difusor</b> memulihkan sebagian tekanan; kehilangan permanen kecil dibanding pipa dengan orifis. Terlalu sempit → tekanan leher mencapai tekanan uap.
          </>,
        ]}
        tryThis={[
          'Gandakan Q: simpangan manometer naik 4× (∝ Q²).',
          'Kecilkan D₂ ke 50 mm dengan h₁ rendah: tekanan absolut leher turun ke batas uap (kavitasi).',
          'Cd = 1: EGL datar dari 1 ke 2; turunkan Cd dan lihat EGL jatuh di antara 1 dan 2.',
          'Bandingkan "Debit dari manometer" dengan masukan Q — harus kembali ke nilai yang sama.',
        ]}
      />
    )
  }
  return (
    <NotesCards
      concept={[
        <>
          <b>Pipa paralel:</b> kedua pipa berawal dan berakhir di titik yang sama, sehingga kehilangan tinggi A–B sama: <code>hf₁ = hf₂</code>; debit dijumlahkan:{' '}
          <code>Q = Q₁ + Q₂</code>.
        </>,
        <>
          Pada aliran turbulen penuh hf ∝ Q²/D⁵, sehingga <code>Q₁/Q₂ ≈ (D₁/D₂)^2,5·√(L₂/L₁)</code>; pipa besar membawa porsi jauh lebih banyak.
        </>,
        <>Katup menambah K pada pipa itu saja — debitnya turun dan pipa lain mengambil alih sisanya.</>,
      ]}
      tryThis={[
        'Pipa 2 = pipa 1: debit terbagi sama rata.',
        'D₂ = 150 mm vs D₁ = 300 mm: dengan panjang sama pipa 1 membawa ≈ 85% (rumus (D₁/D₂)^2,5).',
        'Tutup sebagian katup di pipa 2 (K₂ naik): lihat pangsa pipa 1 naik dan hf total naik.',
        'Pilih minyak berat dan debit kecil: kedua pipa laminar, Q ∝ D⁴/L (Hagen–Poiseuille).',
      ]}
    />
  )
}
