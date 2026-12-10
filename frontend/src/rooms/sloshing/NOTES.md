# Room Sloshing (`sloshing`)

## Teknis
- `physics.ts` — teori gelombang linear tangki persegi 2D (L searah getaran, kedalaman h, per meter lebar). Mode ganjil n = 1, 3, 5: `ωn² = (nπg/L)·tanh(nπh/L)`; tiap mode = SDOF `ün + 2ζωn u̇n + ωn² un = −ag`, permukaan `η = Σ βn cos(kn ξ)` dengan `βn = −αn un`, `αn = 4 tanh(kn h)/(nπ)`. Model mekanis ekuivalen (Graham–Rodriguez/Housner): `mn/mw = 8 tanh(nπh/L)·L/(n³π³h)`, tinggi `hn = h − tanh(kn h/2)/kn` (tanpa tekanan dasar), m0 dan h0 dari sisa deret (60 suku). Tekanan hidrodinamik dinding: `pressureShapes()` + `wallPressure()` (impulsif `ρ·ag·L·I(z)` + konvektif `−ρ Σ (4L/n²π²)·Cn(z)·sn`), gaya `waterForce()`; uji memeriksa F = −2∫p dz. `wallRatio()` = respons frekuensi η₀/ug₀, `tuneL()`, dan TLD 2DOF (`tld`, `tldAcc`, `tldSteady` fasor). Uji: `physics.test.ts`.
- `model.ts` — tiga setup (`meja`, `gempa`, `atap`), parameter & rentang **per setup** (`RANGES[setup]`, `KEYS[setup]`), query URL hanya memuat kunci setup aktif (+ `kind` untuk gempa). `niceGain()` memilih pembesaran gambar.
- `stage.ts` — `drawTank` (meja getar / tanah, inset model mekanis m₀–m₁, penanda melimpah) dan `drawRoof` (gedung + kolam, bayangan air beku).
- `ShakeTab.tsx` — 3 mode diintegrasikan dengan `lab/forced.ts`; grafik waktu (`lab/plot.ts`) dan respons frekuensi (`lab/chart.ts`, geser untuk set f).
- `QuakeTab.tsx` — rekaman `lab/ground.ts` (`synth` 20 s + ekor getaran bebas), respons per mode dengan `sdofResponse`, seluruh riwayat dihitung sekali (`solve`) lalu diputar ulang. Gaya konvektif memakai percepatan semu `mn ωn² un`.
- `RoofTab.tsx` — gedung SDOF (ωs, ζs didefinisikan dengan air beku = massa total) + mode sloshing pertama, `lab/ode.ts`; pembanding air beku disimulasikan paralel.

## Status
- Live: tiga tab, ID/EN. Model linear (amplitudo kecil); peringatan saat η₀/h > 0,3 dan saat η melewati freeboard — air yang tumpah tidak dikeluarkan.

## Lanjutan
- Tangki silinder (λ₁ = 1,841, API 650 / ACI 350.3), tangki menara air (dua massa di atas kekakuan menara).
- Tuned Mass Damper sebagai Room terpisah; TLCD (kolom cair U).
- Spektrum desain SNI untuk Sa konvektif (TL), massa dinding/atap tangki, tekanan dasar (IBP), sloshing nonlinear/air dangkal (bore).
