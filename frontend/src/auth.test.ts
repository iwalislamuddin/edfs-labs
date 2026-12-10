import { describe, expect, it } from 'vitest'
import { onRoot, tierFrom } from './auth'

describe('tierFrom (platform.premium_status)', () => {
  it('Premium aktif', () => {
    expect(tierFrom([{ active: true, expires_at: '2027-01-01T00:00:00Z', is_trial: false }])).toEqual({
      tier: 'premium',
      trial: false,
      expiresAt: '2027-01-01T00:00:00Z',
    })
  })
  it('uji coba = premium bertanda trial', () => {
    expect(tierFrom({ active: true, expires_at: null, is_trial: true })).toMatchObject({ tier: 'premium', trial: true })
  })
  it('tidak aktif / kosong = Free', () => {
    expect(tierFrom([{ active: false, expires_at: '2025-01-01T00:00:00Z', is_trial: false }]).tier).toBe('free')
    expect(tierFrom([]).tier).toBe('free')
    expect(tierFrom(null).tier).toBe('free')
  })
})

describe('onRoot (domain cookie SSO)', () => {
  it('edifisia.com dan subdomainnya', () => {
    expect(onRoot('edifisia.com')).toBe(true)
    expect(onRoot('labs.edifisia.com')).toBe(true)
  })
  it('bukan domain lain / localhost', () => {
    expect(onRoot('localhost')).toBe(false)
    expect(onRoot('evil-edifisia.com')).toBe(false)
  })
})
