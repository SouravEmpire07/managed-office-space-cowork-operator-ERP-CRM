'use client';

import { useEffect, useState } from 'react';

const EVENT = 'op-toast';

/** Show a short confirmation at the bottom of the Workspace (after a save, import, …). */
export function toast(message: string) {
  window.dispatchEvent(new CustomEvent<string>(EVENT, { detail: message }));
}

/** Mounted once by the workspace layout, inside `.op-root` so it takes the theme. */
export default function Toaster() {
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const on = (e: Event) => {
      setMessage((e as CustomEvent<string>).detail);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setMessage(null), 2600);
    };
    window.addEventListener(EVENT, on);
    return () => { window.removeEventListener(EVENT, on); if (timer) clearTimeout(timer); };
  }, []);

  return <div aria-live="polite">{message && <div className="op-toast" role="status">{message}</div>}</div>;
}
