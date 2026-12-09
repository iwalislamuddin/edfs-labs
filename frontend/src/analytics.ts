/**
 * Google Analytics 4 — memakai properti yang sama dengan homepage edifisia.com
 * (satu web stream untuk semua subdomain; pisahkan laporan Labs lewat dimensi Hostname).
 * Hanya aktif di build produksi agar localhost tidak tercatat.
 * Rute hash (#/<room>?<query>) dikirim sebagai page_view manual per Room;
 * query parameter eksperimen dibuang supaya laporan tidak pecah per nilai slider.
 */
const GA_ID = 'G-0PKEJMNY18'

type Gtag = (...args: unknown[]) => void
declare global {
  interface Window {
    dataLayer: unknown[]
    gtag?: Gtag
  }
}

/** Path virtual dari hash: '#/spring?m=2' → '/spring', '' → '/'. */
export function roomPath(hash: string): string {
  const room = hash.replace(/^#\/?/, '').split('?')[0].replace(/\/+$/, '')
  return '/' + room
}

export function initAnalytics(): void {
  if (!import.meta.env.PROD || typeof window === 'undefined') return

  const s = document.createElement('script')
  s.async = true
  s.src = `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`
  document.head.appendChild(s)

  window.dataLayer = window.dataLayer || []
  const gtag: Gtag = function () {
    // gtag.js mensyaratkan objek `arguments`, bukan array biasa.
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer.push(arguments)
  }
  window.gtag = gtag
  gtag('js', new Date())
  // page_view otomatis dimatikan; dikirim manual agar perpindahan Room tercatat.
  gtag('config', GA_ID, { send_page_view: false })

  let last = ''
  const send = () => {
    const path = roomPath(location.hash)
    if (path === last) return // ubah parameter di Room yang sama bukan page_view baru
    last = path
    gtag('event', 'page_view', {
      page_path: path,
      page_location: location.origin + path,
      page_title: document.title,
    })
  }
  send()
  window.addEventListener('hashchange', send)
}
