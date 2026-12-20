// Katalog Zone & Room — sumber Lobby. Room 'live' punya modul di src/rooms/<slug>/.
// Teks Inggris: catalog.en.ts (dipasang di bawah bila bahasa aktif EN).
import { lang } from './i18n'
import { roomEn, zoneEn } from './catalog.en'

export interface Room {
  slug: string
  name: string
  desc: string
  state: 'live' | 'soon'
}

export interface Zone {
  id: string
  name: string
  tagline: string
  color: string
  rooms: Room[]
}

const zonesId: Zone[] = [
  {
    id: 'getaran',
    name: 'Getaran & Dinamika',
    tagline: 'Dasar dinamika struktur dan gempa',
    color: '#0d304b',
    rooms: [
      { slug: 'spring', name: 'Spring', desc: 'Pegas tarik, tekan, horizontal, rotasi. Hukum Hooke, periode, amplitudo, redaman.', state: 'live' },
      { slug: 'pendulum', name: 'Pendulum', desc: 'Bandul sederhana, sudut besar vs kecil, bandul ganda (chaos), bandul fisik.', state: 'live' },
      { slug: 'resonance', name: 'Resonance', desc: 'Gaya harmonik dan eksitasi dasar: transien, resonansi, Rd, fase, transmisibilitas.', state: 'live' },
      { slug: 'shear-building', name: 'Shear Building', desc: 'Portal geser 2–5 lantai: mode getar, massa efektif, lantai lunak, resonansi gerak tanah.', state: 'live' },
      { slug: 'earthquake', name: 'Earthquake', desc: 'Gempa sintetis, spektrum respons titik demi titik vs SNI 1726, isolasi dasar.', state: 'live' },
      { slug: 'machine', name: 'Machine Foundation', desc: 'Mesin rotasi & torak di atas blok tanah atau meja beton: start/stop melewati resonansi.', state: 'live' },
      { slug: 'sloshing', name: 'Sloshing', desc: 'Air berayun dalam tangki yang digetarkan: mode sloshing, tangki saat gempa (impulsif & konvektif), kolam di atap gedung sebagai peredam.', state: 'live' },
      { slug: 'hysteresis', name: 'Hysteresis', desc: 'Kurva histeresis M–θ dan V–Δ: uji siklik, luas loop = energi terdisipasi, redaman ekivalen, SDOF inelastis dan neraca energi saat gempa.', state: 'live' },
    ],
  },
  {
    id: 'struktur',
    name: 'Statika & Struktur',
    tagline: 'Gaya, keseimbangan, dan perilaku struktur 2D',
    color: '#0f5257',
    rooms: [
      { slug: 'structure', name: 'Structure Model', desc: 'Balok, portal, gable, truss: reaksi, diagram N-V-M, lendutan.', state: 'live' },
      { slug: 'equilibrium', name: 'Equilibrium', desc: 'Resultan gaya dan poligon gaya, momen, tuas, katrol Atwood dan takal.', state: 'live' },
      { slug: 'influence-line', name: 'Influence Line', desc: 'Beban berjalan, garis pengaruh balok & rangka, Müller–Breslau, truk T dan beban lajur.', state: 'live' },
      { slug: 'cable-arch', name: 'Cable & Arch', desc: 'Kabel parabola, katenari, poligon funikular; pelengkung tiga sendi dan garis tekan.', state: 'live' },
    ],
  },
  {
    id: 'material',
    name: 'Material & Elemen',
    tagline: 'Tegangan, regangan, dan kekuatan bahan',
    color: '#661465',
    rooms: [
      { slug: 'element', name: 'Element', desc: 'Tegangan-regangan 2D/3D, tegangan utama, lingkaran Mohr.', state: 'live' },
      { slug: 'tensile-test', name: 'Tensile Test', desc: 'Uji tarik baja: leleh & pita Lüders, pengerasan, necking, bongkar-muat; tujuh material; beton tekan & belah.', state: 'live' },
      { slug: 'buckling', name: 'Buckling', desc: 'Tekuk kolom Euler 4 tumpuan, mode tinggi, imperfeksi & Southwell, kurva kolom SNI 1729, elastica.', state: 'live' },
      { slug: 'section', name: 'Section', desc: 'Titik berat, momen inersia, Steiner, sumbu utama, tegangan lentur dua arah, inti, geser VQ/Ib.', state: 'live' },
    ],
  },
  {
    id: 'fluida',
    name: 'Fluida',
    tagline: 'Hidrostatika dan hidrolika',
    color: '#1f6f8b',
    rooms: [
      { slug: 'hydrostatic', name: 'Hydrostatic', desc: 'Tekanan fluida berlapis & piezometer, gaya dan pusat tekanan pada pintu air, permukaan lengkung & pintu radial.', state: 'live' },
      { slug: 'buoyancy', name: 'Buoyancy', desc: 'Archimedes, sarat, metasentrum, kurva lengan penegak GZ, loll dan terguling.', state: 'live' },
      { slug: 'pipe-flow', name: 'Pipe Flow', desc: 'Bernoulli, EGL/HGL, Darcy–Weisbach (Colebrook), kavitasi di puncak, venturimeter, pipa paralel.', state: 'live' },
      { slug: 'open-channel', name: 'Open Channel', desc: 'Manning dan kedalaman normal, energi spesifik & aliran kritis, ambang, loncatan hidrolis.', state: 'live' },
    ],
  },
  {
    id: 'tanah',
    name: 'Tanah',
    tagline: 'Geoteknik dari tegangan efektif sampai lereng',
    color: '#661414',
    rooms: [
      { slug: 'soil-stress', name: 'Soil Stress', desc: 'Tegangan efektif tanah berlapis, tekanan pori, kapiler, bulb tekanan Boussinesq (titik, lajur, persegi).', state: 'live' },
      { slug: 'mohr-coulomb', name: 'Mohr–Coulomb', desc: 'Geser langsung dan triaksial virtual, selubung keruntuhan, c dan φ, tekanan pori.', state: 'live' },
      { slug: 'consolidation', name: 'Consolidation', desc: 'Konsolidasi 1D Terzaghi, isokron tekanan pori.', state: 'live' },
      { slug: 'seepage', name: 'Seepage', desc: 'Rembesan dan flow net di bawah bendung.', state: 'live' },
      { slug: 'slope', name: 'Slope', desc: 'Lingkaran gelincir dan faktor keamanan lereng.', state: 'live' },
    ],
  },
  {
    id: 'lifting',
    name: 'Lifting',
    tagline: 'Rigging, crane, dan dinamika pengangkatan',
    color: '#8a5a14',
    rooms: [
      { slug: 'rigging', name: 'Rigging', desc: 'Sling 2–4 kaki dan spreader beam: gaya vs sudut, titik berat eksentris, sling kendur, tekan balok.', state: 'live' },
      { slug: 'crane-stability', name: 'Crane Stability', desc: 'Momen guling mobile & tower crane, kurva kapasitas–radius, reaksi outrigger dan tekanan tanah.', state: 'live' },
      { slug: 'dynamic-lifting', name: 'Dynamic Lifting', desc: 'Faktor amplifikasi dinamis saat angkat dan rem mendadak, snatch load, ayunan beban.', state: 'live' },
      { slug: 'lifted-element', name: 'Lifted Element', desc: 'Momen elemen saat diangkat, titik angkat optimum, tandem lift, upending.', state: 'live' },
    ],
  },
]

export const zones: Zone[] =
  lang === 'en'
    ? zonesId.map((z) => ({
        ...z,
        ...zoneEn[z.id],
        rooms: z.rooms.map((r) => ({ ...r, desc: roomEn[r.slug] ?? r.desc })),
      }))
    : zonesId

export const roomBySlug = (slug: string) => {
  for (const z of zones) {
    const r = z.rooms.find((x) => x.slug === slug)
    if (r) return { zone: z, room: r }
  }
  return null
}
