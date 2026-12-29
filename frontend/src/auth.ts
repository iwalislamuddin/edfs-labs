/**
 * Akun & SSO Edifisia (lihat edifisia-platform/docs/sso.md).
 * - Project Supabase yang sama dengan edifisia.com; sesi = cookie di `.edifisia.com` (@supabase/ssr),
 *   jadi login di edifisia.com berlaku juga di labs.edifisia.com dan sebaliknya.
 * - Labs tidak punya form login sendiri: tombol Masuk mengarah ke edifisia.com/masuk?next=<url Labs>.
 * - Status Premium dari RPC `platform.premium_status()`.
 * - Klien Supabase dimuat malas (dynamic import) agar Lobby & Room tidak menunggu bundel auth.
 * - Di localhost cookie host-only → SSO tidak berlaku di dev (selalu tampil sebagai Guest).
 */
import { useSyncExternalStore } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { lang } from './i18n'

const URL_ = import.meta.env.VITE_SUPABASE_URL as string | undefined
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined
const SITE = (import.meta.env.VITE_SITE_URL as string | undefined) ?? 'https://edifisia.com'
const ROOT = 'edifisia.com'

export const onRoot = (host: string) => host === ROOT || host.endsWith(`.${ROOT}`)

export type Tier = 'guest' | 'free' | 'premium'
export type Account = {
  /** 'loading' hanya sesaat di awal muat halaman. */
  status: 'loading' | 'ready'
  tier: Tier
  email: string | null
  /** Premium dari masa uji coba. */
  trial: boolean
  /** Akhir masa Premium (ISO) bila ada. */
  expiresAt: string | null
}

const GUEST: Account = { status: 'ready', tier: 'guest', email: null, trial: false, expiresAt: null }

// ---------- URL ke edifisia.com ----------

/** Halaman login edifisia.com yang kembali ke `back` (default: halaman Labs saat ini). */
export function loginUrl(back: string = location.href): string {
  return `${SITE}/${lang === 'en' ? 'en/login' : 'masuk'}?next=${encodeURIComponent(back)}`
}
/** Halaman akun (status Premium, pembelian). */
export function accountUrl(): string {
  return `${SITE}/${lang === 'en' ? 'en/account' : 'akun'}`
}

// ---------- status premium ----------

type PremiumRow = { active: boolean; expires_at: string | null; is_trial: boolean }

/** Ubah hasil RPC premium_status (baris tunggal atau array) menjadi tier. */
export function tierFrom(data: unknown): Pick<Account, 'tier' | 'trial' | 'expiresAt'> {
  const s = (Array.isArray(data) ? data[0] : data) as PremiumRow | null | undefined
  if (s?.active) return { tier: 'premium', trial: !!s.is_trial, expiresAt: s.expires_at ?? null }
  return { tier: 'free', trial: false, expiresAt: s?.expires_at ?? null }
}

// ---------- klien (malas) ----------

let clientP: Promise<SupabaseClient | null> | null = null

export function getClient(): Promise<SupabaseClient | null> {
  if (!clientP) {
    clientP =
      URL_ && KEY && typeof window !== 'undefined'
        ? import('@supabase/ssr').then(({ createBrowserClient }) =>
            createBrowserClient(URL_, KEY, {
              cookieOptions: {
                domain: onRoot(location.hostname) ? `.${ROOT}` : undefined,
                path: '/',
                sameSite: 'lax',
                secure: location.protocol === 'https:',
              },
            }),
          )
        : Promise.resolve(null)
  }
  return clientP
}

// ---------- store akun ----------

let state: Account = { ...GUEST, status: 'loading' }
const subs = new Set<() => void>()
const set = (a: Account) => {
  state = a
  subs.forEach((f) => f())
}

let started = false
let loadedFor: string | null = null

async function refresh(db: SupabaseClient, userId: string | null, email: string | null) {
  if (!userId) {
    loadedFor = null
    return set(GUEST)
  }
  if (loadedFor === userId && state.status === 'ready' && state.tier !== 'guest') return
  loadedFor = userId
  // Sudah login: tampilkan Free dulu, perbarui setelah status Premium terbaca.
  set({ status: 'ready', tier: 'free', email, trial: false, expiresAt: null })
  const { data, error } = await db.schema('platform').rpc('premium_status')
  if (loadedFor !== userId) return // pengguna berganti selama menunggu
  if (!error) set({ status: 'ready', email, ...tierFrom(data) })
}

function start() {
  if (started) return
  started = true
  getClient()
    .then(async (db) => {
      if (!db) return set(GUEST)
      db.auth.onAuthStateChange((_ev, session) => {
        // Jangan await di dalam callback (anjuran supabase-js) — jalankan terpisah.
        setTimeout(() => void refresh(db, session?.user.id ?? null, session?.user.email ?? null), 0)
      })
      const { data } = await db.auth.getSession()
      await refresh(db, data.session?.user.id ?? null, data.session?.user.email ?? null)
    })
    .catch(() => set(GUEST))
}

/** Status akun saat ini (Guest / Free / Premium); memicu pemuatan sesi pada pemakaian pertama. */
export function useAccount(): Account {
  start()
  return useSyncExternalStore(
    (f) => {
      subs.add(f)
      return () => subs.delete(f)
    },
    () => state,
  )
}

/** Keluar — menghapus cookie `.edifisia.com`, jadi berlaku juga di edifisia.com & aplikasi lain di browser ini; perangkat lain tetap masuk. */
export async function signOut(): Promise<void> {
  const db = await getClient()
  await db?.auth.signOut({ scope: 'local' })
  set(GUEST)
}
