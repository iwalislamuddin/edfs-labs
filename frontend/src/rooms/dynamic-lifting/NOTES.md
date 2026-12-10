# Room Dynamic Lifting (`dynamic-lifting`, Zone Lifting)

## Teknis
- `lift.ts` — beban pada tali elastis: `simulate(rope, scn)` (Euler semi-implisit 1/5000 s; tali hanya menarik, kontak tanah untuk `angkat`) dengan skenario `angkat` (drum v, waktu percepatan ta, kendur s0), `jatuh` (jatuh bebas h), `rem` (kecepatan v, lama rem tb, arah ±1; `LEAD` = 0,4 s tunak di awal); posisi drum `drum()`. Rumus tanpa redaman: `dafLift` = 1 + v/√(g δst), `dafDrop` = 1 + √(1 + 2h/δst), `dafBrake` (pulsa perlambatan). Ayunan: `simSwing` (bandul non-linear dengan titik gantung dipercepat, `rk4Vec` dari `lab/ode.ts`, profil trapesium `pivotAcc`), `residual1`, `swingPeriod`. Satuan kN, m, s; massa = W/g. Uji `lift.test.ts` (simulasi vs rumus).
- `model.ts` — tab Angkat Mendadak / Rem Mendadak / Ayunan Beban (`?tab=angkat|rem|ayun&..`); `md` 0/1 = dari tanah / jatuh ke tali kendur, `dr` 0/1 = sedang turun / naik. `ropeOf` (k = EA/L), `scnOf`, `swingOf`.
- `stage.ts` — beban + tali dengan "pegas" (regang diperbesar: δst = 26 px) dan pengukur T/W (statis, rumus, batas izin, puncak sejauh ini); ayunan dengan kamera mengikuti troli. `dafFormula` memilih rumus per skenario. `charts.ts` — T/W(t) dan θ(t) + sudut setimbang semu.
- Room: riwayat waktu dihitung sekali per perubahan parameter (`useMemo`), lalu diputar ulang; otomatis mulai dari t = 0 saat parameter berubah. Kecepatan putar 1×/0,5×/0,2× (tali) dan 1×/2×/4× (ayunan), tidak disimpan di URL.
- Konvensi: θ + = beban di depan troli; x drum/beban + = naik.

## Status
- Live: ketiga tab, tombol tb = periode alami dan ta = periode ayunan.
- Penyederhanaan: tali tak bermassa, satu derajat kebebasan vertikal (crane/boom dianggap kaku, kelenturannya bisa diwakili lewat EA/L), redaman viskos, beban titik pada ayunan.

## Lanjutan
- Kelenturan boom/struktur crane sebagai pegas seri, angkat dari tongkang/lepas pantai (gerak dasar harmonik, pakai `lab/forced.ts`), ayunan 2 arah dan akibat slewing (gaya sentrifugal), kendali anti-ayun (input shaping dua pulsa), beban ganda (hook + sling + beban = bandul ganda).
