import { NextResponse } from 'next/server'
import { createStaticClient } from '@/lib/supabase/server'

// Uptime-monitor endpoint: 200 when the app AND its database answer, 503 when
// the database does not. Public and unauthenticated by design, so it reveals
// nothing beyond up/down — no config, versions, env names or error text.
// (Missing-config detail goes to the server log via instrumentation.ts.)

export const dynamic = 'force-dynamic' // a cached health check is useless

const DB_TIMEOUT_MS = 3000

async function pingDatabase(): Promise<boolean> {
  try {
    const supabase = createStaticClient()
    // `companies` is anon-readable; head:true transfers no rows.
    const query = supabase.from('companies').select('id', { head: true, count: 'exact' }).limit(1)
    const timeout = new Promise<{ error: Error }>((resolve) =>
      setTimeout(() => resolve({ error: new Error('timeout') }), DB_TIMEOUT_MS),
    )
    const { error } = await Promise.race([query, timeout])
    return !error
  } catch {
    return false
  }
}

export async function GET() {
  const dbUp = await pingDatabase()
  return NextResponse.json(
    { status: dbUp ? 'ok' : 'degraded', db: dbUp ? 'up' : 'down' },
    { status: dbUp ? 200 : 503, headers: { 'Cache-Control': 'no-store' } },
  )
}
