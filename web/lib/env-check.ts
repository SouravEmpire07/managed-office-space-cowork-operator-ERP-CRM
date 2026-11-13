/**
 * Server configuration check, run once at boot from `instrumentation.ts`.
 *
 * Several protections in this app DEGRADE SILENTLY when their variable is unset
 * (CAPTCHA is skipped, IP hashing falls back to another key, the CRM push and
 * billing email are skipped). That is intentional for local dev, but in
 * production it must be loud — this turns each one into a named log line.
 *
 * Pure function (no logging, no throwing) so it can be unit-tested; it never
 * returns variable VALUES, only names.
 */

type Env = Record<string, string | undefined>

export interface EnvReport {
  /** Missing variables the app cannot work without. */
  errors: string[]
  /** Missing variables whose absence silently disables a protection or feature. */
  warnings: string[]
}

const REQUIRED: { name: string; why: string }[] = [
  { name: 'NEXT_PUBLIC_SUPABASE_URL', why: 'every database call' },
  { name: 'NEXT_PUBLIC_SUPABASE_ANON_KEY', why: 'every database call' },
  { name: 'SUPABASE_SERVICE_ROLE_KEY', why: 'lead/booking writes, uploads, admin provisioning' },
]

const RECOMMENDED_IN_PRODUCTION: { name: string; why: string }[] = [
  { name: 'TURNSTILE_SECRET_KEY', why: 'CAPTCHA on public forms is SKIPPED without it' },
  { name: 'NEXT_PUBLIC_TURNSTILE_SITE_KEY', why: 'CAPTCHA widget is not rendered without it' },
  { name: 'ABUSE_HASH_SECRET', why: 'IP hashing falls back to the service-role key' },
  { name: 'CRON_SECRET', why: 'the subscription-lifecycle cron refuses to run without it' },
  { name: 'RESEND_API_KEY', why: 'billing and new-lead emails are not sent' },
  { name: 'NEXT_PUBLIC_MAPTILER_KEY', why: 'public maps have no base layer' },
]

const isSet = (env: Env, name: string) => (env[name] ?? '').trim() !== ''

export function checkEnv(env: Env): EnvReport {
  const errors = REQUIRED.filter((v) => !isSet(env, v.name)).map((v) => `${v.name} (needed for ${v.why})`)

  const warnings: string[] = []
  if (env.NODE_ENV === 'production') {
    for (const v of RECOMMENDED_IN_PRODUCTION) {
      if (!isSet(env, v.name)) warnings.push(`${v.name} — ${v.why}`)
    }
  }
  // The CRM push needs BOTH halves; one without the other is a config mistake.
  if (isSet(env, 'XBOT_SUPABASE_URL') !== isSet(env, 'XBOT_SUPABASE_SERVICE_ROLE_KEY')) {
    warnings.push('XBOT_SUPABASE_URL / XBOT_SUPABASE_SERVICE_ROLE_KEY — only one is set, so the CRM push is skipped')
  }

  return { errors, warnings }
}
