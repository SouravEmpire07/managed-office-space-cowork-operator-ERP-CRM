import Link from 'next/link';
import { PageHead, Section } from '@/components/operator/Page';
import { ACTIVITY_PAGE, listActivity } from '@/lib/operator/repo/activity';
import { routes } from '@/lib/operator/routes';
import { loadWorkspace } from '@/lib/operator/server';
import { runSelfChecks } from '@/lib/operator/services/checks';
import { createServerClient } from '@/lib/operator/supabase/server';

export const dynamic = 'force-dynamic';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const when = (iso: string) =>
  new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));

/** What the demo lists as a "switch-over checklist": here each step is already in place. */
const STORAGE_STEPS = [
  'Tables created from the data model (buildings, floors, clients, agreements, allocations, leases, costs, charges, audit)',
  'Row-level security on every table; the browser never holds the service key',
  'Every screen reads and writes through one data layer',
  'Every change is written to the audit log by the database',
];

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Storage and safety (demo: `P.settings`): where the data lives, how keys are kept, self-checks and the audit log. */
export default async function SettingsPage({ searchParams }: Props) {
  const ws = await loadWorkspace(searchParams);
  if (!ws) return null;
  const sp = await searchParams;
  const page = Math.max(0, Number(first(sp.page)) || 0);
  const checks = first(sp.checks) === '1' ? runSelfChecks(ws.snapshot, ws.filters.asOf) : null;
  const rows = await listActivity(await createServerClient(), ws.company.id, page);
  const host = (() => { try { return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').host; } catch { return null; } })();
  const pageHref = (n: number) => `${routes.settings()}${n > 0 ? `?page=${n}` : ''}#audit`;

  return (
    <div className="op-page">
      <PageHead title="Storage and safety" sub="Where the data lives, how credentials are kept, and how tests are kept away from production." />

      <div className="op-cols">
        <div className="op-panel">
          <h3>Data storage</h3>
          <ul className="op-list">
            <li>
              <span>
                <b className="font-medium">Supabase-managed PostgreSQL</b><br />
                <span className="op-muted op-small">Shared by everyone in your company. Each company sees only its own records.</span>
              </span>
              <span className="op-badge op-b-prod">In use</span>
            </li>
          </ul>
          <h3 className="mt-3.5">Storage checklist</h3>
          {STORAGE_STEPS.map((s) => (
            <div key={s} className="op-chk">
              <span className="op-chk-ic op-pass">✓</span>
              <span className="flex-1">{s}</span>
              <span className="op-badge op-b-ok">Done</span>
            </div>
          ))}
          <p className="op-note">Every screen reads and writes through one data layer (load, list, save, delete), so the screens never talk to the database directly.</p>
        </div>

        <div className="op-panel">
          <h3>Credentials</h3>
          <dl className="op-kv">
            <dt>Project URL</dt>
            <dd>{host ?? <span className="op-na">Not configured</span>}</dd>
            <dt>Public (anon) key</dt>
            <dd>•••••••••••• <span className="op-muted op-small">masked, read-only access under row-level security</span></dd>
            <dt>Service role key</dt>
            <dd><span className="op-badge op-b-acc">Server only</span> <span className="op-muted op-small">never sent to the browser, logs or exports</span></dd>
          </dl>
          <p className="op-note">Keys are kept in the hosting provider&apos;s secret settings and a git-ignored .env file, never in code. Rotate them from Supabase if exposed.</p>
          <h3 className="mt-4">Environment</h3>
          <p className="op-small m-0">
            <span className="op-badge op-b-prod">Production</span> You are working on live data. Edits, imports and deletes take effect immediately and are recorded in the audit log below.
          </p>
        </div>
      </div>

      <Section title="Self-checks">
        <div className="op-panel">
          <div className="op-head mb-0">
            <p className="op-small m-0">Runs the key rules against a throwaway copy in memory. Nothing is written to the database.</p>
            <Link href={`${routes.settings()}?checks=1`} className="ca-btn" scroll={false}>Run self-checks</Link>
          </div>
          {checks && (
            <div className="mt-2">
              {checks.map((c) => (
                <div key={c.name} className="op-chk">
                  <span className={`op-chk-ic ${c.pass ? 'op-pass' : 'op-fail'}`}>{c.pass ? '✓' : '✕'}</span>
                  <span><b className="font-medium">{c.name}</b><br /><span className="op-muted op-small">{c.detail}</span></span>
                </div>
              ))}
              <p className="op-small op-muted">{checks.filter((c) => c.pass).length} of {checks.length} passed, as of {ws.filters.asOf}</p>
            </div>
          )}
        </div>
      </Section>

      <section className="op-section" id="audit">
        <h2 className="ca-h2">Audit log</h2>
        <p className="op-small op-muted mb-2 mt-0">Every change, import and export, newest first.</p>
        <div className="op-table-wrap">
          <table className="op-table">
            <thead><tr><th>When</th><th>Environment</th><th>Who</th><th>What</th><th>Changed</th></tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={5} className="op-empty">No activity yet.</td></tr>}
              {rows.map((r, i) => (
                <tr key={i}>
                  <td>{when(r.at)}</td>
                  <td><span className="op-badge op-b-prod">Production</span></td>
                  <td>{r.who ?? <span className="op-na">System</span>}</td>
                  <td>{r.entity} {r.action}</td>
                  <td className="op-wrap op-muted">{r.changed.join(', ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="op-actions mt-4">
          {page > 0 && <Link className="ca-btn ca-btn-ghost ca-btn-sm" href={pageHref(page - 1)}>Newer</Link>}
          {rows.length === ACTIVITY_PAGE && <Link className="ca-btn ca-btn-ghost ca-btn-sm" href={pageHref(page + 1)}>Older</Link>}
        </div>
      </section>
    </div>
  );
}
