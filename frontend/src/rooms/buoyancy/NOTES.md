# Room Buoyancy (`buoyancy`, Zone Fluida)

## Teknis
- `buoy.ts` — fisika penampang 2D per m panjang: poligon CCW per bentuk (persegi/berongga, lingkaran, V, trapesium, katamaran), `sectionAt` rumus tertutup (A, KB, w, I), `draftFor`; teori `stabilityTheory` (BM = I/V, GM), `gzWallSided`, `wallSidedLimit`; terukur `pressureLoad` (Σ p·n·ds eksak per pias), `heelState` (muka air dicari sampai luas terendam = W/ρg, GZ = momen thd G ÷ Fb), `gzCurve` φ = −180…180°, `stableRoots`, `vanishing`. Uji `buoy.test.ts`.
- `model.ts` — `archModel`/`stabModel`, beban samping (G gabungan bergeser), query URL.
- `stage.ts` — bak Archimedes (benda ditarik naik-turun) + penampang miring (drag memutar thd G); `charts.ts` Fb(d) dan GZ(φ).
- Dinamika angguk/guling di rAF; sudut loll dan terguling muncul dari kurva GZ.

## Status
- Live (Archimedes / Stabilitas): sarat, Fb vs W, ketinggian muncul, beban maks. sebelum tenggelam, kotak berongga; B/M/G, GM, kurva GZ(φ) teori vs integral tekanan, uji miring dengan beban samping, loll/terguling.

## Lanjutan
- Lambung berisi air (free surface), stabilitas dinamis (luas kurva GZ), kriteria IMO.
