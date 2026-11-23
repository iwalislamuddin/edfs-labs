# Room Tensile Test (`tensile-test`)

## Teknis
- `material.ts` — baja: plateau (elastis → ReH → ReL + pita Lüders → pengerasan σ = fu + (fy − fu)((εu − ε)/(εu − εsh))^p) atau Ramberg–Osgood lewat (Rp0,2, fy) dan (εu, fu); necking Hollomon σt = K·εt^n dengan n = ln(1+εu) (Considère) + bagian seragam membongkar elastis; panjang zona leher λ·d0 dikalibrasi dari A5 (L0 = 5d0) sehingga A bergantung L0 (Barba); `respond()` bongkar–muat sejajar E; `analyze()` mengolah data sel beban (hanya selubung pembebanan pertama) seperti ISO 6892-1: E regresi 10–45% Rm, ReH/ReL, Rp0,2 offset, Ag, A, U.
- 7 preset: BJ37/41/50, BjTS 420B, mutu tinggi, aluminium, besi cor.
- Beton: Popovics–Thorenfeldt–Collins, Hognestad, modulus chord ASTM C469, uji belah fct = 2P/(πLD) + σx/σy elastis di diameter.
- Uji `material.test.ts`. Grafik: `lab/chart.ts`.

## Status
- Live (Uji Tarik / Bongkar-Muat siklus otomatis / Bandingkan deret benda uji patah + batang ketangguhan / Beton tekan silinder & tarik belah): mesin uji dengan benda uji bulat (bahu, pita Lüders, leher, patahan mangkuk–kerucut/getas), seret crosshead, data dengan derau, tabel model vs terukur, kurva sebenarnya, syarat BjTS 420B (Rm/Re ≥ 1,25).

## Lanjutan
- Penuaan regangan & Bauschinger (siklus tarik–tekan), laju regangan, suhu/Charpy, pelat (benda uji pipih), tulangan dengan sirip, kurva desain baja tulangan bilinear/Park untuk Room beton.
