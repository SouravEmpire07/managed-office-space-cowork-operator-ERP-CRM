import { WORKSPACE_ROOT } from './nav';

/** Every Workspace URL in one place. Services use these for row links; pages and nav for navigation. */
export const routes = {
  overview: () => WORKSPACE_ROOT,
  buildings: () => `${WORKSPACE_ROOT}/buildings`,
  building: (id: string, tab?: string) => `${WORKSPACE_ROOT}/buildings/${id}${tab ? `?tab=${tab}` : ''}`,
  clients: () => `${WORKSPACE_ROOT}/clients`,
  client: (id: string) => `${WORKSPACE_ROOT}/clients/${id}`,
  agreements: () => `${WORKSPACE_ROOT}/agreements`,
  agreement: (id: string) => `${WORKSPACE_ROOT}/agreements/${id}`,
  finance: (tab?: string) => `${WORKSPACE_ROOT}/finance${tab ? `?tab=${tab}` : ''}`,
  reports: (tab?: string) => `${WORKSPACE_ROOT}/reports${tab ? `?tab=${tab}` : ''}`,
  tracker: () => `${WORKSPACE_ROOT}/tracker`,
  import: () => `${WORKSPACE_ROOT}/import`,
  quality: () => `${WORKSPACE_ROOT}/quality`,
  settings: () => `${WORKSPACE_ROOT}/settings`,
  reqs: () => `${WORKSPACE_ROOT}/reqs`,
} as const;

/**
 * The company-admin sidebar's entries while inside Workspace (the demo's information
 * architecture). `note` is the requirement reference shown under the label.
 */
export const WORKSPACE_NAV: { href: string; label: string; group?: string; note?: string }[] = [
  { href: routes.overview(), label: 'Overview', note: 'REQ 01 · 06 · 07' },
  { href: routes.buildings(), label: 'Buildings and floors', note: 'REQ 01 · 02' },
  { href: routes.clients(), label: 'Clients', note: 'REQ 03' },
  { href: routes.agreements(), label: 'Agreements', note: 'REQ 04 · 05 · 06' },
  { href: routes.finance(), label: 'Finance', note: 'REQ 09 · 10' },
  { href: routes.reports(), label: 'Reports and exports', note: 'REQ 09 · 10' },
  { href: routes.tracker(), label: 'Lease tracker', group: 'Tools', note: 'Extra' },
  { href: routes.import(), label: 'Excel import', note: 'REQ 08' },
  { href: routes.quality(), label: 'Data quality', note: 'REQ 07' },
  { href: routes.settings(), label: 'Storage and safety', group: 'System', note: 'REQ 11 · 12' },
  { href: routes.reqs(), label: 'Requirements map' },
];
