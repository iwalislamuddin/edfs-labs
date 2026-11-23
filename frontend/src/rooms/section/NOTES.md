# Room Section (`section`)

## Teknis
- `section.ts` — penampang dari bagian persegi/lingkaran (lubang = tanda −1, bagian positif tidak tumpang tindih): A, titik berat, Ix/Iy/Ixy (Steiner), sumbu utama, `rotated()` Iu/Iv/Iuv, `gridScan` (pembanding kertas milimeter), `above()` luas & momen pertama di atas garis (eksak, termasuk segmen lingkaran), `plastic()` Zx/Zy, `tauAt`/`shearProfile` τ = V(Iy·Qx − Ixy·Qy)/((IxIy − Ixy²)b), `stressPlane` σ = N/A + a·x + b·y (lentur dua arah tak simetris; Mx + menekan atas, My + menekan kanan), `hull` + `kern` (inti). Uji `section.test.ts`.
- `model.ts` — 8 bentuk (persegi, kotak, WF, T, kanal, siku, Z, pipa), beban bawaan diskalakan ke penampang (`loadScale`). Dipakai ulang Room Buckling (`column()`).
- `stage.ts` — tab Properti (sumbu u diputar, sumbu utama, elips inersia, GN plastis) / Tegangan Normal (gradien σ, garis netral, inti, titik tangkap N bisa digeser) / Tegangan Geser (potongan digeser, luas Q diarsir, diagram τ(y)).
- `charts.ts` — I(θ), σ tegak lurus garis netral, b/Q/τ terhadap y.

## Status
- Live (Properti / Tegangan Normal / Tegangan Geser): tabel Steiner, rumus vs grid, Iu(θ), Z & faktor bentuk, inti penampang, keseimbangan ∫σ dA, τ di loncatan sayap–badan.

## Lanjutan
- Penampang bebas (tambah/geser persegi), pusat geser & aliran geser di sayap tipis, torsi, penampang beton bertulang (retak/transformasi), penampang komposit.
