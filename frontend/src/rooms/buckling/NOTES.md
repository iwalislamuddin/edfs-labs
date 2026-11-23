# Room Buckling (`buckling`)

## Teknis
- `buckling.ts` — Euler analitis 4 tumpuan (akar βL karakteristik, mode 1–3, bentuk mode + titik belok); elemen hingga balok-kolom (K + kekakuan geometrik G, eigen via Cholesky + `jacobiEigen`); kolom tak sempurna (lengkung awal e0 = bentuk mode 1, eksentrisitas e sebagai momen ujung di ujung bebas berputar; M = −EI·w''); δ = e0·α/(1−α) + e(sec(kLe/2) − 1); `southwell`, `firstYield`, `sniFcr` (SNI 1729 E3), `perry`; elastica (integral eliptik K/E + RK4 θ'' = −λ² sin θ; hanya tumpuan seperempat-gelombang: sendi, jepit–bebas, jepit). Uji `buckling.test.ts`.
- `model.ts` memakai ulang penampang Room Section (`column()`: I/r/c/S terhadap sumbu x, y, atau sumbu utama terlemah).
- Grafik: `lab/chart.ts`.

## Status
- Live (Euler / Imperfeksi / Kurva Kolom / Elastica): Pcr teori vs eigen matriks, panjang efektif & bayangan cermin jepit–bebas, uji tekan otomatis sampai leleh pertama + plot Southwell, Perry–Robertson, SNI 1729 E3 (K teori/rekomendasi), elastica pasca-tekuk.

## Lanjutan
- Pengaku lateral di tengah (mode 2 dipaksa), tekuk inelastis numerik (tegangan sisa), tekuk torsi/lentur-torsi (siku, kanal), tekuk lokal pelat (Q), portal bergoyang (alinyemen G), beam-column (interaksi H1).
