import { capValid, floorStats } from './capacity';
import { floorCode } from './codes';
import { isIsoDate } from './dates';
import { STAGE_LABEL } from './stages';
import type { Billing, Snapshot, Stage } from './types';

/**
 * Excel import: header mapping, cell parsing and row validation. Ported verbatim from the
 * demo (`COLS`, `HMAP`, `parseDate`, `parseNum`, `validateImport`, `sampleRows`), plus
 * `parseSheet`, which turns a sheet's rows (array of arrays) into raw rows with their real
 * Excel row numbers. Messages keep the demo's wording; the sheet's columns are "Client ID" etc.
 */

export const COLS = [
  'Centre Code', 'Centre', 'Client ID', 'Client Name', 'Industry', 'Account Manager', 'Floor', 'WS Count',
  'Price/WS', 'Billing', 'Agreement Signed Date', 'Start Date', 'End Date', 'Lock-In Period (Months)',
  'Notice Period (Months)', 'Security Deposit', 'Broker', 'Broker Percentage',
];

type Field =
  | 'code' | 'centre' | 'alias' | 'name' | 'industry' | 'manager' | 'floor' | 'ws' | 'price' | 'billing'
  | 'signed' | 'start' | 'end' | 'lockin' | 'notice' | 'deposit' | 'broker' | 'brokerPct';

export type RawImportRow = Partial<Record<Field, unknown>> & { excel?: number };

const norm = (v: unknown) => String(v ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

const HMAP: Record<string, Field> = {
  accountmanager: 'manager', salesmanager: 'manager', accountsalesmanager: 'manager', centrecode: 'code',
  centre: 'centre', clientid: 'alias', clientname: 'name', industry: 'industry', floor: 'floor', wscount: 'ws',
  pricews: 'price', billing: 'billing', agreementsigneddate: 'signed', startdate: 'start', enddate: 'end',
  lockinperiodmonths: 'lockin', noticeperiodmonths: 'notice', securitydeposit: 'deposit', broker: 'broker',
  brokerpercentage: 'brokerPct',
};

const empty = (v: unknown) => v == null || (typeof v === 'string' && v.trim() === '');

/** Rows of a sheet → raw import rows. Header = first row with a "Centre Code" cell. */
export function parseSheet(aoa: unknown[][]): RawImportRow[] {
  const h = aoa.findIndex((row) => Array.isArray(row) && row.some((cell) => norm(cell) === 'centrecode'));
  if (h < 0) return [];
  const fields = aoa[h].map((cell) => HMAP[norm(cell)] as Field | undefined);
  const out: RawImportRow[] = [];
  for (let i = h + 1; i < aoa.length; i++) {
    const row = aoa[i] ?? [];
    if (row.every(empty)) continue;
    const r: RawImportRow = {};
    fields.forEach((field, c) => {
      if (field && !empty(row[c])) r[field] = row[c];
    });
    r.excel = i + 1;
    out.push(r);
  }
  return out;
}

/** Day-first dates (`dd-mm-yyyy`, `/` or `.`), ISO dates and Excel serial numbers. */
export function parseDate(v: unknown): string | null | 'bad' {
  if (v == null || v === '') return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? 'bad' : v.toISOString().slice(0, 10);
  if (typeof v === 'number') {
    const d = new Date(Math.round((v - 25569) * 864e5));
    return Number.isNaN(d.getTime()) ? 'bad' : d.toISOString().slice(0, 10);
  }
  const str = String(v).trim();
  const m = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (m) {
    const iso = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    // isIsoDate round-trips the date, so 31-02-2026 is 'bad' instead of rolling
    // over to March (which op_import_date would then silently skip at commit).
    return isIsoDate(iso) ? iso : 'bad';
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return isIsoDate(str) ? str : 'bad';
  return 'bad';
}

/** Numbers with `₹`, commas and spaces stripped. */
export function parseNum(v: unknown): number | null | 'bad' {
  if (v == null || v === '') return null;
  const n = Number(String(v).replace(/[₹,\s]/g, ''));
  return Number.isNaN(n) ? 'bad' : n;
}

export type ImportFinding = { sev: 'error' | 'warn' | 'info'; msg: string; fix: string };

export type ParsedImportRow = {
  buildingId: string | null;
  floorId: string | null;
  clientId: string | null;
  alias: string;
  name: string;
  industry: string | null;
  workstations: number | 'bad' | null;
  pricePerWs: number | null;
  billing: Billing;
  signedDate: string | null;
  startDate: string | null | 'bad';
  endDate: string | null;
  lockinMonths: number | null;
  noticeMonths: number | null;
  deposit: number | null;
  broker: string | null;
  brokerPct: number | null;
  manager: string | null;
};

export type ImportRow = {
  excel: number;
  raw: RawImportRow;
  status: 'ready' | 'warn' | 'error';
  findings: ImportFinding[];
  parsed: ParsedImportRow;
};

const numOrNull = (v: number | null | 'bad') => (typeof v === 'number' ? v : null);

export function validateImport(raw: RawImportRow[], stage: Stage, s: Snapshot): ImportRow[] {
  const out: ImportRow[] = [];
  const seen: Record<string, number> = {};
  const extra: Record<string, number> = {};
  raw.forEach((r, i) => {
    const F: ImportFinding[] = [];
    const add = (sev: ImportFinding['sev'], msg: string, fix: string) => F.push({ sev, msg, fix });
    const excel = r.excel ?? i + 2;

    const code = String(r.code || '').trim().toUpperCase();
    const b = s.buildings.find((x) => x.code === code);
    if (!code) add('error', 'Centre Code is empty.', 'Enter the building code, for example BLR01.');
    else if (!b) add('error', `Centre Code ${code} is not in your data.`, 'Add the building first, or correct the code.');

    const alias = String(r.alias || '').trim().toUpperCase();
    let cl = null as Snapshot['clients'][number] | null;
    if (!/^[A-Z0-9]{2,6}$/.test(alias)) add('error', `Client ID "${r.alias || ''}" must be 2–6 letters or digits.`, 'Use a short alias such as NWA.');
    else {
      cl = s.clients.find((x) => x.alias === alias) ?? null;
      if (!cl && !String(r.name || '').trim()) add('error', `Client ID ${alias} is new, so Client Name is required.`, 'Fill in Client Name for a new client.');
      else if (!cl) add('info', `New client ${r.name} (${alias}) will be created.`, '');
    }

    let f = null as Snapshot['floors'][number] | null;
    if (b) {
      const lab = String(r.floor || '').trim().toUpperCase();
      f = s.floors.find((x) => x.buildingId === b.id && String(x.label).toUpperCase() === lab) ?? null;
      if (!lab) add('error', 'Floor is empty.', 'Enter the floor label, for example 2 or G.');
      else if (!f) add('error', `Floor ${lab} does not exist in ${code}.`, 'Add the floor in Buildings first, or correct the label.');
      else if (!f.leasable) add('error', `Floor ${lab} in ${code} is not leasable.`, 'Choose a leasable floor.');
    }

    const ws = parseNum(r.ws);
    if (ws == null) add('error', 'WS Count is empty.', 'Enter the number of workstations.');
    else if (ws === 'bad' || ws <= 0 || !Number.isInteger(ws)) add('error', `WS Count "${r.ws}" is not a whole positive number.`, 'Enter digits only, for example 20.');

    const price = parseNum(r.price);
    if (price === 'bad') add('error', `Price/WS "${r.price}" is not a number.`, 'Enter the monthly price in rupees.');
    else if (price == null) add('warn', 'Price/WS is empty: revenue will show as not available, never ₹0.', 'Add the price when known.');

    const start = parseDate(r.start);
    const end = parseDate(r.end);
    const signed = parseDate(r.signed);
    if (!start) add('error', 'Start Date is empty.', 'Enter a date as dd-mm-yyyy.');
    else if (start === 'bad') add('error', `Start Date "${r.start}" is not a valid date.`, 'Use dd-mm-yyyy, day first.');
    if (end === 'bad') add('error', `End Date "${r.end}" is not a valid date.`, 'Use dd-mm-yyyy, day first.');
    else if (end && start && start !== 'bad' && end < start) add('error', 'End Date is before Start Date.', 'Swap or correct the dates.');
    if (signed === 'bad') add('error', `Agreement Signed Date "${r.signed}" is not a valid date.`, 'Use dd-mm-yyyy.');
    else if ((stage === 'agreement_signed' || stage === 'term_signed') && !signed) add('warn', `${STAGE_LABEL[stage]} stage but no signed date.`, 'Add the signed date.');
    else if (signed && start && start !== 'bad' && signed > start) add('warn', 'Signed after the start date.', 'Check the dates.');
    if (!r.lockin) add('warn', 'Lock-in period is empty.', 'Add lock-in months if the agreement has one.');

    const key = `${alias}|${code}|${String(r.floor).toUpperCase()}`;
    if (seen[key]) add('warn', `Same client and floor as Excel row ${seen[key]}: seats will be added together.`, 'Remove the duplicate row if this is a mistake.');
    else seen[key] = excel;

    if (f && typeof ws === 'number' && ws > 0 && start && start !== 'bad') {
      if (!capValid(f)) add('warn', 'This floor has no billable seats recorded, so availability cannot be checked.', 'Record the floor capacity.');
      else if (stage === 'agreement_signed') {
        const st = floorStats(s, f, start);
        const rentable = f.rentableSeats as number;
        const over = st.occ + st.com + (extra[f.id] || 0) + ws - rentable;
        if (over > 0) {
          const fc = floorCode(b ?? undefined, f);
          add('error', `Floor ${fc} would be over capacity by ${over} seats (${rentable} rentable).`, `Reduce seats to ${Math.max(0, ws - over)} or raise the floor capacity.`);
        } else if (!F.some((x) => x.sev === 'error')) {
          // Only rows that will actually be imported use up capacity — the commit
          // skips error rows, so counting them made later valid rows look full.
          extra[f.id] = (extra[f.id] || 0) + ws;
        }
      }
    }

    const status: ImportRow['status'] = F.some((x) => x.sev === 'error') ? 'error' : F.some((x) => x.sev === 'warn') ? 'warn' : 'ready';
    out.push({
      excel,
      raw: r,
      status,
      findings: F,
      parsed: {
        buildingId: b?.id ?? null,
        floorId: f?.id ?? null,
        clientId: cl?.id ?? null,
        alias,
        name: String(r.name || '').trim(),
        industry: String(r.industry || '').trim() || null,
        workstations: ws,
        pricePerWs: typeof price === 'number' ? price : null,
        billing: String(r.billing || 'monthly').toLowerCase().startsWith('q') ? 'quarterly' : 'monthly',
        signedDate: signed && signed !== 'bad' ? signed : null,
        startDate: start,
        endDate: end && end !== 'bad' ? end : null,
        lockinMonths: numOrNull(parseNum(r.lockin)),
        noticeMonths: numOrNull(parseNum(r.notice)),
        deposit: numOrNull(parseNum(r.deposit)),
        broker: r.broker ? String(r.broker) : null,
        brokerPct: numOrNull(parseNum(r.brokerPct)),
        manager: String(r.manager || '').trim() || null,
      },
    });
  });
  return out;
}

/** The demo's sample sheet (`sampleRows`), used by "Use sample sheet". */
export const SAMPLE_ROWS: RawImportRow[] = [
  { code: 'BLR02', centre: 'Koramangala Hub', alias: 'ZEN', name: 'Zenith Robotics', industry: 'Robotics', manager: 'Ananya Rao', floor: '2', ws: 30, price: 9100, billing: 'monthly', signed: '15-10-2026', start: '01-12-2026', end: '30-11-2029', lockin: 12, notice: 3, deposit: 546000 },
  { code: 'BLR02', centre: 'Koramangala Hub', alias: 'ZEN', name: 'Zenith Robotics', industry: 'Robotics', manager: 'Ananya Rao', floor: '1', ws: 10, price: 9100, billing: 'monthly', signed: '15-10-2026', start: '01-12-2026', end: '30-11-2029', lockin: 12, notice: 3, deposit: 546000 },
  { code: 'HYD01', centre: 'HiTech Tower', alias: 'NWA', name: '', industry: '', floor: '4', ws: 24, price: '', billing: 'monthly', signed: '02-11-2026', start: '01-01-2027', end: '31-12-2028', lockin: 12, notice: 3 },
  { code: 'HYD01', centre: 'HiTech Tower', alias: 'PLX', name: 'Polaris Exports', industry: 'Trade', floor: '2', ws: 60, price: 7900, billing: 'monthly', signed: '20-10-2026', start: '01-12-2026', end: '30-11-2028', lockin: 12, notice: 2 },
  { code: 'BLR01', centre: 'Indiranagar One', alias: 'QK', name: '', industry: '', floor: '4', ws: 20, price: 9000, billing: 'monthly', signed: '01-11-2026', start: '01-12-2026', end: '30-11-2027' },
  { code: 'BLR09', centre: '', alias: 'ARC', name: 'Arc Studio', industry: 'Architecture', floor: '1', ws: 12, price: 8800, billing: 'monthly', signed: '01-11-2026', start: '01-12-2026', end: '30-11-2027' },
  { code: 'PUN01', centre: 'Baner Works', alias: 'GRN', name: 'Greenline Energy', industry: 'Energy', floor: '2', ws: 'twenty', price: 7600, billing: 'monthly', signed: '01-11-2026', start: '01-12-2026', end: '30-11-2028' },
  { code: 'PUN01', centre: 'Baner Works', alias: 'BLU', name: 'Bluefin Capital', industry: 'Finance', floor: '1', ws: 16, price: 8100, billing: 'monthly', signed: '01-11-2026', start: '01-12-2027', end: '30-11-2026' },
  { code: 'BLR02', centre: 'Koramangala Hub', alias: 'HLX', name: 'Helix Bio', industry: 'Biotech', floor: '3', ws: 18, price: 8700, billing: 'monthly', signed: '25-10-2026', start: '01-12-2026', end: '30-11-2028', lockin: 12, notice: 3 },
];
