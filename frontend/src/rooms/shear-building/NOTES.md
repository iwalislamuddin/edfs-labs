# Room Shear Building (`shear-building`)

## Teknis
- Inti `lab/mdof.ts` (bangunan geser: `stiffness`, `jacobiEigen`, `modes()` ternormalisasi massa + Γ + massa efektif, `pushShape`, `classicalDamping`, `steadyRel` modal kompleks, `stepModal`/`steadyModal`/`measureRoof`). Uji `mdof.test.ts`: rumus tertutup gedung seragam, ortogonalitas, modal = integrasi langsung sistem penuh.
- Setup Getaran Bebas / Gerak Tanah Harmonik; simulasi di koordinat modal (ζ sama semua mode); perubahan parameter memproyeksikan keadaan fisik ke mode baru.
- `stage.ts` — gedung (kolom kurva S) + profil simpangan & selubung; `modes.ts` panel mode mini (klik = getarkan mode); `freq.ts` respons frekuensi log tiap lantai vs ω/ω₁ + titik terukur/sapuan.

## Status
- Live (Fase 2): 2–5 lantai, lantai lunak, massa atap, mode & massa efektif, drift & geser dasar maks, tarik pelat lantai, resonansi tiap mode.

## Lanjutan
- TMD di atap.
- ~~Spektrum/rekaman gempa~~ → Room Earthquake sudah ada; sisa: spektrum MDOF (lihat Earthquake).
