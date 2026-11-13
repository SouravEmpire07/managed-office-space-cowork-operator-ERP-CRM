import { beforeEach, describe, expect, test, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { fakeSupabase, type FakeSupabase } from '@/lib/test/fake-supabase'

// Pins CLAUDE.md "Storage tenant isolation": a company admin may only mint
// upload URLs under their OWN `{companyId}/` prefix; non-admins get nothing.

let session: FakeSupabase
vi.mock('@/lib/supabase/server', () => ({ createServerClient: async () => session }))
vi.mock('@supabase/supabase-js', () => ({ createClient: () => fakeSupabase() }))

const { POST } = await import('./route')

function as(user: { id: string } | null, admin: { id: string; company_id: string | null } | null) {
  session = fakeSupabase({ user, respond: (c) => (c.table === 'admins' ? { data: admin } : undefined) })
}

const upload = (body: Record<string, unknown>) =>
  POST(new NextRequest('http://localhost/api/storage/upload-url', { method: 'POST', body: JSON.stringify(body) }))

const ok = { bucket: 'plot-gallery', path: 'c-nava/p1/photo.jpg', content_type: 'image/jpeg' }

beforeEach(() => as({ id: 'u1' }, { id: 'u1', company_id: 'c-nava' }))

describe('POST /api/storage/upload-url', () => {
  test('signed out → 401', async () => {
    as(null, null)
    expect((await upload(ok)).status).toBe(401)
  })

  test('authenticated but not an active admin → 403', async () => {
    as({ id: 'u2' }, null)
    expect((await upload(ok)).status).toBe(403)
  })

  test('company admin, own prefix → signed URL', async () => {
    const res = await upload(ok)
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ upload_url: 'https://signed/c-nava/p1/photo.jpg' })
  })

  test("company admin, ANOTHER tenant's prefix → 403", async () => {
    expect((await upload({ ...ok, path: 'c-acme/p1/photo.jpg' })).status).toBe(403)
  })

  test('company admin, un-prefixed legacy path → 403', async () => {
    expect((await upload({ ...ok, path: 'p1/photo.jpg' })).status).toBe(403)
  })

  test('super-admin may write anywhere', async () => {
    as({ id: 's' }, { id: 's', company_id: null })
    expect((await upload({ ...ok, path: 'c-acme/p1/photo.jpg' })).status).toBe(200)
  })

  test.each(['../c-acme/x.jpg', 'c-nava/../c-acme/x.jpg', '/c-nava/x.jpg', 'c-nava//x.jpg', 'c-nava\\x.jpg'])(
    'path traversal %s → 400',
    async (path) => {
      expect((await upload({ ...ok, path })).status).toBe(400)
    },
  )

  test('wrong content type for the bucket → 400', async () => {
    expect((await upload({ ...ok, content_type: 'text/html' })).status).toBe(400)
  })

  test('unknown bucket → 400', async () => {
    expect((await upload({ ...ok, bucket: 'secrets' })).status).toBe(400)
  })

  test('private plot-docs bucket never returns a public URL', async () => {
    const res = await upload({ bucket: 'plot-docs', path: 'c-nava/p1/deed.pdf', content_type: 'application/pdf' })
    const json = (await res.json()) as Record<string, unknown>
    expect(json.upload_url).toBeTruthy()
    expect(json.public_url).toBeUndefined()
  })
})
