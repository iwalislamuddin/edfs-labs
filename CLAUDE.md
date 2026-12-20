# EDFS Labs — panduan untuk Claude

Laboratorium virtual 2D simulasi fisika–matematika teknik sipil (keluarga Edifisia, rencana `labs.edifisia.com`).
Repo: https://github.com/iwalislamuddin/edfs-labs (branch `main`). Konsep & roadmap: `docs/KONSEP.md` — **baca hanya bagian yang relevan** (Zone/fase terkait), jangan seluruh file.

## Konvensi
- Kode, komentar, dan pesan commit dalam **Bahasa Indonesia**. UI dwibahasa ID/EN: semua teks tampil lewat `t('Indonesia', 'English')` dari `frontend/src/i18n.ts` (pilihan di localStorage, sakelar ID/EN di pojok kanan bawah, ganti bahasa = muat ulang). Teks Lobby/katalog EN: `catalog.en.ts`. Room baru wajib dwibahasa; jangan memakai nama variabel `t` lokal (bentrok dengan impor).
- Istilah: **Zone** (bidang ilmu) → **Room** (satu simulator). Daftar Zone/Room: `frontend/src/catalog.ts`.
- Hanya 2D (Canvas 2D), tanpa backend dulu. Parameter eksperimen di URL hash (`#/<room>?m=..&k=..`) agar bisa dibagikan.
- Token warna selaras `edifisia-platform` (`frontend/src/styles.css`, `frontend/src/lab/theme.ts`).
- Repo saudara (rujukan pola, di luar folder ini): edfs-matrix, edfs-base, edifisia-platform.

## Cara kerja (hemat konteks)
- Jangan tampilkan catatan kerja / dump file di layar; simpan ke file sementara bila perlu. Di akhir cukup ringkasan singkat.
- Bekerja di satu Room → baca `frontend/src/rooms/<slug>/NOTES.md` Room itu saja, bukan Room lain.
- Room baru → jadikan Room yang sudah ada sebagai pilot (pola file, uji, query URL).
- Subagent hanya untuk pekerjaan yang benar-benar independen (mis. dua Room berbeda); tiap subagent cukup baca CLAUDE.md + NOTES.md Room pilot.
- Jalankan uji yang relevan saja (`npm --prefix frontend test -- <path>`), bukan seluruh suite, kecuali sebelum commit besar.

## Menjalankan
```bash
npm --prefix frontend install
npm --prefix frontend run dev     # http://localhost:5180 (pindah ke 5181 kalau port terpakai)
npm --prefix frontend test        # vitest: uji fisika
npm --prefix frontend run build   # tsc --noEmit + vite build
```
Windows PowerShell: `npm` butuh `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` (sudah diatur). Preview Claude: konfigurasi `labs` di `.claude/launch.json`.

## Struktur `frontend/src`
- `App.tsx` (`ROOMS`, lazy-load), `catalog.ts` (Zone/Room, flag `live`), `main.tsx`, `styles.css`.
- `ui/` — `Lobby.tsx`, `controls.tsx` (Slider, Segmented, Check).
- `rooms/<slug>/` — satu folder per Room, berisi `NOTES.md` (detail teknis, konvensi, status, lanjutan).
- `lab/` — inti yang dipakai ulang. **Pakai ulang sebelum menulis baru:**

| Modul | Isi | Dipakai |
|---|---|---|
| `sdof.ts` | SDOF `M q̈ + C q̇ + K q = F`, RK4 (h = 1/2000 s), `modal()`, `energy()` | Spring |
| `ode.ts` | integrator vektor umum `rk4Vec` | Pendulum, Dynamic Lifting |
| `forced.ts` | integrator SDOF gaya harmonik | Resonance, Shear Building |
| `mdof.ts` | bangunan geser: `stiffness`, `jacobiEigen`, `modes()` (Γ, massa efektif), `pushShape`, `classicalDamping`, `steadyRel`, `stepModal`/`steadyModal`/`measureRoof` (uji `mdof.test.ts`) | Shear Building, Buckling (`jacobiEigen`) |
| `frame2d.ts` | solver statik 2D kekakuan langsung: `analyze()` portal EA+EI & rangka EA, beban merata/terpusat/simpul, tumpuan jepit/sendi/rol, deteksi labil, stasiun N/V/M + lendutan, `sampleAt()`. Konvensi: N tarik +, M sagging + digambar di sisi serat tertarik | Structure, Influence Line, Cable & Arch, Lifted Element |
| `ground.ts` | gempa SINTETIS per seed (Kanai–Tajimi × selubung + high-pass, pulsa dekat sesar, sinus), Nigam–Jennings (`njCoef`, `sdofResponse`), `spectrum()` Sd/PSv/PSa, `sniSa()` SNI 1726, `groundMotion()` (uji `ground.test.ts`) | Earthquake |
| `hysteresis.ts` | histeresis elastis/bilinear/Takeda/pinching (`hystMove`), `steadyLoop` ξeq, SDOF inelastis + neraca energi (`inelStep`, `energyParts`) (uji `hysteresis.test.ts`) | Hysteresis |
| `chart.ts` | grafik garis umum `chart()`, `fmt` | Buckling, Tensile Test, Hysteresis |
| `plot.ts` | grafik simpangan–waktu + envelope, puncak, braket T; opsi `extra`, `mainLabel`, `hlines` | Spring, Pendulum, Resonance |
| `draw.ts` | pegas, dashpot, arsir, panah, dimensi | umum |
| `theme.ts` | token warna | umum |

Di luar `lab/`: `auth.ts` (SSO Edifisia: `@supabase/ssr` dimuat malas, cookie `.edifisia.com`, `useAccount()` → tier guest/free/premium dari `platform.premium_status()`, `loginUrl()` ke edifisia.com/masuk?next=…, `signOut()`; UI di `ui/AccountChip.tsx`; env `VITE_SUPABASE_*` di `frontend/.env.production` (prod) & `.env.development` (staging) — hanya publishable key); `analytics.ts` (GA4 `G-0PKEJMNY18`, properti sama dengan homepage; hanya build produksi; page_view manual per Room tanpa query); `i18n.ts` (`t`, `lang`, `setLang`) dipakai semua Room; `fmt()` di `chart.ts` memakai koma (ID) / titik (EN).

## Daftar Room (status lengkap di `NOTES.md` masing-masing)
| Slug | Room | Tab / setup |
|---|---|---|
| `spring` | Spring | 4 setup (tarik/tekan/horizontal/rotasi) |
| `pendulum` | Pendulum | Sederhana / Ganda / Fisik |
| `structure` | Structure Model | 6 setup |
| `element` | Element | Tegangan & Mohr / Regangan & Poisson / Tiga Dimensi |
| `resonance` | Resonance | Gaya Harmonik / Eksitasi Dasar |
| `shear-building` | Shear Building | Getaran Bebas / Gerak Tanah Harmonik |
| `earthquake` | Earthquake | Spektrum Respons / Isolasi Dasar |
| `machine` | Machine Foundation | Mesin Rotasi / Torak × blok tanah / meja |
| `sloshing` | Sloshing | Tangki Digetarkan / Tangki saat Gempa / Kolam di Atap Gedung |
| `hysteresis` | Hysteresis | Uji Siklik / Redaman Ekivalen / Saat Gempa |
| `section` | Section | Properti / Tegangan Normal / Tegangan Geser |
| `buckling` | Buckling | Euler / Imperfeksi / Kurva Kolom / Elastica |
| `tensile-test` | Tensile Test | Uji Tarik / Bongkar-Muat / Bandingkan / Beton |
| `influence-line` | Influence Line | Balok Sederhana / Balok Menerus / Rangka Batang |
| `hydrostatic` | Hydrostatic (Fluida) | Tekanan / Pintu Bidang / Permukaan Lengkung |
| `buoyancy` | Buoyancy (Fluida) | Archimedes / Stabilitas |
| `pipe-flow` | Pipe Flow (Fluida) | Reservoir–Pipa / Venturimeter / Pipa Paralel |
| `open-channel` | Open Channel (Fluida) | Aliran Seragam / Energi Spesifik / Loncatan Hidrolis |
| `mohr-coulomb` | Mohr–Coulomb (Tanah) | Geser Langsung / Triaksial |
| `cable-arch` | Cable & Arch (Struktur) | Kabel / Pelengkung Tiga Sendi |
| `soil-stress` | Soil Stress (Tanah) | Tegangan Efektif / Boussinesq |
| `consolidation` | Consolidation (Tanah) | Isokron / Penurunan–Waktu / e–log σ′ |
| `seepage` | Seepage (Tanah) | Jaring Aliran / Gaya Angkat & Piping |
| `slope` | Slope (Tanah) | Lingkaran & Irisan / Lingkaran Kritis / Sensitivitas |
| `equilibrium` | Equilibrium (Statika) | Resultan Gaya / Tuas & Momen / Katrol |
| `rigging` | Rigging (Lifting) | Sling 2 Kaki / Sling 3–4 Kaki / Spreader Beam |
| `crane-stability` | Crane Stability (Lifting) | Mobile Crane / Tower Crane / Tekanan Outrigger |
| `dynamic-lifting` | Dynamic Lifting (Lifting) | Angkat Mendadak / Rem Mendadak / Ayunan Beban |
| `lifted-element` | Lifted Element (Lifting) | Titik Angkat / Tandem Lift / Upending |

## Menambah Room baru
1. Buat `rooms/<slug>/` (model + stage + komponen Room dengan props `{query, onQuery}`) mengikuti Room pilot.
2. Daftarkan di `App.tsx` (`ROOMS`) dan set `live: true` di `catalog.ts`.
3. Tambah uji fisika di `lab/` atau folder Room bila ada rumus baru.
4. Buat `rooms/<slug>/NOTES.md` (format sama dengan Room lain) dan tambah satu baris di tabel **Daftar Room** di atas. Modul baru di `lab/` → tambah satu baris di tabel `lab/`.

## Pekerjaan UI / non-teknis
- Lobby & navigasi: `ui/Lobby.tsx`, `App.tsx`, `catalog.ts`. Kontrol: `ui/controls.tsx`. Gaya: `styles.css` + `lab/theme.ts`.
- Tidak perlu membaca kode fisika Room untuk pekerjaan UI kecuali menyentuh panel kontrol Room itu.

## Akses pengguna (keputusan final 2026-12-10)
- **Labs terbuka untuk siapa saja tanpa login** — semua Room, semua setup. Tidak ada gating Guest
  (keputusan lama "2 Room per Zone untuk Guest" dibatalkan; flag `guest` sudah dihapus dari `catalog.ts`).
- Login (SSO) opsional: hanya untuk fitur akun nanti (simpan eksperimen, Worksheet/Premium).

## Terbuka (lintas Room)
- **Live** di https://labs.edifisia.com (Cloudflare Workers static assets, sejak 2026-12-10, GA4 aktif). Deploy manual: `npx -y wrangler@4 deploy` dari root setelah build — langkah & rollback di `docs/DEPLOY.md`.
- SSO Supabase terpasang (indikator akun + Masuk/Keluar, opsional). `useAccount().tier` untuk fitur Premium nanti — **bukan** untuk mengunci Room.
- Semua Zone di katalog sudah live (Zone Lifting: `rigging`, `crane-stability`, `dynamic-lifting`, `lifted-element`). Belum: Worksheet/Premium (KONSEP.md, Fase 1–3), deploy otomatis dari GitHub (opsional).
- **Repo GitHub berstatus Publik (keputusan final)**; lisensi tetap proprietary/UNLICENSED (kode terlihat, bukan open source). Jangan commit rahasia/kunci/data pribadi.
