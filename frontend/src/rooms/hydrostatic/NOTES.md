# Room Hydrostatic (`hydrostatic`, Zone Fluida)

## Teknis
- `hydro.ts` — tekanan berlapis `pressure()` vs `columnIntegral` (terukur); bejana paradoks (`vesselWidth`/`vesselWeight`); pintu bidang `gateMoments` (∫b·s^k ds bentuk tertutup persegi/lingkaran/segitiga, s dari tepi atas sepanjang kemiringan), `planeForce` (γ·hc·A, yp = yc + Ic/(yc·A) dari luas basah) vs `planeStrips`, `gateSolve` (air hulu/hilir, berat, engsel atas/bawah/poros + stop di tepi bawah; P < 0 di poros = membuka), `openingLevel`; permukaan lengkung busur `Arc` (dilalui bawah→atas, air di kiri, gaya ke kanan arah jalan), `curvedForce` (FH proyeksi, FV = γ·badan tekanan bertanda, xFV) vs `curvedStrips` (Σp·n·ds, momen thd pusat & ambang). Uji `hydro.test.ts`.
- `model.ts` — setup + `arcOf` (radial/kuadran cekung/cembung/menggantung).
- `stage.ts` — bejana + piezometer + diagram p, pintu miring + prisma tekanan + tampak depan, busur + badan tekanan (khayal) + proyeksi tegak.

## Status
- Live (Tekanan / Pintu Bidang / Permukaan Lengkung): fluida berlapis + p₀ (tangki tertutup/vakum), piezometer, paradoks hidrostatis, pintu persegi/lingkaran/segitiga miring dengan air hilir & berat, pintu poros otomatis (muka air buka), pintu radial (momen thd poros = 0), badan tekanan khayal.

## Lanjutan
- Manometer U / diferensial, pintu berengsel dengan pemberat (counterweight), gaya pada dinding bejana (paradoks lengkap), tekanan pada bendung/dam gravitasi.
