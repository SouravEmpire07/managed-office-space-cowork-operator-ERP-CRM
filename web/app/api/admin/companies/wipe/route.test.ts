import { beforeEach, describe, expect, test, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { fakeSupabase, type Call, type FakeSupabase, type Responder } from '@/lib/test/fake-supabase'

// The wipe is irreversible. Deleting the company row SET NULLs any surviving
// admins.company_id — and NULL means PLATFORM SUPER-ADMIN. These tests pin that
// the route refuses to delete the company unless every tenant admin is gone.

let session: FakeSupabase
const calls: Call[] = []
let serviceRespond: Responder

vi.mock('@/lib/supabase/server', () => ({ createServerClient: async () => session }))
vi.mock('@supabase/supabase-js', () => ({ createClient: () => fakeSupabase({ calls, respond: (c) => serviceRespond(c) }) }))

const { POST } = await import('./route')

const happy: Responder = (c) => {
  if (c.table === 'companies' && c.op === 'select') return { data: { id: 'c1', slug: 'acme', name: 'Acme' } }
  if (c.table === 'company_subscriptions') return { data: { deletion_due_at: '2026-01-01' } }
  if (c.table === 'admins' && c.op === 'select') return { data: [{ id: 'a1' }], count: 0 }
}

const wipe = () =>
  POST(
    new NextRequest('http://localhost/api/admin/companies/wipe', {
      method: 'POST',
      body: JSON.stringify({ company_id: 'c1', confirm_slug: 'acme' }),
    }),
  )

const companyDeleted = () => calls.some((c) => c.table === 'companies' && c.op === 'delete')

beforeEach(() => {
  calls.length = 0
  serviceRespond = happy
  session = fakeSupabase({
    user: { id: 'super' },
    respond: (c) => (c.table === 'admins' ? { data: { company_id: null, is_active: true } } : undefined),
  })
})

describe('POST /api/admin/companies/wipe', () => {
  test('only a platform super-admin may wipe', async () => {
    session = fakeSupabase({
      user: { id: 'tenant-admin' },
      respond: (c) => (c.table === 'admins' ? { data: { company_id: 'c1', is_active: true } } : undefined),
    })
    expect((await wipe()).status).toBe(403)
    expect(companyDeleted()).toBe(false)
  })

  test('happy path deletes admins first and the company last', async () => {
    const res = await wipe()
    expect(res.status).toBe(200)
    const adminsDelete = calls.findIndex((c) => c.table === 'admins' && c.op === 'delete')
    const companyDelete = calls.findIndex((c) => c.table === 'companies' && c.op === 'delete')
    expect(adminsDelete).toBeGreaterThanOrEqual(0)
    expect(companyDelete).toBeGreaterThan(adminsDelete)
  })

  test('admins delete fails → abort BEFORE deleting the company (no accidental super-admins)', async () => {
    serviceRespond = (c) => (c.table === 'admins' && c.op === 'delete' ? { error: { message: 'fk violation' } } : happy(c))
    const res = await wipe()
    expect(res.status).toBe(500)
    expect(companyDeleted()).toBe(false)
  })

  test('an admin row still attached at the end → abort', async () => {
    serviceRespond = (c) =>
      c.table === 'admins' && c.op === 'select' && c.filters.some(([k]) => k === 'company_id')
        ? { data: [{ id: 'a1' }], count: 1 }
        : happy(c)
    const res = await wipe()
    expect(res.status).toBe(500)
    expect(companyDeleted()).toBe(false)
  })

  test('slug confirmation mismatch → 400, nothing deleted', async () => {
    const res = await POST(
      new NextRequest('http://localhost/api/admin/companies/wipe', {
        method: 'POST',
        body: JSON.stringify({ company_id: 'c1', confirm_slug: 'wrong' }),
      }),
    )
    expect(res.status).toBe(400)
    expect(calls.some((c) => c.op === 'delete')).toBe(false)
  })
})
