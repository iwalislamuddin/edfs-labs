# Room Soil Stress (`soil-stress`, Zone Tanah)

## Teknis
- `stress.ts` — profil 3 lapis (`sigmaV`, `poreU`, `sigmaEff`; muka air `zw`, kapiler `hc` dengan u negatif, beban merata `q`), Boussinesq: `sigPoint`, `sigStrip`, `cornerI`/`sigRect` (superposisi sudut Fadum), `sigApprox` (2:1), `planeForce` (uji kesetimbangan), `isoSegments` (marching squares isobar). Uji `stress.test.ts` (hitungan tangan, Fadum m=n=1 → 0,1752, lajur↔persegi L besar, ∑gaya = beban).
- `model.ts` — tab, 3 profil bawaan, rentang, query (`?tab=&soil=&ld=&h1=..`). `stage.ts` — kolom tanah + diagram σv/u/σ′ berbagi sumbu z; peta warna + isobar bulb. `charts.ts` — σ′(zw) dan Δσz sumbu / lateral vs 2:1.

## Status
- Live: Tegangan Efektif (3 profil, muka air, kapiler, q, kedalaman uji) / Boussinesq (titik, lajur, persegi; penampang melalui sumbu).

## Lanjutan
- Tekanan pori berlebih/konsolidasi (jembatan ke Room Consolidation), lapisan lebih dari 3, rembesan naik (gradien kritis/quick sand), Boussinesq di bawah sudut/titik sembarang, Westergaard, tegangan di bawah pondasi lingkaran.
