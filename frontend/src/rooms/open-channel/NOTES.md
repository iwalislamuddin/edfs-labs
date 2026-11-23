# Room Open Channel (`open-channel`, Zone Fluida)

## Teknis
- `chan.ts` — geometri persegi/trapesium/segitiga/lingkaran (A, P, T, momen pertama A·ȳ closed-form), `manningQ`, `normalDepth` (null bila melebihi kapasitas pipa bulat), `criticalDepth`, `froude`, `specificEnergy`, `depthAtEnergy` (cabang sub/super), `momentum`, `conjugate`, `hydraulicJump` (ΔE, Lj ≈ 6·y₂), `belanger`, `criticalSlope`, `overBump` (ambang + pencekikan). Uji `chan.test.ts`.
- `model.ts` — tiga setup (Aliran Seragam, Energi Spesifik, Loncatan Hidrolis); kemiringan S₀ dalam ‰; query URL.
- `stage.ts` — penampang + profil memanjang; ambang dengan EGL dan yc (titik hulu bisa diseret = y₁); loncatan dengan status tersapu/di kaki/tenggelam menurut tailwater (tarik yt). `charts.ts`: Q–y, E–y, M–y.
- Kolom kedua tabel: rumus tertutup persegi (yc, Emin, Bélanger, ΔE).

## Status
- Live: Manning, yn/yc/Fr, kemiringan landai-curam; energi spesifik, kedalaman alternatif, ambang dan tercekik; loncatan semua bentuk lewat momentum, klasifikasi Fr₁.

## Lanjutan
- Profil muka air tak seragam (GVF: M1/M2/S1/S2, standard step), bendung/pelimpah, penampang majemuk, gelombang.
