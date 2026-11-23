# Room Consolidation (`consolidation`, Zone Tanah)

## Teknis
- `consol.ts` — Terzaghi 1D: `uRatio(Z, Tv)` isokron (deret Fourier, Z = z/Hdr dari batas drainase), `uAvg(Tv)` (Tv < 0,02 pakai 2√(Tv/π)), `tvForU`, `tvOf`, `hdrOf`, `timeForU`, `settleFinal` (NC/OC, Cr → Cc lewat σp′), `voidAt`. Uji `consol.test.ts` (Tv50 = 0,197, Tv90 = 0,848, rata-rata isokron = 1 − U, hitungan tangan Sc).
- `model.ts` — tab, rentang, query (`?tab=&H=&cv=&ganda=&dq=&s0=&e0=&Cc=&ocr=&t=`); Cr = Cc/6. `stage.ts` — panggung (lapis + isokron, atau e–log σ′) dan grafik bawah (U(t), u/u0 vs Tv, S(t) + t50/t90, akar waktu Taylor).

## Status
- Live: Isokron / Penurunan–Waktu / e–log σ′.

## Lanjutan
- Konsolidasi sekunder (Cα), beban bertahap/waktu konstruksi, drain vertikal (Barron, radial), preloading, metode Casagrande log-waktu, lapis majemuk.
