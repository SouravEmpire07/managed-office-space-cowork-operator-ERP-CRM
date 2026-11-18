import Link from 'next/link';
import { PageHead, Section } from '@/components/operator/Page';
import { routes } from '@/lib/operator/routes';
import { workspaceScope } from '@/lib/operator/server';

export const dynamic = 'force-dynamic';

/** [id, requirement, where and how, link] — the demo's `P.reqs`, reworded where the product differs from the demo. */
const REQS: [string, string, string, string][] = [
  ['REQ-01', 'View and manage portfolio and building records', 'Overview, Buildings: add, edit and delete buildings; portfolio totals', routes.overview()],
  ['REQ-02', 'Floors with code, type, level, leasable status, areas and capacity', 'Building page: floor stack and floors table; floor form has label, level, type, leasable, total/rentable/target capacity, chargeable and carpet area; code generated', routes.buildings()],
  ['REQ-03', 'Client records and their building/floor relationships', 'Clients dashboard with account / sales manager, current vs target revenue by client and by manager; client page with revenue vs target by location and "Where they sit"; Clients tab on each building', routes.clients()],
  ['REQ-04', 'Agreement dates, workstation counts, pricing, commercial terms', 'Agreement form and page: signed/start/end, workstations, price, billing, lock-in, notice, deposit, escalation, broker', routes.agreements()],
  ['REQ-05', 'Allocations across floors/buildings without double-counting', 'Agreement page "Value counted once"; an agreement can place seats in several buildings and a partly allocated one shows "not attributed"; self-check', routes.agreements()],
  ['REQ-06', 'Occupied vs future committed vs pipeline', 'Five stages (Prospect, Site visit done, LOI done, Term sheet signed, Agreement signed); only Agreement signed is contracted. Colour legend everywhere; stage filter; Committed and pipeline report; self-checks', routes.overview()],
  ['REQ-07', 'Occupancy only where valid rentable capacity exists', 'A floor with no capacity is shown dashed and "not available", and is excluded from totals; Data quality page', routes.quality()],
  ['REQ-08', 'Excel import with preview and row-level findings', 'Excel import: upload .xlsx/.csv or the sample sheet; ready/warning/error per Excel row with fixes; confirm step', routes.import()],
  ['REQ-09', 'Revenue, landlord costs, operating costs, contribution where available', 'Reports → Building financials; a building with missing rent or costs shows not available with the reason', routes.reports()],
  ['REQ-10', 'Filters and PDF/Excel exports consistent with display', 'Top filter bar drives every screen; each table exports its displayed rows and totals with filters written in the file; self-check', routes.reports()],
  ['REQ-11', 'Supabase PostgreSQL after integration is verified', 'Storage and safety: storage status, storage checklist, one data layer', routes.settings()],
  ['REQ-12', 'Credentials protected; tests cannot mutate production', 'Masked keys, server-only service key; self-checks run on an in-memory copy; audit log', routes.settings()],
];

const EXTRAS: [string, string][] = [
  ['Finance dashboard', 'Revenue against target, revenue mix, cost breakdown, profit and loss, unit economics with break-even occupancy, deposits and brokerage, and a 12-month forecast with escalations'],
  ['Building profile', 'Rent at handover and now, lock-in status, area, seats, average and target price per seat, target revenue, current revenue and car parking, on the Add building form and each building page'],
  ['Building documents', 'Attach lease deeds, fact sheets, floor plans or photos to a building; scanning reads PDF, Word, text and images (OCR) and suggests form values you approve one by one'],
  ['Lease tracker', 'Lock-ins, notice deadlines, escalations, starts and ends for clients and landlords'],
  ['Data quality', 'Every gap that blocks a figure, with a link to fix it'],
  ['As-of date', 'See the portfolio on any past or future date'],
  ['Over-capacity guard', "Saving seats above a floor's capacity needs a written reason"],
  ['Audit log', 'Who changed what, with the fields that changed'],
  ['Dark mode, keyboard and mobile', 'Readable in both themes; works on small screens'],
];

/** Requirements map (demo: `P.reqs`): where each functional requirement lives. Static. */
export default async function RequirementsPage() {
  if (!(await workspaceScope())) return null;
  return (
    <div className="op-page">
      <PageHead title="Requirements map" sub="Where each of the 12 functional requirements lives in this product, plus the extras." />
      <div className="op-table-wrap">
        <table className="op-table">
          <thead><tr><th>ID</th><th>Requirement</th><th>Where and how</th><th /></tr></thead>
          <tbody>
            {REQS.map(([id, req, where, href]) => (
              <tr key={id}>
                <td className="font-medium">{id}</td>
                <td className="op-wrap">{req}</td>
                <td className="op-wrap">{where}</td>
                <td><Link className="ca-btn ca-btn-ghost ca-btn-sm" href={href}>Open</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Section title="Extras">
        <div className="op-table-wrap">
          <table className="op-table">
            <tbody>
              {EXTRAS.map(([name, what]) => (
                <tr key={name}><td className="font-medium">{name}</td><td className="op-wrap">{what}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
    </div>
  );
}
