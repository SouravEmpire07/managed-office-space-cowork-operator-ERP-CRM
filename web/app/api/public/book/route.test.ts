import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { fakeSupabase, type Call, type FakeSupabase, type Responder } from '@/lib/test/fake-supabase'

// Pins the CLAUDE.md hard rule: "Never block lead submission on CRM push
// failure. Save to DB first."

const PDIM_URL = 'https://pdim.supabase.co'
const XBOT_URL = 'https://xbot.supabase.co'

const calls: Call[] = []
let pdimRespond: Responder = () => undefined
let xbotRespond: Responder = () => undefined
let xbotThrows = false

vi.mock('@supabase/supabase-js', () => ({
  createClient: (url: string): FakeSupabase => {
    if (url === XBOT_URL) {
      if (xbotThrows) throw new Error('xbot unreachable')
      return fakeSupabase({ calls, respond: (c) => xbotRespond({ ...c, table: `xbot.${c.table}` }) })
    }
    return fakeSupabase({ calls, respond: pdimRespond })
  },
}))
vi.mock('@/lib/abuse-guard', () => ({ guardSubmission: vi.fn(async () => ({ ok: true })) }))
vi.mock('@/lib/tenant-server', () => ({ companyIdFromRequestHost: vi.fn(async () => 'c-nava') }))

const { POST } = await import('./route')

/** Next Friday at least a day out, as yyyy-mm-dd in local time (route uses local dates). */
function nextFriday(): string {
  const d = new Date()
  d.setDate(d.getDate() + 1)
  while (d.getDay() !== 5) d.setDate(d.getDate() + 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function book(body: Record<string, unknown> = {}) {
  return POST(
    new NextRequest('https://nava.xploresft.com/api/public/book', {
      method: 'POST',
      headers: { host: 'nava.xploresft.com', 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Asha', phone: '9876543210', date: nextFriday(), time: '10:00', ...body }),
    }),
  )
}

const ENV_KEYS = ['NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'XBOT_SUPABASE_URL', 'XBOT_SUPABASE_SERVICE_ROLE_KEY'] as const
const savedEnv: Partial<Record<(typeof ENV_KEYS)[number], string | undefined>> = {}

beforeEach(() => {
  for (const k of ENV_KEYS) savedEnv[k] = process.env[k]
  process.env.NEXT_PUBLIC_SUPABASE_URL = PDIM_URL
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service'
  process.env.XBOT_SUPABASE_URL = XBOT_URL
  process.env.XBOT_SUPABASE_SERVICE_ROLE_KEY = 'xbot-service'
  calls.length = 0
  xbotThrows = false
  pdimRespond = () => undefined
  xbotRespond = (c) => (c.table === 'xbot.leads' && c.op === 'insert' ? { data: { id: 'lead-1' } } : undefined)
})

afterEach(() => {
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k]
    else process.env[k] = savedEnv[k]
  }
})

const bookingInsertIndex = () => calls.findIndex((c) => c.table === 'site_visit_bookings' && c.op === 'insert')
const firstXbotIndex = () => calls.findIndex((c) => c.table === 'leads' || c.table === 'lead_engagements')

describe('POST /api/public/book', () => {
  test('saves the booking to the PDIM DB BEFORE touching the CRM', async () => {
    const res = await book()
    expect(res.status).toBe(200)
    expect(bookingInsertIndex()).toBeGreaterThanOrEqual(0)
    expect(firstXbotIndex()).toBeGreaterThan(bookingInsertIndex())
    expect(calls[bookingInsertIndex()].payload).toMatchObject({ phone: '9876543210', company_id: 'c-nava', preferred_time_slot: 'morning' })
  })

  test('CRM down → booking still succeeds (it is already in the DB)', async () => {
    xbotThrows = true
    const res = await book()
    expect(res.status).toBe(200)
    expect(bookingInsertIndex()).toBeGreaterThanOrEqual(0)
  })

  test('CRM write error → booking still succeeds', async () => {
    xbotRespond = () => ({ error: { message: 'xbot 500' } })
    expect((await book()).status).toBe(200)
  })

  test('CRM not configured → booking succeeds and no CRM calls are made', async () => {
    delete process.env.XBOT_SUPABASE_URL
    const res = await book()
    expect(res.status).toBe(200)
    expect(firstXbotIndex()).toBe(-1)
  })

  test('DB insert fails → 500 and the CRM is NOT written (nothing half-saved)', async () => {
    pdimRespond = (c) => (c.table === 'site_visit_bookings' ? { error: { message: 'db down' } } : undefined)
    const res = await book()
    expect(res.status).toBe(500)
    expect(firstXbotIndex()).toBe(-1)
  })

  test.each([
    [{ phone: '12345' }, 'phone'],
    [{ name: '  ' }, 'Name'],
    [{ time: '18:00' }, 'time'],
    [{ email: 'not-an-email' }, 'email'],
  ])('rejects invalid input %o', async (patch, word) => {
    const res = await book(patch)
    expect(res.status).toBe(400)
    expect(((await res.json()) as { error: string }).error).toMatch(new RegExp(word, 'i'))
    expect(bookingInsertIndex()).toBe(-1)
  })
})
