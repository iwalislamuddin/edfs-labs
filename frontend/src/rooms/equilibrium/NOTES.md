# Room Equilibrium (`equilibrium`, Zone Statika)

## Teknis
- `equilibrium.ts` — `resultant`/`momentAbout` (R, θ, ΣM, garis kerja `xr`, kopel), tuas (`leverMoment`, `balanceF`, `leverReaction`; searah jarum jam +), `atwood` (katrol cakram: massa ekuivalen mp/2), `takal` (F = W/(nη)). Uji `equilibrium.test.ts`.
- `model.ts` — tab Resultan Gaya / Tuas & Momen / Katrol (`?tab=&sys=atwood|takal&..`). `stage.ts` — benda + poligon gaya, tuas miring, Atwood/takal animasi (waktu `t` dari rAF di Room). `charts.ts` — ΣM(A), ΣM(tumpuan), x(t), F(n).

## Status
- Live: 3 gaya pada batang + poligon + gaya penyeimbang; tuas dengan 2 beban, berat batang, tombol F seimbang; Atwood dengan inersia katrol dan cek energi; takal dengan efisiensi.

## Lanjutan
- Gaya tak sebidang/bertitik tangkap y ≠ 0, bidang miring dan gesekan, diagram benda bebas struktur (jembatan ke Structure Model), katrol majemuk bertingkat, gaya sebar (merata) sebagai input.
