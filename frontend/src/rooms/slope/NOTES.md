# Room Slope (`slope`, Zone Tanah)

## Teknis
- `slope.ts` — stabilitas lereng lingkaran gelincir: geometri (kaki di (0,0), lereng naik ke kanan, puncak mendatar), `intersections` (titik potong busur–permukaan), `analyze()` metode irisan vertikal (40 irisan; Fellenius dan Bishop sederhana iteratif; ru, kh pseudo-statik), `search()` grid pusat lingkaran (Df tetap). Uji `slope.test.ts` (monotonik terhadap c, φ, ru, kh; φ = 0 → Fellenius = Bishop = ΣcL/ΣW sinα; FS min ≤ lingkaran sembarang).
- `model.ts` — tab, rentang, query (`?tab=&H=&beta=&c=&phi=&gam=&ru=&kh=&xc=&yc=&Df=`). `stage.ts` — lereng + irisan + busur, peta panas FS, grafik gaya per irisan, sweep xc / ru / kh.

## Status
- Live: Lingkaran & Irisan / Lingkaran Kritis / Sensitivitas.

## Lanjutan
- Tanah berlapis & muka air freatik (tekanan pori dari jaring aliran Room Seepage), beban permukaan, retak tarik, Janbu/Spencer/Morgenstern–Price, bidang gelincir tak-lingkaran, pencarian dengan Df variabel, Taylor chart.
