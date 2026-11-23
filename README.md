# EDFS Labs

Laboratorium virtual 2D untuk simulasi fisika–matematika dasar teknik sipil (keluarga Edifisia, rencana
`labs.edifisia.com`). Struktur: **Zone** (bidang ilmu) → **Room** (satu simulator).

- Konsep lengkap: [docs/KONSEP.md](docs/KONSEP.md)
- Prototipe: `frontend/` (React 19 + TypeScript + Vite, Canvas 2D, tanpa backend). Room live: **Spring**.

```bash
npm --prefix frontend install
npm --prefix frontend run dev    # http://localhost:5180
npm --prefix frontend test       # uji fisika (periode, energi, redaman)
```

Repositori ini berstatus **publik** agar dapat dilihat dan dipelajari, tetapi **bukan open source**: perangkat lunak
berpemilik (proprietary), seluruh hak dilindungi — © PT Dunia Teknik Sipil Engineering (Edifisia).
Tidak ada izin menyalin, memodifikasi, atau mendistribusikan ulang tanpa persetujuan tertulis.
