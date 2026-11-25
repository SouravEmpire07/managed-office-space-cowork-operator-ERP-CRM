import Link from 'next/link';

/**
 * Server-rendered tabs: each is a link carrying `?tab=` plus the current filters.
 * `scroll={false}`: the tabs sit below the fold on the building page, and a normal
 * navigation would scroll the page so the tab just clicked is off screen.
 */
export default function Tabs<T extends string>({ tabs, current, hrefFor }: {
  tabs: { id: T; label: string }[];
  current: T;
  hrefFor: (id: T) => string;
}) {
  return (
    <nav className="op-tabs" aria-label="Sections">
      {tabs.map((t) => (
        <Link key={t.id} href={hrefFor(t.id)} scroll={false} className="op-tab" aria-current={t.id === current ? 'page' : undefined}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
