# Room Hysteresis (`hysteresis`)

## Teknis
- Inti `lab/hysteresis.ts` (uji `hysteresis.test.ts`): model gaya–perpindahan `elastic`, `bilinear` (kinematik, α = 0 → EPP), `takeda` (peak-oriented, kekakuan bongkar k·(uy/um)^β, β = 0,4), `pinching` (Takeda + titik jepit κ·F). `hystMove` membagi langkah ≤ uy/50. `steadyLoop` → ED, ESo, ξeq = ED/(4π·ESo); `xiBilinear` analitik. `inelStep` SDOF per satuan massa (velocity-Verlet, redaman semi-implisit) + akumulasi energi EI, ED, ∫F du; `energyParts` → EK, ES (F²/2k), EH.
- Tab Uji Siklik: kolom kantilever L = 3 m, Vy = 200 kN, Δy = 20 mm, protokol 0,5–μmax × Δy, 2 siklus tiap amplitudo (`protocolLevels`, `protocolAt`). Tiap siklus selesai dicatat μ, ED, ξeq, kekakuan sekan.
- Tab Redaman Ekivalen: loop stabil siklus ke-2 pada ±μ·Δy, kurva ξeq–μ keempat model (dihitung ulang saat α/κ berubah).
- Tab Saat Gempa: rekaman sintetis `lab/ground.ts`, Fy = m·ω²·Sd(T, ζ)/R, massa 100 t; loop V–Δ (cm) dan neraca energi bertumpuk (`charts.ts`).
- Sakelar sumbu V–Δ ↔ M–θ (M = V·L, θ = Δ/L) di semua tab, `ax` di URL.

## Status
- Live: 3 tab, 4 model histeresis, ID/EN.

## Lanjutan
- Degradasi kekuatan (siklik), model Bouc–Wen, impor data uji nyata (CSV) untuk dibandingkan, spektrum daktilitas konstan (R–μ–T), MDOF/pushover.
