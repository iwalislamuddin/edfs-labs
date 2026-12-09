import { describe, expect, it } from 'vitest'
import { roomPath } from './analytics'

describe('roomPath (page_view GA4)', () => {
  it('membuang query parameter eksperimen', () => {
    expect(roomPath('#/spring?m=2&k=40')).toBe('/spring')
  })
  it('Lobby = /', () => {
    expect(roomPath('')).toBe('/')
    expect(roomPath('#/')).toBe('/')
  })
  it('slug ber-tanda hubung tetap utuh', () => {
    expect(roomPath('#/shear-building')).toBe('/shear-building')
  })
})
