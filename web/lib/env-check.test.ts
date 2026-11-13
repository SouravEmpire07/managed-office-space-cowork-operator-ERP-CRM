import { describe, expect, test } from 'vitest'
import { checkEnv } from './env-check'

const base = {
  NEXT_PUBLIC_SUPABASE_URL: 'https://x.supabase.co',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon',
  SUPABASE_SERVICE_ROLE_KEY: 'service',
}

describe('checkEnv', () => {
  test('a minimal dev config is clean', () => {
    expect(checkEnv({ ...base, NODE_ENV: 'development' })).toEqual({ errors: [], warnings: [] })
  })

  test('missing or blank required vars are errors', () => {
    const { errors } = checkEnv({ ...base, SUPABASE_SERVICE_ROLE_KEY: '  ', NEXT_PUBLIC_SUPABASE_URL: undefined })
    expect(errors.map((e) => e.split(' ')[0])).toEqual(['NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'])
  })

  test('production warns about every silently-degrading protection', () => {
    const { errors, warnings } = checkEnv({ ...base, NODE_ENV: 'production' })
    expect(errors).toEqual([])
    const names = warnings.map((w) => w.split(' ')[0])
    expect(names).toContain('TURNSTILE_SECRET_KEY')
    expect(names).toContain('ABUSE_HASH_SECRET')
    expect(names).toContain('CRON_SECRET')
  })

  test('half-configured CRM is flagged in any environment', () => {
    const { warnings } = checkEnv({ ...base, NODE_ENV: 'development', XBOT_SUPABASE_URL: 'https://crm' })
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toMatch(/only one is set/)
  })

  test('never echoes values', () => {
    const report = JSON.stringify(checkEnv({ ...base, SUPABASE_SERVICE_ROLE_KEY: 'super-secret-value', NODE_ENV: 'production' }))
    expect(report).not.toContain('super-secret-value')
  })
})
