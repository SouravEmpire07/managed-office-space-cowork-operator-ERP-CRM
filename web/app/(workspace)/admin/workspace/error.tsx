'use client';

import Link from 'next/link';
import { useEffect } from 'react';

/** A Workspace screen threw — almost always a query. Offer a retry; nothing was changed. */
export default function WorkspaceError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <div className="op-page">
      <h1 className="ca-title">That did not load</h1>
      <p className="op-sub">Nothing was changed. Try again first.</p>
      <p className="ca-num ca-well mt-5 break-words px-3 py-2.5 text-[12px]">
        {error.message || 'No message was reported.'}
        {error.digest && <span className="ca-micro mt-1.5 block">log reference {error.digest}</span>}
      </p>
      <div className="mt-6 flex flex-wrap gap-2.5">
        <button type="button" className="ca-btn" onClick={reset}>Try again</button>
        <Link href="/admin/workspace" className="ca-btn ca-btn-ghost">Workspace overview</Link>
      </div>
    </div>
  );
}
