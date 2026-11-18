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

/** The company-admin sidebar's entries while inside Workspace. */
export const WORKSPACE_NAV: { href: string; label: string; group?: string }[] = [
  { href: routes.overview(), label: 'Overview' },
  { href: routes.buildings(), label: 'Buildings and floors' },
  { href: routes.clients(), label: 'Clients' },
  { href: routes.agreements(), label: 'Agreements' },
  { href: routes.finance(), label: 'Finance' },
  { href: routes.reports(), label: 'Reports and exports' },
  { href: routes.tracker(), label: 'Lease tracker', group: 'Tools' },
  { href: routes.import(), label: 'Excel import' },
  { href: routes.quality(), label: 'Data quality' },
  { href: routes.settings(), label: 'Storage and safety', group: 'System' },
  { href: routes.reqs(), label: 'Requirements map' },
];
