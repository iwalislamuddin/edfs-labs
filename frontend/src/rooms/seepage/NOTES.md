# Room Seepage (`seepage`, Zone Tanah)

## Teknis
- `seep.ts` — rembesan di bawah bendung: Laplace beda hingga volume-hingga (sel persegi 0,5 m, SOR ω = 1,92), tanah homogen isotropik, dasar kedap, turap hulu/hilir sebagai muka sel tertutup. `solve()` → tinggi energi sel `h`, tinggi di titik sudut `hn`, fungsi aliran `psi` (dinormalkan terhadap q, sehingga garis aliran = ψ = k/Nf), `q` (untuk k = 1). `upliftProfile/upliftForce`, `exitGradient` (rata-rata 1 m di hilir tumit; indikatif karena singularitas), `critGradient`, `laneLength`, `contour` (marching squares). Uji `seep.test.ts` (kontinuitas, batas h, turap menurunkan q, Lane).
- `model.ts` — tab, rentang, query (`?tab=&Hu=&Hd=&b=&su=&sd=&T=&k=&e=&nf=`); Gs = 2,65 tetap. `stage.ts` — penampang + jaring/kontur, diagram gaya angkat; grafik sweep (faktor bentuk vs su dan T, FS piping vs sd). Sweep dihitung dengan `useDeferredValue` agar slider tetap ringan.

## Status
- Live: Jaring Aliran / Gaya Angkat & Piping.

## Lanjutan
- Anisotropi kx/kz, tanah berlapis (k beda), filter terbalik, bendung tanah (garis freatik), pompa sumur/dewatering, kontrol tinggi muka air bebas (flow net tanggul).
