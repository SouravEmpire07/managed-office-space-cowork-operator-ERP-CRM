'use client'

import { useEffect } from 'react'

// Branded error boundary for every route under the root layout (public sites,
// booking, marketing). Without it a thrown render error shows Next's bare
// "Application error" screen. Mirrors app/not-found.tsx's inline-style look.
//
// The raw error message is deliberately NOT shown: on public pages it can carry
// query/internal details. The digest is safe — it only matches a server log line.
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <div
      role="alert"
      style={{
        minHeight: '100dvh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 12,
        padding: 24,
        textAlign: 'center',
        background: 'var(--surface, #fbfaf8)',
        color: 'var(--ink, #161310)',
      }}
    >
      <p
        style={{
          fontFamily: 'var(--font-display)',
          fontWeight: 800,
          fontSize: 'clamp(28px, 6vw, 44px)',
          margin: 0,
          color: 'var(--forest-deep, #14341f)',
        }}
      >
        Something went wrong
      </p>
      <p
        style={{
          fontFamily: 'var(--font-body)',
          fontSize: 15,
          fontWeight: 300,
          color: 'var(--n-500, #6b6b6b)',
          maxWidth: 420,
          margin: 0,
          lineHeight: 1.5,
        }}
      >
        This page couldn&apos;t load. Please try again — if it keeps happening, come back in a few
        minutes.
      </p>
      <div style={{ display: 'flex', gap: 10, marginTop: 14, flexWrap: 'wrap', justifyContent: 'center' }}>
        <button
          type="button"
          onClick={reset}
          style={{
            padding: '12px 26px',
            background: 'var(--forest-deep, #14341f)',
            color: '#fff',
            border: 0,
            borderRadius: 4,
            fontFamily: 'var(--font-display)',
            fontWeight: 700,
            fontSize: 15,
            textTransform: 'uppercase',
            letterSpacing: '0.04em',
            cursor: 'pointer',
          }}
        >
          Try again
        </button>
        {/* Plain <a>: a full navigation also recovers from a broken client bundle. */}
        <a
          href="/"
          style={{
            padding: '12px 26px',
            border: '1px solid var(--forest-deep, #14341f)',
            color: 'var(--forest-deep, #14341f)',
            borderRadius: 4,
            fontFamily: 'var(--font-display)',
            fontWeight: 700,
            fontSize: 15,
            textTransform: 'uppercase',
            letterSpacing: '0.04em',
            textDecoration: 'none',
          }}
        >
          Home
        </a>
      </div>
      {error.digest && (
        <p style={{ fontFamily: 'var(--font-body)', fontSize: 11, color: 'var(--n-400, #9a9a9a)', marginTop: 10 }}>
          Reference {error.digest}
        </p>
      )}
    </div>
  )
}
