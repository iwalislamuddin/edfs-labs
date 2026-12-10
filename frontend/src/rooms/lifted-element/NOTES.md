# Room Lifted Element (`lifted-element`, Zone Lifting)

## Teknis
- `lifted.ts` — `beamLift` (balok berat sendiri q diangkat di x1, x2: V1/V2 hukum tuas, M1/M2 hogging di titik angkat, `Mpos`/`xpos`, sling miring dari satu hook di atas tengah bentang → H, T, α), `momentAt`, `beamFrame`/`beamDeflection` (model `lab/frame2d.ts` yang sama: sendi di titik 1, rol di titik 2, H sebagai beban simpul; dipakai untuk lendutan dan sebagai pembanding di uji), `bendStress`, `rupture` (fr = 0,62 √fc′), `ec`, `A_OPT` = 0,2071; `tandem` (R1/R2 dengan kemiringan θ dan titik berat sedalam d dari garis titik angkat), `tiltFor` (invers); `upend` (hukum tuas pada jarak mendatar lug utama–lug ekor–titik berat, state `ok`/`balik`/`luar`, sling kendur → sling lain memikul W), `flipAngle`, `bodyXY`. Satuan kN, m, °, MPa. Uji `lifted.test.ts` (15).
- `model.ts` — tab Titik Angkat / Tandem Lift / Upending (`?tab=balok|tandem|tegak&..`), jembatan `beamOf`/`beamCheck`/`beamShape`/`tandemOf`/`upendOf`, `allow` (beban izin = k × kapasitas). `W`, `c1`, `c2`, `kt` dipakai bersama tab tandem dan tegak.
- `stage.ts` — balok terlendut (diperbesar) + bidang momen di sisi serat tertarik + tanda retak merah; tandem dengan kemiringan yang mengejar slider; upending dengan crane utama diam dan crane ekor mendekat. `charts.ts` — |M−| & M+ vs a/L, R1/R2 vs θ, P/T vs θ.
- Animasi upending: sudut berjalan di `run` (ref) + state `anim`; URL baru diperbarui saat animasi berhenti (hindari `replaceState` tiap frame).
- Konvensi: a1/a2 = jarak titik angkat dari ujung (fraksi L). Tandem: θ + = ujung crane 2 naik, d + = titik berat di bawah titik angkat. Upending: u dari dasar sepanjang sumbu, v + = sisi atas saat rebah; lug ekor di dasar (u = 0).

## Penyederhanaan
- Balok: penampang persegi utuh tak bertulang (cek retak saja), berat isi 24 kN/m³, komponen horizontal sling bekerja di sumbu balok (eksentrisitas angkur di serat atas diabaikan), tarik serat atas dicek tanpa bantuan gaya tekan.
- Tandem dan upending kuasi-statis: tali angkat selalu vertikal, tanpa ayunan/dinamika; faktor reduksi dua crane `kt` adalah masukan (kebijakan proyek), bukan angka standar.

## Status
- Live: tiga tab, dwibahasa.

## Lanjutan
- Balok: penampang I/T dan tulangan, lebih dari dua titik angkat (statis tak tentu, pakai `frame2d`), stabilitas guling lateral girder ramping saat diangkat, pelat/panel (angkat miring/tilt-up).
- Tandem: tali angkat miring (gaya samping boom), equalizer beam. Upending: satu crane dengan dua hook, elemen menumpu di tanah (tailing dengan sepatu/engsel).
