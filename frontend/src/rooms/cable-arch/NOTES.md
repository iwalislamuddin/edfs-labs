# Room Cable & Arch (`cable-arch`, Zone Struktur)

## Teknis
- `physics.ts` — kabel (parabola/katenari/poligon funikular, `measureCable` memakai `lab/frame2d.ts`) dan pelengkung tiga sendi (`solveArch`, `archNumeric`). Uji `physics.test.ts`.
- `stage.ts` — gambar kabel (beban & sag bisa diseret) dan pelengkung (diagram N/V/M, garis tekan vs sumbu).
- `model.ts` — query URL.

## Status
- Live (Kabel / Pelengkung Tiga Sendi): kabel parabola/katenari/poligon, pelengkung parabola/lingkaran dengan garis tekan, teori vs frame2d.

## Lanjutan
- (belum dicatat)
