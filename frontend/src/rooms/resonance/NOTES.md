# Room Resonance (`resonance`)

## Teknis
- `physics.ts` — SDOF + eksitasi harmonik dengan fase gaya ψ diintegrasikan, Rd/φ/TR, solusi analitis lengkap, `measure()` = simulasi tak berdimensi sampai tunak. Uji: `physics.test.ts`.
- Setup Gaya Harmonik / Eksitasi Dasar (u relatif, x = u + ug; "dari diam" = diam mutlak, v = −ug0·ω).
- Integrator gaya harmonik di `lab/forced.ts` (dipakai juga Shear Building).
- `freq.ts` — grafik Rd|TR + φ vs β (geser untuk set ω), titik terukur hijau dicatat otomatis saat tunak + "Sapu frekuensi".
- `stage.ts` — massa–pegas–peredam horizontal, meja getar, diagram fasor. `lab/plot.ts` opsi `hlines`.

## Status
- Live (Fase 2): transien + tunak, fasor, Rd/TR & fase teori vs terukur, isolasi β > √2.

## Lanjutan
- Sapuan chirp kontinu, TMD (jembatan ke Shear Building/Earthquake).
- ~~Massa tak seimbang (mesin, p0 = me·e·ω²)~~ → sudah ada di Room Machine Foundation; sisa: tautan.
