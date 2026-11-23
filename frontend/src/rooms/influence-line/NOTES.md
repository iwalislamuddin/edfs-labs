# Room Influence Line (`influence-line`)

## Teknis
- `model.ts` — balok sederhana + kantilever c1/c2, menerus 2–3 bentang, rangka Pratt/Howe/Warren dipinjam dari `build('truss')` Room Structure; lantai di batang bawah dengan gelagar memanjang → beban dibagi ke simpul panel; `matrixEffect()` = analisis langsung `frame2d` untuk sekumpulan beban; truk T 50/225/225 kN jarak 5 m + g; query `r` = respons R0..R3/V/M/N, `veh`, `dir`.
- `theory.ts` (terpisah dari solver) — statika (V(xs) = Σ gaya kiri, beban tepat di potongan dihitung di kiri), tiga momen (`supportMoments`, Thomas) → reaksi, potongan Ritter otomatis `findRitter` (sisi kiri = simpul bawah x ≤ xb + atas x ≤ xt, atau semua simpul kecuali satu = keseimbangan simpul; ΣFy bila batang lain horizontal, selain itu ΣM terhadap O), `ilCurve`/`ilStats` (luas ±), `truckExtremes` (gandar di titik patah + sapuan, dua arah).
- Uji `influence.test.ts` (semua batang rangka teori = matriks, Müller–Breslau via Maxwell, superposisi truk).
- `stage.ts` — struktur + beban (atas) dan garis pengaruh sejajar (bawah), titik terukur per Lt/60, Müller–Breslau.

## Status
- Live (Balok Sederhana / Balok Menerus / Rangka Batang): beban satuan berjalan (otomatis/geser), GP teori vs titik terukur, Müller–Breslau, potongan Ritter + titik O digambar, truk T (posisi kritis, grafik efek vs X), beban lajur q·A + p·η (pola BTR+BGT).

## Lanjutan
- Balok Gerber (sendi dalam), lantai di batang atas, GP lendutan, selubung momen akibat truk, kereta beban/BM, rangka tepi tak sejajar (Parker/K).
