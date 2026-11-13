'use client'

import { useEffect } from 'react'

// Last-resort boundary: only renders when the ROOT layout itself throws, so it
// replaces the whole document and must bring its own <html>/<body>. No fonts,
// CSS variables or globals.css are available here — keep it self-contained.
export default function GlobalError({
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
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 12,
          padding: 24,
          textAlign: 'center',
          background: '#fbfaf8',
          color: '#161310',
          fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
        }}
      >
        <h1 style={{ margin: 0, fontSize: 28, color: '#14341f' }}>Something went wrong</h1>
        <p style={{ margin: 0, maxWidth: 420, color: '#6b6b6b', lineHeight: 1.5 }}>
          The site couldn&apos;t load. Please try again in a moment.
        </p>
        <button
          type="button"
          onClick={reset}
          style={{
            marginTop: 12,
            padding: '12px 26px',
            background: '#14341f',
            color: '#fff',
            border: 0,
            borderRadius: 4,
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          Try again
        </button>
        {error.digest && <p style={{ fontSize: 11, color: '#9a9a9a' }}>Reference {error.digest}</p>}
      </body>
    </html>
  )
}
