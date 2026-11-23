# Room Pipe Flow (`pipe-flow`, Zone Fluida)

## Teknis
- `pipe.ts` — fisika SI: `colebrook` (iterasi titik tetap) dan `swameeJain`, `friction` (laminar 64/Re, peralihan 2000–4000 diinterpolasi), `lossAtV`/`velocityForLoss` (bagi-dua), `solveReservoir` (H = (1+Kin+Kv+fL/D)V²/2g), `headNeeded` (kurva sistem), `profile` (EGL/HGL, tekanan minimum, katup di 0,6 L), `venturi`/`venturiQ` (Cd, manometer raksa, difusor K = 0,15), `solveParallel` (hf sama, ΣQ = Qt). Uji `pipe.test.ts`.
- `model.ts` — tiga setup (Reservoir–Pipa, Venturimeter, Pipa Paralel), parameter mm/L/s di UI → SI, query URL. Pipa reservoir memakai K = Kin + Kv.
- `stage.ts` — profil dengan skala vertikal diperbesar (pegangan puncak pipa bisa diseret = elevasi zh), venturimeter dengan piezometer + U-tube raksa, dua pipa paralel; `charts.ts` kurva sistem H(Q), Δh–Q, hf–Q.
- Kolom kedua tabel: Swamee–Jain vs Colebrook (pembanding rumus), bukan integrasi.
- Kavitasi: p/γ minimum < −(10,33 − 0,24) m → peringatan, hasil tidak berlaku.

## Status
- Live (Reservoir–Pipa / Venturimeter / Pipa Paralel): Bernoulli + Darcy–Weisbach, EGL/HGL, sifon & kavitasi, katup, laminar–turbulen; venturi (Q dari manometer, kavitasi leher); pipa paralel dengan katup.

## Lanjutan
- Pipa seri/jaringan (Hardy Cross), pompa dan kurva sistem, diagram Moody interaktif, pukulan air (water hammer).
