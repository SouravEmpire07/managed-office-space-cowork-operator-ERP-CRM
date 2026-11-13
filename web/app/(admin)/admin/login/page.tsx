'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@supabase/supabase-js'
import { createBrowserClient } from '@/lib/supabase/client'
import { V1_SCHEMA } from '@/lib/supabase/schema'
import { adminHostForSlug, adminScopeFromHost } from '@/lib/tenant'
import type { Database } from '@/types/database'

type Step = 'credentials' | 'otp'

export default function AdminLoginPage() {
  const router = useRouter()
  const [step, setStep] = useState<Step>('credentials')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  // Super-user accounts (admins.otp_bypass = true) skip the real email OTP:
  // the OTP screen is shown as a placeholder and any input logs them in. Every
  // other admin (otp_bypass = false, the default for newly created accounts) must
  // enter the genuine 6-digit code emailed by Supabase.
  const [bypassOtp, setBypassOtp] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  // Set when we arrived here because the admin signed in on another admin host
  // (?relocated=1): the company whose admin host this is, for the notice.
  const [relocatedTo, setRelocatedTo] = useState<string | null>(null)

  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has('relocated')) return
    const scope = adminScopeFromHost(window.location.host)
    setRelocatedTo(scope?.type === 'tenant' ? scope.slug : 'this company')
  }, [])

  // Step 1: validate the password WITHOUT establishing a browser session, look up
  // whether this admin bypasses OTP, then (for normal admins) email a 6-digit code.
  // The real (cookie) session is only created in step 2, so the OTP is a genuine
  // gate rather than a screen a password-holder could navigate straight past.
  async function handleCredentials(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)

    // Ephemeral, non-persisting client: signs in to check the password but never
    // writes auth cookies. Whatever session it mints lives only in memory.
    // Same `archive` schema as every other client in the app (lib/supabase/schema.ts):
    // the default `public` schema has no `admins` table, so the lookups below
    // would silently return nothing and every admin would be forced through OTP.
    const ephemeral = createClient<Database>(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { db: { schema: V1_SCHEMA }, auth: { persistSession: false, autoRefreshToken: false } }
    )

    const { data: signIn, error: pwError } = await ephemeral.auth.signInWithPassword({
      email,
      password,
    })
    if (pwError || !signIn.user) {
      setError('Invalid email or password.')
      setLoading(false)
      return
    }

    // Read this admin's own row (RLS: admins_self_select) to learn the OTP-bypass
    // flag and which company (if any) they manage.
    const { data: adminRow } = await ephemeral
      .from('admins')
      .select('otp_bypass, company_id')
      .eq('id', signIn.user.id)
      .eq('is_active', true)
      .maybeSingle()

    if (!adminRow) {
      // Valid credentials but not an active admin: proxy.ts would bounce every
      // admin page back here anyway, so say so instead of looping silently.
      await ephemeral.auth.signOut()
      setError('This account is not an active admin.')
      setLoading(false)
      return
    }

    // A company admin must sign in on THEIR company's admin host. The session
    // cookie is host-only, so if we minted it here and let proxy.ts redirect
    // them afterwards they would arrive at the right host signed out (and be
    // shown this form again). Relocate now, before any session exists.
    if (adminRow.company_id !== null) {
      const { data: ownCompany } = await ephemeral
        .from('companies')
        .select('slug')
        .eq('id', adminRow.company_id)
        .maybeSingle()
      const ownSlug = ownCompany?.slug
      const scope = adminScopeFromHost(window.location.host)
      const onWrongHost =
        !!scope &&
        (scope.type === 'platform' || (scope.type === 'tenant' && scope.slug !== ownSlug))
      if (onWrongHost && ownSlug) {
        await ephemeral.auth.signOut()
        const target = adminHostForSlug(ownSlug, window.location.host)
        // Cross-HOST navigation (different admin subdomain), so router.push can't do it.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.assign(`${window.location.protocol}//${target}/admin/login?relocated=1`)
        return // keep `loading` on while the browser navigates away
      }
    }

    const canBypass = adminRow.otp_bypass === true
    setBypassOtp(canBypass)

    await ephemeral.auth.signOut()

    if (canBypass) {
      // Super-user: no code is sent; the OTP screen is a placeholder.
      setLoading(false)
      setStep('otp')
      return
    }

    // Normal admin: send the email OTP. shouldCreateUser:false keeps public signups
    // disabled — only existing admin accounts ever receive a code.
    const supabase = createBrowserClient()
    const { error: otpError } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false },
    })
    if (otpError) {
      setError(otpError.message)
      setLoading(false)
      return
    }

    setLoading(false)
    setStep('otp')
  }

  // Step 2: establish the real session.
  // - Super-user (bypass): the code is ignored — we just sign in with the password.
  // - Normal admin: the 6-digit email code is verified.
  async function handleOtp(e: React.FormEvent) {
    e.preventDefault()
    if (!bypassOtp && code.length !== 6) return
    setError(null)
    setLoading(true)

    const supabase = createBrowserClient()

    if (bypassOtp) {
      const { error: pwError } = await supabase.auth.signInWithPassword({ email, password })
      if (pwError) {
        setError('Invalid email or password.')
        setLoading(false)
        return
      }
    } else {
      const { error: verifyError } = await supabase.auth.verifyOtp({
        email,
        token: code,
        type: 'email',
      })
      if (verifyError) {
        setError('Incorrect or expired code. Please try again.')
        setCode('')
        setLoading(false)
        return
      }
    }

    router.push('/admin/projects')
    router.refresh()
  }

  async function handleResend() {
    setError(null)
    setLoading(true)
    const supabase = createBrowserClient()
    const { error: otpError } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false },
    })
    setLoading(false)
    if (otpError) setError(otpError.message)
  }

  function backToCredentials() {
    setStep('credentials')
    setCode('')
    setError(null)
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <div className="w-full max-w-sm">
        <div className="bg-white rounded-lg border border-gray-200 shadow-sm p-8">
          {step === 'credentials' ? (
            <>
              <h1 className="text-xl font-semibold text-gray-900 mb-1">Admin Login</h1>
              <p className="text-sm text-gray-400 mb-6">Admin Dashboard</p>

              {relocatedTo && (
                <p className="mb-4 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  Your account manages <span className="font-medium">{relocatedTo}</span>, so
                  sign-in moved to its admin address. Please enter your credentials again here.
                </p>
              )}

              <form onSubmit={handleCredentials} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Email
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    autoComplete="email"
                    className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Password
                  </label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    autoComplete="current-password"
                    className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent"
                  />
                </div>

                {error && <p className="text-sm text-red-600">{error}</p>}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2 px-4 bg-gray-900 text-white text-sm font-medium rounded-md hover:bg-gray-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  {loading ? 'Checking…' : 'Continue'}
                </button>
              </form>

              <div className="mt-4 text-center">
                <Link
                  href="/admin/forgot-password"
                  className="text-xs text-gray-400 hover:text-gray-700 underline transition-colors"
                >
                  Forgot password?
                </Link>
              </div>
            </>
          ) : (
            <>
              <h1 className="text-xl font-semibold text-gray-900 mb-1">Enter verification code</h1>
              <p className="text-sm text-gray-400 mb-6">
                {bypassOtp
                  ? 'Enter any code to continue.'
                  : <>We sent a 6-digit code to <span className="text-gray-600">{email}</span>.</>}
              </p>

              <form onSubmit={handleOtp} className="space-y-4">
                <input
                  type="text"
                  inputMode="numeric"
                  autoFocus
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="w-full px-3 py-2 border border-gray-300 rounded-md text-center text-lg tracking-[0.4em] font-mono focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent"
                />

                {error && <p className="text-sm text-red-600">{error}</p>}

                <button
                  type="submit"
                  disabled={loading || (!bypassOtp && code.length !== 6)}
                  className="w-full py-2 px-4 bg-gray-900 text-white text-sm font-medium rounded-md hover:bg-gray-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  {loading ? 'Verifying…' : 'Verify'}
                </button>
              </form>

              <div className="mt-4 flex items-center justify-between text-xs">
                <button
                  onClick={backToCredentials}
                  className="text-gray-400 hover:text-gray-700 underline transition-colors"
                >
                  Back
                </button>
                {!bypassOtp && (
                  <button
                    onClick={handleResend}
                    disabled={loading}
                    className="text-gray-400 hover:text-gray-700 underline transition-colors disabled:opacity-50"
                  >
                    Resend code
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
