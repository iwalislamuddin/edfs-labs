# Room Element (`element`)

## Teknis
- `mohr.ts` — transformasi tegangan/regangan bidang, tegangan utama, θp/θs, 3 tegangan utama dengan σz, Von Mises/Tresca, Hooke 2D, strain gauge. Uji: `mohr.test.ts`.
- Konvensi: tarik +, θ berlawanan jarum jam; Mohr digambar dengan τ positif ke bawah (X = (σx, τxy), Y = (σy, −τxy)) sehingga titik berputar 2θ searah elemen.
- `stage.ts` — elemen kiri (diputar / terdeformasi + gauge / kubus 3D) + lingkaran Mohr kanan (bertumpuk vertikal bila lebar < 560 px); skala Mohr membesar seketika dan mengecil perlahan; `drawCurves` σ(θ).

## Status
- Live (tab Tegangan & Mohr / Regangan & Poisson / Tiga Dimensi): elemen diputar dengan drag (di elemen atau titik X′ di lingkaran Mohr), 6 kasus bawaan, tabel rumus vs pindai θ, grafik σ(θ).

## Lanjutan
- Rosette input (ε0/ε45/ε90 → tegangan).
- Kriteria keruntuhan Mohr–Coulomb: Room Mohr–Coulomb sudah ada → sisa: tautan/jembatan antar Room.
