// Bahasa UI (ID/EN). Bahasa dipilih sekali per muat halaman (localStorage, lalu bahasa peramban);
// mengganti bahasa memuat ulang halaman — parameter eksperimen tetap ada di URL hash.
// Pemakaian: t('teks Indonesia', 'English text'). Aman dipakai di konstanta tingkat modul.

export type Lang = 'id' | 'en'

const KEY = 'edfs-lang'

function detect(): Lang {
  try {
    const s = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null
    if (s === 'id' || s === 'en') return s
  } catch {
    /* penyimpanan diblokir — abaikan */
  }
  const nav = typeof navigator !== 'undefined' ? navigator.language : 'id'
  return nav?.toLowerCase().startsWith('id') ? 'id' : 'en'
}

export const lang: Lang = detect()

/** Pilih teks sesuai bahasa aktif. */
export const t = (id: string, en: string): string => (lang === 'en' ? en : id)

/** Simpan pilihan lalu muat ulang agar semua teks (termasuk kanvas) mengikuti. */
export function setLang(l: Lang) {
  try {
    localStorage.setItem(KEY, l)
  } catch {
    /* abaikan */
  }
  location.reload()
}
