import Link from 'next/link';
import type { ReactNode } from 'react';

/** Page title row: optional back link, a noun title, one short line at most, actions on the right. */
export function PageHead({ title, sub, back, actions }: {
  title: ReactNode;
  sub?: ReactNode;
  back?: { href: string; label: string };
  actions?: ReactNode;
}) {
  return (
    <>
      {back && <Link href={back.href} className="op-back">← {back.label}</Link>}
      <div className="op-head mt-1">
        <div>
          <h1 className="ca-title">{title}</h1>
          {sub && <p className="op-sub">{sub}</p>}
        </div>
        {actions && <div className="op-actions">{actions}</div>}
      </div>
    </>
  );
}

export function Section({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="op-section">
      {title && <h2 className="ca-h2">{title}</h2>}
      {children}
    </section>
  );
}
