import { describe, expect, it } from 'vitest'
import { adminHostForSlug, adminScopeFromHost } from './tenant'

describe('adminScopeFromHost', () => {
  it('treats bare localhost as the platform host', () => {
    expect(adminScopeFromHost('localhost:3000')).toEqual({ type: 'platform' })
    expect(adminScopeFromHost('127.0.0.1:3000')).toEqual({ type: 'platform' })
  })

  it('reads the tenant slug from {slug}.admin.* hosts', () => {
    expect(adminScopeFromHost('demo-ops.admin.localhost:3000')).toEqual({
      type: 'tenant',
      slug: 'demo-ops',
    })
    expect(adminScopeFromHost('demo-ops.admin.xploresft.com')).toEqual({
      type: 'tenant',
      slug: 'demo-ops',
    })
  })
})

describe('adminHostForSlug', () => {
  it('keeps dev traffic on .localhost and preserves the port', () => {
    expect(adminHostForSlug('demo-ops', 'localhost:3000')).toBe('demo-ops.admin.localhost:3000')
    expect(adminHostForSlug('demo-ops', '127.0.0.1:3000')).toBe('demo-ops.admin.localhost:3000')
    expect(adminHostForSlug('demo-ops', 'nava.admin.localhost:3000')).toBe(
      'demo-ops.admin.localhost:3000',
    )
  })

  it('uses the tenant root domain in production', () => {
    expect(adminHostForSlug('demo-ops', 'admin.booksft.xploresft.com')).toBe(
      'demo-ops.admin.xploresft.com',
    )
    expect(adminHostForSlug('demo-ops', 'nava.admin.xploresft.com')).toBe(
      'demo-ops.admin.xploresft.com',
    )
  })

  it('round-trips through adminScopeFromHost', () => {
    for (const current of ['localhost:3000', 'admin.booksft.xploresft.com']) {
      expect(adminScopeFromHost(adminHostForSlug('demo-ops', current))).toEqual({
        type: 'tenant',
        slug: 'demo-ops',
      })
    }
  })
})
