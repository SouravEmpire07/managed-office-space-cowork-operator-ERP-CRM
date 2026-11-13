import { beforeEach, describe, expect, test, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { fakeSupabase, type FakeSupabase, type Responder } from '@/lib/test/fake-supabase'

// proxy.ts is the ONLY gate in front of /admin/* (CLAUDE.md: "authenticated !=
// admin"). These tests pin its decisions with a fake Supabase session.

let client: FakeSupabase
let clientOptions: { db?: { schema?: string } } | undefined

vi.mock('@supabase/ssr', () => ({
  createServerClient: (_url: string, _key: string, options: { db?: { schema?: string } }) => {
    clientOptions = options
    return client
  },
}))

const { proxy } = await import('./proxy')

const SUPER = { id: 'u-super' }
const NAVA_ADMIN = { id: 'u-nava' }

function session(user: { id: string } | null, respond: Responder = () => undefined) {
  client = fakeSupabase({ user, respond })
}

/** admins row lookup + companies slug lookup, as stored in `archive`. */
const db: Responder = (call) => {
  if (call.table === 'admins') {
    const id = call.filters.find(([c]) => c === 'id')?.[1]
    if (id === SUPER.id) return { data: { id, company_id: null } }
    if (id === NAVA_ADMIN.id) return { data: { id, company_id: 'c-nava' } }
    return { data: null }
  }
  if (call.table === 'companies') return { data: { slug: 'nava' } }
}

function req(url: string) {
  const u = new URL(url)
  return new NextRequest(url, { headers: { host: u.host } })
}

const location = (res: Response) => res.headers.get('location')

beforeEach(() => {
  clientOptions = undefined
})

describe('admin gate', () => {
  test('reads admins/companies from the archive schema (v1), not public (v2)', async () => {
    session(SUPER, db)
    await proxy(req('http://localhost:3000/admin/projects'))
    expect(clientOptions?.db?.schema).toBe('archive')
  })

  test('signed out → only login is reachable', async () => {
    session(null)
    expect(location(await proxy(req('http://localhost:3000/admin/projects')))).toBe('http://localhost:3000/admin/login')
    const login = await proxy(req('http://localhost:3000/admin/login'))
    expect(login.headers.get('location')).toBeNull()
  })

  test('signed in but NOT an admin → bounced to login', async () => {
    session({ id: 'u-random' }, db)
    expect(location(await proxy(req('http://localhost:3000/admin/projects')))).toBe('http://localhost:3000/admin/login')
  })

  test('super-admin passes on the platform host', async () => {
    session(SUPER, db)
    const res = await proxy(req('http://localhost:3000/admin/projects'))
    expect(location(res)).toBeNull()
  })

  test('company admin on the platform host → relocated to their own admin host login', async () => {
    session(NAVA_ADMIN, db)
    expect(location(await proxy(req('http://localhost:3000/admin/projects')))).toBe(
      'http://nava.admin.localhost:3000/admin/login?relocated=1',
    )
  })

  test('company admin on ANOTHER tenant host → relocated', async () => {
    session(NAVA_ADMIN, db)
    expect(location(await proxy(req('https://acme.admin.xploresft.com/admin/projects')))).toBe(
      'https://nava.admin.xploresft.com/admin/login?relocated=1',
    )
  })

  test('company admin on their own host passes', async () => {
    session(NAVA_ADMIN, db)
    expect(location(await proxy(req('https://nava.admin.xploresft.com/admin/projects')))).toBeNull()
  })

  test('company row missing → THIS session ended (local scope), no login↔projects redirect loop', async () => {
    session(NAVA_ADMIN, (call) => (call.table === 'companies' ? { data: null } : db(call)))
    const res = await proxy(req('http://localhost:3000/admin/projects'))
    expect(location(res)).toBe('http://localhost:3000/admin/login')
    expect(client.signOut.count).toBe(1)
    expect(client.signOut.lastOptions).toEqual({ scope: 'local' })
  })

  test('company lookup ERRORS (transient) → 503, admin stays signed in, no redirect', async () => {
    session(NAVA_ADMIN, (call) => (call.table === 'companies' ? { error: { message: 'timeout' } } : db(call)))
    const res = await proxy(req('http://localhost:3000/admin/projects'))
    expect(res.status).toBe(503)
    expect(location(res)).toBeNull()
    expect(client.signOut.count).toBe(0)
  })

  test('signed-in admin is moved off the login page', async () => {
    session(SUPER, db)
    expect(location(await proxy(req('http://localhost:3000/admin/login')))).toBe('http://localhost:3000/admin/platform')
  })
})

describe('host routing', () => {
  test('/admin does not exist on public tenant hosts (404 rewrite)', async () => {
    session(SUPER, db)
    const res = await proxy(req('https://nava.xploresft.com/admin/projects'))
    expect(res.headers.get('x-middleware-rewrite')).toContain('/admin-not-available')
  })

  test('public paths are rewritten into the tenant tree', async () => {
    const res = await proxy(req('https://nava.xploresft.com/manchanbale/plan'))
    expect(res.headers.get('x-middleware-rewrite')).toBe('https://nava.xploresft.com/nava/manchanbale/plan')
  })

  test('legacy /project/... URLs 301 to the prefix-less form', async () => {
    const res = await proxy(req('https://nava.xploresft.com/project/manchanbale/plan'))
    expect(res.status).toBe(301)
    expect(location(res)).toBe('https://nava.xploresft.com/manchanbale/plan')
  })
})
