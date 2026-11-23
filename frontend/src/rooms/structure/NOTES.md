# Room Structure Model (`structure`)

## Teknis
- Solver: `lab/frame2d.ts` (`analyze()`: elemen portal EA+EI dan rangka EA, beban merata/terpusat/simpul, tumpuan jepit/sendi/rol, deteksi labil; batang dibagi sub-elemen → stasiun N/V/M + perpindahan; `sampleAt()`).
- Konvensi: N tarik +, M sagging + digambar di sisi serat tertarik.
- `model.ts` — membangun Frame per setup: sederhana, kantilever, menerus, portal, gable, truss Pratt/Howe/Warren. `build('truss')` juga dipinjam Room Influence Line.
- `theory.ts` — rumus tangan (tiga momen, portal dua sendi, Ritter), diuji terhadap solver di `structure.test.ts`.
- `stage.ts` — diagram/lendutan/reaksi + drag beban P + hover readout.

## Status
- Live (6 setup): diagram N/V/M & lendutan di panggung, P bisa digeser, hover baca nilai, tabel teori vs matriks kekakuan, gaya batang.

## Lanjutan
- Sambungan sendi dalam (release), ekspor, tautan "Lanjut di EDFS Matrix".
- ~~Beban bergerak / garis pengaruh~~ → sudah jadi Room Influence Line; sisa: tautan ke Room itu.
