'use client'

import { useRef, useState } from 'react'
import Turnstile from '@/components/forms/Turnstile'
import { getDeviceId } from '@/lib/device-id'

type State = 'FORM' | 'SUBMITTING' | 'DONE'

export default function LeadForm() {
  const [state, setState] = useState<State>('FORM')
  const [name, setName] = useState('')
  const [company, setCompany] = useState('')
  const [phone, setPhone] = useState('')
  const [city, setCity] = useState('')
  const [captchaToken, setCaptchaToken] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const deviceIdRef = useRef<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const digits = phone.replace(/\D/g, '')
    if (!name.trim()) { setError('Your name is missing.'); return }
    if (digits.length < 10) { setError('That phone number looks incomplete.'); return }

    setState('SUBMITTING')
    setError(null)
    if (!deviceIdRef.current) deviceIdRef.current = await getDeviceId()

    try {
      const res = await fetch('/api/saas/lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          company_name: company.trim() || undefined,
          phone: digits,
          city: city.trim() || undefined,
          device_id: deviceIdRef.current,
          captcha_token: captchaToken,
        }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        setError(
          data.error === 'rate_limited'
            ? 'We already have your request — we’ll be in touch.'
            : 'That didn’t go through. Try again in a moment.',
        )
        setState('FORM')
        return
      }
      setState('DONE')
    } catch {
      setError('That didn’t go through. Check your connection and try again.')
      setState('FORM')
    }
  }

  if (state === 'DONE') {
    return (
      <div className="mk-form-done">
        <h3>Got it.</h3>
        <p>We’ll call you within a day to collect your layout PDF.</p>
      </div>
    )
  }

  return (
    <form className="mk-form" onSubmit={submit} noValidate>
      <div className="mk-field">
        <label htmlFor="mk-name">Name</label>
        <input id="mk-name" type="text" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="mk-field">
        <label htmlFor="mk-company">Company</label>
        <input id="mk-company" type="text" autoComplete="organization" value={company} onChange={(e) => setCompany(e.target.value)} />
      </div>
      <div className="mk-field">
        <label htmlFor="mk-phone">Phone</label>
        <input id="mk-phone" type="tel" inputMode="numeric" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
      </div>
      <div className="mk-field">
        <label htmlFor="mk-city">City</label>
        <input id="mk-city" type="text" autoComplete="address-level2" value={city} onChange={(e) => setCity(e.target.value)} />
      </div>

      <Turnstile onToken={setCaptchaToken} />

      {error && <p className="mk-form-error">{error}</p>}

      <div className="mk-form-foot">
        <button type="submit" className="mk-btn mk-btn--paper" disabled={state === 'SUBMITTING'}>
          {state === 'SUBMITTING' ? 'Sending…' : 'Get my layout live'}
        </button>
        <span className="mk-form-note">No payment now. We call within a day.</span>
      </div>
    </form>
  )
}
