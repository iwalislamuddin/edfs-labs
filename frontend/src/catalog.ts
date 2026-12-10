// Katalog Zone & Room — sumber Lobby. Room 'live' punya modul di src/rooms/<slug>/.
// Teks Inggris: catalog.en.ts (dipasang di bawah bila bahasa aktif EN).
import { lang } from './i18n'
import { roomEn, zoneEn } from './catalog.en'

export interface Room {
  slug: string
  name: string
  desc: string
  state: 'live' | 'soon'
  /** Terbuka untuk Guest (tanpa login). Free & Premium: semua Room. */
  guest?: boolean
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
      { slug: 'spring', name: 'Spring', desc: 'Pegas tarik, tekan, horizontal, rotasi. Hukum Hooke, periode, amplitudo, redaman.', state: 'live', guest: true },
      { slug: 'pendulum', name: 'Pendulum', desc: 'Bandul sederhana, sudut besar vs kecil, bandul ganda (chaos), bandul fisik.', state: 'live' },
      { slug: 'resonance', name: 'Resonance', desc: 'Gaya harmonik dan eksitasi dasar: transien, resonansi, Rd, fase, transmisibilitas.', state: 'live', guest: true },
      { slug: 'shear-building', name: 'Shear Building', desc: 'Portal geser 2–5 lantai: mode getar, massa efektif, lantai lunak, resonansi gerak tanah.', state: 'live' },
      { slug: 'earthquake', name: 'Earthquake', desc: 'Gempa sintetis, spektrum respons titik demi titik vs SNI 1726, isolasi dasar.', state: 'live' },
      { slug: 'machine', name: 'Machine Foundation', desc: 'Mesin rotasi & torak di atas blok tanah atau meja beton: start/stop melewati resonansi.', state: 'live' },
    ],
  },
  {
    id: 'struktur',
    name: 'Statika & Struktur',
    tagline: 'Gaya, keseimbangan, dan perilaku struktur 2D',
    color: '#0f5257',
    rooms: [
      { slug: 'structure', name: 'Structure Model', desc: 'Balok, portal, gable, truss: reaksi, diagram N-V-M, lendutan.', state: 'live', guest: true },
      { slug: 'equilibrium', name: 'Equilibrium', desc: 'Resultan gaya dan poligon gaya, momen, tuas, katrol Atwood dan takal.', state: 'live', guest: true },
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
      { slug: 'element', name: 'Element', desc: 'Tegangan-regangan 2D/3D, tegangan utama, lingkaran Mohr.', state: 'live', guest: true },
      { slug: 'tensile-test', name: 'Tensile Test', desc: 'Uji tarik baja: leleh & pita Lüders, pengerasan, necking, bongkar-muat; tujuh material; beton tekan & belah.', state: 'live' },
      { slug: 'buckling', name: 'Buckling', desc: 'Tekuk kolom Euler 4 tumpuan, mode tinggi, imperfeksi & Southwell, kurva kolom SNI 1729, elastica.', state: 'live' },
      { slug: 'section', name: 'Section', desc: 'Titik berat, momen inersia, Steiner, sumbu utama, tegangan lentur dua arah, inti, geser VQ/Ib.', state: 'live', guest: true },
    ],
  },
  {
    id: 'fluida',
    name: 'Fluida',
    tagline: 'Hidrostatika dan hidrolika',
    color: '#1f6f8b',
    rooms: [
      { slug: 'hydrostatic', name: 'Hydrostatic', desc: 'Tekanan fluida berlapis & piezometer, gaya dan pusat tekanan pada pintu air, permukaan lengkung & pintu radial.', state: 'live', guest: true },
      { slug: 'buoyancy', name: 'Buoyancy', desc: 'Archimedes, sarat, metasentrum, kurva lengan penegak GZ, loll dan terguling.', state: 'live' },
      { slug: 'pipe-flow', name: 'Pipe Flow', desc: 'Bernoulli, EGL/HGL, Darcy–Weisbach (Colebrook), kavitasi di puncak, venturimeter, pipa paralel.', state: 'live', guest: true },
      { slug: 'open-channel', name: 'Open Channel', desc: 'Manning dan kedalaman normal, energi spesifik & aliran kritis, ambang, loncatan hidrolis.', state: 'live' },
    ],
  },
  {
    id: 'tanah',
    name: 'Tanah',
    tagline: 'Geoteknik dari tegangan efektif sampai lereng',
    color: '#661414',
    rooms: [
      { slug: 'soil-stress', name: 'Soil Stress', desc: 'Tegangan efektif tanah berlapis, tekanan pori, kapiler, bulb tekanan Boussinesq (titik, lajur, persegi).', state: 'live', guest: true },
      { slug: 'mohr-coulomb', name: 'Mohr–Coulomb', desc: 'Geser langsung dan triaksial virtual, selubung keruntuhan, c dan φ, tekanan pori.', state: 'live', guest: true },
      { slug: 'consolidation', name: 'Consolidation', desc: 'Konsolidasi 1D Terzaghi, isokron tekanan pori.', state: 'live' },
      { slug: 'seepage', name: 'Seepage', desc: 'Rembesan dan flow net di bawah bendung.', state: 'live' },
      { slug: 'slope', name: 'Slope', desc: 'Lingkaran gelincir dan faktor keamanan lereng.', state: 'live' },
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
