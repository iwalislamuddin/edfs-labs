# Room Rigging (`rigging`, Zone Lifting)

## Teknis
- `rigging.ts` — `bridle` (sling 2 kaki: hook di atas titik berat → kemiringan β, T1/T2, sudut θ dari vertikal, gaya tekan H; state `geom`/`kendur`), `levelL2` (L2 agar beban datar), `solveLegs` (n sling elastis bertemu di hook: `T = k(d·q + Δ)`, k = EA/L, solusi 3×3 + iterasi sling kendur), `spreader` (V1/V2 hukum tuas, hook di atas titik berat gabungan, C = komponen horizontal sling atas), `euler`. Satuan kN, m, °. Uji `rigging.test.ts`.
- `model.ts` — tab Sling 2 Kaki / Sling 3–4 Kaki / Spreader Beam (`?tab=dua|banyak|spreader&..`), jembatan `bridleOf`/`legsOf`/`spreaderOf`, `legPoints` (4 sudut persegi atau 3 titik). `stage.ts` — beban miring mengayun teredam menuju β (state `swing` di Room), tampak miring + tampak atas untuk banyak kaki, balok spreader berwarna menurut Pcr/C. `charts.ts` — T/W vs α, T tiap sling vs Δ1, C & T vs tinggi hook.
- Konvensi: α = sudut sling dari horizontal (yang ditampilkan), θ = dari vertikal (di fisika). β + = sisi kanan turun. Δ + = sling lebih pendek. Sling merah bila T > WLL.
- Sling banyak kaki menganggap panjang sling sudah disetel sehingga beban datar dan hook di atas titik berat (tanpa kemiringan 3D).

## Status
- Live: sling 2 kaki dengan titik berat eksentris dan tombol Datarkan beban; 3–4 kaki dengan selisih panjang sling 1 dan sling kendur; spreader beam dengan berat balok dan cek tekuk Euler.

## Lanjutan
- Kemiringan 3D sling banyak kaki dengan panjang tetap, titik berat di atas titik angkat (stabilitas guling beban), sling keranjang/jerat (basket/choker) dan faktor reduksinya, lifting beam (lentur) vs spreader (tekan), shackle/lug.
