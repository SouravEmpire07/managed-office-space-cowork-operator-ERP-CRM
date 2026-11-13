'use client'

import Link from 'next/link'
import { useEffect } from 'react'

// Admin error boundary (utility style, per CLAUDE.md: admin = performance over
// aesthetics). Unlike the public boundary it shows the message — the only
// people here are admins, and the message is what they need to report it.
export default function AdminError({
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
    <div className="p-8 max-w-xl">
      <h1 className="text-xl font-semibold text-gray-900 mb-1">This page didn&apos;t load</h1>
      <p className="text-sm text-gray-500 mb-4">Nothing was saved or changed. Try again first.</p>
      <p className="text-xs font-mono break-words rounded-md border border-red-200 bg-red-50 px-3 py-2 text-red-800">
        {error.message || 'No error message was reported.'}
        {error.digest && <span className="block mt-1 text-red-500">log reference {error.digest}</span>}
      </p>
      <div className="mt-5 flex gap-2">
        <button
          type="button"
          onClick={reset}
          className="py-2 px-4 bg-gray-900 text-white text-sm font-medium rounded-md hover:bg-gray-800"
        >
          Try again
        </button>
        <Link
          href="/admin"
          className="py-2 px-4 border border-gray-300 text-sm font-medium rounded-md text-gray-700 hover:bg-gray-50"
        >
          Admin home
        </Link>
      </div>
    </div>
  )
}
