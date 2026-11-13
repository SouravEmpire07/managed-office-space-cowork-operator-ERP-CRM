import { NextRequest, NextResponse, after } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import { guardSubmission } from '@/lib/abuse-guard'
import { sendBillingEmail } from '@/lib/billing-email'
import { V1_SCHEMA } from '@/lib/supabase/schema'

// Membership enquiry from the BookSFT marketing site. Same protection stack as
// the tenant lead forms (Turnstile + per-phone/IP/device quota); writes go
// through the service role — saas_leads has no anon policy.

function normalisePhone(raw: string): string {
  const digits = raw.replace(/\D/g, '')
  return digits.length > 10 ? digits.slice(-10) : digits
}

export async function POST(request: NextRequest) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ success: false, error: 'invalid_request' }, { status: 400 })
  }

  const { name, company_name, phone, city, device_id, captcha_token } = body as {
    name?: string
    company_name?: string
    phone?: string
    city?: string
    device_id?: string
    captcha_token?: string
  }

  const cleanName = name?.trim()
  const cleanPhone = phone ? normalisePhone(phone) : ''
  if (!cleanName || !/^\d{10}$/.test(cleanPhone)) {
    return NextResponse.json({ success: false, error: 'invalid_request' }, { status: 400 })
  }

  const guard = await guardSubmission({
    request,
    kind: 'saas',
    phone: cleanPhone,
    deviceId: device_id,
    captchaToken: captcha_token,
  })
  if (!guard.ok) {
    return NextResponse.json({ success: false, error: guard.error }, { status: guard.status })
  }

  const supabase = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { db: { schema: V1_SCHEMA }, auth: { autoRefreshToken: false, persistSession: false } },
  )

  const { data: lead, error } = await supabase
    .from('saas_leads')
    .insert({
      name: cleanName,
      company_name: company_name?.trim() || null,
      phone: cleanPhone,
      city: city?.trim() || null,
    })
    .select('id')
    .single()

  if (error || !lead) {
    return NextResponse.json({ success: false, error: 'db_error' }, { status: 500 })
  }

  // Ping the owner — best-effort, never blocks the lead.
  const ownerEmail = process.env.BILLING_EMAIL_REPLY_TO ?? 'business@xploresft.com'
  // after(): runs once the response is sent but keeps the function alive until it
  // finishes — a bare un-awaited promise can be frozen mid-send on Vercel.
  after(() =>
    sendBillingEmail(ownerEmail, 'BookSFT — new walkthrough request', [
      `${cleanName}${company_name?.trim() ? ` (${company_name.trim()})` : ''}`,
      `${cleanPhone}${city?.trim() ? ` · ${city.trim()}` : ''}`,
      'Full list: admin → BookSFT Leads.',
    ]).catch(() => {}),
  )

  return NextResponse.json({ success: true, id: lead.id })
}
