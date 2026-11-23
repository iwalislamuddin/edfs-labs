# Room Mohr–Coulomb (`mohr-coulomb`, Zone Tanah)

## Teknis
- `soil.ts` — τ = c + σ·tanφ, kurva puncak–residu `shape`, regresi `fitLine`/`mcFromLine`/`fitCircles`, triaksial CD/CU dengan Skempton A dan tekanan pori, `triSpec`/`triState`, `mobilization`. Uji `soil.test.ts`.
- `run.ts` — benda uji virtual, `advance`, `measure`, `computeFits`. Uji `run.test.ts`.
- `stage.ts` — kotak geser/sel triaksial + diagram τ–σn/Mohr; `charts.ts` τ–δ, q–ε, u–ε/lintasan s′–t.

## Status
- Live (Geser Langsung / Triaksial): pasir lepas/padat, lempung NC/OC, τ–δ puncak vs residu, regresi c & φ vs input, CD/CU dengan tekanan pori, lingkaran Mohr total & efektif.

## Lanjutan
- Dilatansi/perubahan volume, uji UU, selubung tak linear, jembatan ke Room Element.
