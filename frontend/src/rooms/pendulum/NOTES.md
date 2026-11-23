# Room Pendulum (`pendulum`)

## Teknis
- `physics.ts` — bandul 1 DOF non-linear + model linear, periode eksak via AGM, bandul fisik batang, bandul ganda Lagrange + mode normal. Uji: `physics.test.ts`.
- Integrator vektor umum `lab/ode.ts` (`rk4Vec`).
- `lab/plot.ts` dipakai dengan seri tambahan + legenda (`extra`, `mainLabel`).

## Status
- Live (tab Sederhana / Ganda / Fisik): grafik θ–t, model linear pembanding, T₀ vs T eksak vs terukur, mode normal bandul ganda + bandul kembar (chaos), pusat osilasi bandul fisik.
