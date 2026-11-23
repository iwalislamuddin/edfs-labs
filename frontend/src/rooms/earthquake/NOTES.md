# Room Earthquake (`earthquake`)

## Teknis
- Inti `lab/ground.ts`: rekaman SINTETIS deterministik per seed (Kanai–Tajimi × selubung + high-pass, pulsa dekat sesar, sinus), integrasi eksak Nigam–Jennings (`njCoef`, `sdofResponse`), `spectrum()` Sd/PSv/PSa, `sniSa()` spektrum desain SNI 1726, `groundMotion()` (v, d dengan koreksi garis dasar untuk gambar). Uji `ground.test.ts`.
- Tab Spektrum Respons (titik hijau dicatat saat rekaman selesai, geser grafik spektrum untuk T) dan Isolasi Dasar (`isolation.ts` 2DOF, uji `isolation.test.ts`).
- `charts.ts` — riwayat waktu penuh bertumpuk + spektrum. Parameter apa pun yang mengubah eksperimen memulai ulang t = 0.

## Status
- Live: gempa sintetis (bukan rekaman nyata), spektrum titik demi titik vs SNI 1726, isolasi dasar.

## Lanjutan
- Impor rekaman nyata (CSV/AT2), spektrum MDOF (gabung Shear Building, SRSS/CQC), TMD, histeretik/daktilitas.
