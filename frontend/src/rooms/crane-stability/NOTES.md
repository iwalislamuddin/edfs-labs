# Room Crane Stability (`crane-stability`, Zone Lifting)

## Teknis
- `crane.ts` — `mobile` (bagian berbobot `parts`: crane, kontra-berat, boom, beban di ujung boom; momen penahan Ms / guling Mo terhadap outrigger depan, beban guling `Wtip`, izin `RATED` = 85%, reaksi Rf/Rr, kemiringan tanah lewat lengan `x cosθ + z sinθ`; state `ok|over|tip|back`), `tower` (N, M di dasar fondasi, e = M/N, FS guling, tekanan tanah trapesium/segitiga, state `ok|angkat|guling`), `towerAllow` (beban izin untuk batas e = c·B), `balanceCw`, `outriggers` (distribusi bidang 4 titik; bila satu negatif → 3 titik dengan statika; state `ok|angkat|guling`). Geometri tetap di `GEO` dan `TW`. Satuan kN, m, °. Uji `crane.test.ts`.
- `model.ts` — tab Mobile Crane / Tower Crane / Tekanan Outrigger (`?tab=mobile|tower|outrigger&..`). Parameter crane (W, L, φ, Wc, Wcw, sx) dipakai bersama tab Mobile dan Outrigger; tab Outrigger selalu tanah datar (`mobileFlat`). Parameter tower berawalan `t`.
- `stage.ts` — tampak samping mobile crane (tanah miring, animasi guling `tau` terhadap outrigger depan/belakang), tower crane + diagram tekanan tanah, tampak atas outrigger dengan boom berputar ψ. `charts.ts` — kapasitas vs radius, beban izin vs radius troli, R tiap outrigger vs ψ.
- Konvensi: x + = arah boom/jib; M + = ke arah beban; angin + = ke arah jib; ψ 0° = boom ke depan (+x), 90° = +y; sudut outrigger 1..4 = (+x,+y), (+x,−y), (−x,−y), (−x,+y).

## Status
- Live: ketiga tab, animasi guling, tombol kontra-berat seimbang.
- Penyederhanaan: hanya batas guling (tanpa batas kekuatan boom); seluruh berat crane ikut berputar dengan superstruktur di tab Outrigger; fondasi tower gravitasi persegi tanpa angkur/tiang; angin sebagai satu gaya resultan.

## Lanjutan
- Crawler crane (tekanan track trapesium), batas struktural boom di kurva kapasitas, beban angin pada beban dan boom, outrigger tidak penuh (setengah keluar), pelat outrigger di dekat galian/lereng (jembatan ke Room Slope), tower crane dengan fondasi tiang.
