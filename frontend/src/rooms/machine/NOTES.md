# Room Machine Foundation (`machine`)

## Teknis
- `physics.ts` — kinematika engkol eksak, gaya mesin rotasi m·e·ω² / torak primer+sekunder, analog Lysmer kz/cz, amplitudo tunak 2 harmonik, RK4 dengan θ, ω, α. Uji `physics.test.ts`.
- `rocking.ts` — blok kaku 3DOF di CG (geser x, vertikal z, rocking ψ; kx/kz Lysmer, kψ/cψ Hall, kopel lewat tinggi CG zc; gaya horizontal dari massa berputar di ketinggian poros, offset ex); respons tunak kompleks `steady3`/`steadyState3`, `modes3`, RK4 `step3`. Pondasi meja = `tableSystem`: pelat kaku di atas 4 kolom jepit–jepit, `tableK` kx = Σ12EI/h³, kz = ΣEA/h, kopel sway–rocking lewat lentur kolom, `modalDamping` ζ sama semua mode. Uji `rocking.test.ts`.
- Setup Mesin Rotasi / Mesin Torak × pondasi blok tanah (L, B, H, tinggi poros, offset) / meja.
- Amplitudo dinilai di bantalan (x − dz·ψ, z + dx·ψ), orbit bantalan, start/stop dengan laju rpm/s, jejak run-up per arah, takometer & grafik dengan pita ±20% tiap mode, kategori kecepatan indikatif.
- Skala gambar simpangan auto atau tetap (`sk` = px per µm di URL, batang skala + peringatan keluar skala) untuk membandingkan antar parameter.

## Status
- Live: mesin rotasi & torak, blok tanah (redaman radiasi) vs meja beton, run-up/coast-down. Rocking + geser terkopel (blok tanah) dan sway + rocking meja (kolom jepit–jepit) sudah ada.

## Lanjutan
- Penanaman blok (embedment), konstanta tanah bergantung frekuensi, massa/lentur kolom & balok meja, torsi (yawing), multi-silinder, isolator pegas.
