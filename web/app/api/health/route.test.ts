import { describe, expect, test, vi } from 'vitest'
import { fakeSupabase, type Responder } from '@/lib/test/fake-supabase'

let respond: Responder = () => undefined
vi.mock('@/lib/supabase/server', () => ({ createStaticClient: () => fakeSupabase({ respond: (c) => respond(c) }) }))

const { GET } = await import('./route')

describe('GET /api/health', () => {
  test('200 + no-store when the database answers', async () => {
    respond = () => ({ count: 3 })
    const res = await GET()
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(await res.json()).toEqual({ status: 'ok', db: 'up' })
  })

  test('503 when the database errors — and leaks no error text', async () => {
    respond = () => ({ error: { message: 'password authentication failed for user postgres' } })
    const res = await GET()
    expect(res.status).toBe(503)
    const body = JSON.stringify(await res.json())
    expect(body).toBe(JSON.stringify({ status: 'degraded', db: 'down' }))
  })
})
