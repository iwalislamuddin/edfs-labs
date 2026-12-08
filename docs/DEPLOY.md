# Deploy EDFS Labs → labs.edifisia.com (Cloudflare)

Situs statis (Vite build → `frontend/dist`), di-host sebagai Cloudflare Workers Static Assets.
Konfigurasi: `wrangler.jsonc` (root), header: `frontend/public/_headers`.

## Prasyarat (sekali saja)
1. Domain `edifisia.com` sudah ada sebagai zone di akun Cloudflare yang sama (nameserver di Cloudflare).
2. Login: `npx wrangler login` (browser terbuka, izinkan akses).

## Deploy manual
```powershell
npm --prefix frontend ci
npm --prefix frontend test
npm --prefix frontend run build
npx wrangler deploy
```
`custom_domain: true` membuat record DNS + sertifikat untuk `labs.edifisia.com` otomatis
(tidak boleh ada record DNS `labs` lain yang bentrok — hapus dulu bila ada).

## Deploy otomatis dari GitHub (opsional)
Dashboard Cloudflare → Workers & Pages → Create → Connect to Git → repo `iwalislamuddin/edfs-labs`.
- Build command: `npm --prefix frontend ci && npm --prefix frontend run build`
- Deploy command: `npx wrangler deploy`
- Root: `/` (repo root)

## Uji setelah deploy
- `https://labs.edifisia.com` memuat Lobby; buka satu Room, mis. `/#/spring?m=1&k=100`.
- Ganti bahasa ID/EN; cek konsol tanpa error.

## Rollback
`npx wrangler rollback` atau pilih versi lama di dashboard (Deployments).

## Catatan
- Tidak ada rahasia/env di build saat ini. Saat login Supabase ditambahkan, hanya `anon key` publik
  yang boleh masuk bundel; daftarkan `https://labs.edifisia.com` di Redirect URLs Supabase.
