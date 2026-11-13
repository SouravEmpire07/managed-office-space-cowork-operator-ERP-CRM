// Next.js calls register() once per server instance at boot (Node and Edge).
// Used only to make missing configuration visible in the deployment logs — see
// lib/env-check.ts. It logs instead of throwing: a throw here would take down
// every request, including the public sites that may not need the missing key.
import { checkEnv } from '@/lib/env-check'

export function register() {
  const { errors, warnings } = checkEnv(process.env)
  for (const e of errors) console.error(`[config] MISSING required env var: ${e}`)
  for (const w of warnings) console.warn(`[config] missing env var: ${w}`)
}
