import { useEffect, useRef, useState } from 'react'
import { accountUrl, loginUrl, signOut, useAccount } from '../auth'
import { t } from '../i18n'

/** Indikator akun di pojok kanan bawah (di samping sakelar bahasa): Masuk, atau lencana Free/Premium + menu. */
export default function AccountChip() {
  const acc = useAccount()
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])

  if (acc.status === 'loading') return null

  if (acc.tier === 'guest') {
    return (
      <a
        className="acct-chip acct-login"
        href={loginUrl()}
        // Parameter Room berubah lewat replaceState (tanpa render ulang chip) → hitung URL saat diklik.
        onClick={(e) => {
          e.preventDefault()
          location.href = loginUrl()
        }}
      >
        {t('Masuk', 'Log in')}
      </a>
    )
  }

  const badge = acc.tier === 'premium' ? (acc.trial ? t('Uji coba', 'Trial') : 'Premium') : 'Free'
  return (
    <div className="acct" ref={box}>
      <button
        className={`acct-chip acct-${acc.tier}`}
        aria-haspopup="menu"
        aria-expanded={open}
        title={acc.email ?? undefined}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="acct-dot" aria-hidden>
          {(acc.email ?? '?').charAt(0).toUpperCase()}
        </span>
        {badge}
      </button>
      {open && (
        <div className="acct-menu" role="menu">
          <div className="acct-email">{acc.email}</div>
          <a role="menuitem" href={accountUrl()}>
            {t('Akun saya', 'My account')}
          </a>
          <button
            role="menuitem"
            onClick={() => {
              setOpen(false)
              void signOut()
            }}
          >
            {t('Keluar', 'Log out')}
          </button>
        </div>
      )}
    </div>
  )
}
