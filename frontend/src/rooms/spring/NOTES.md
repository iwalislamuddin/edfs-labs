# Room Spring (`spring`)

## Teknis
- Inti: `lab/sdof.ts` (SDOF `M q̈ + C q̇ + K q = F`, RK4 h = 1/2000 s, `modal()`, `energy()` terhadap kesetimbangan).
- `model.ts` — setup tarik/tekan/horizontal/rotasi, rentang parameter, query URL.
- `stage.ts` — gambar panggung + hit test drag.
- `SpringRoom.tsx` — loop rAF, UI kontrol, tabel teori vs terukur, bar energi.
- Uji: `lab/sdof.test.ts` (periode, energi, log decrement, redaman kritis).

## Status
- Live, 4 setup.

## Lanjutan / cacat
- Cacat visual: label "-180°" di setup rotasi menimpa arsir tanah; label Fk di setup tekan dekat garis "panjang bebas".
