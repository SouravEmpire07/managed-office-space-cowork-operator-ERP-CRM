import { fdate } from './dates';
import { inr } from './format';
import type { Building } from './types';

/**
 * Reads building details out of the text of a lease summary or fact sheet. Ported from the
 * demo (`scanText`, `txtDate`, `amt`). Pure text in, suggestions out: nothing is saved
 * until the owner ticks a value and confirms.
 */

/** A building field a scan can fill. */
export type ScanField = keyof Pick<Building,
  | 'name' | 'code' | 'address' | 'city' | 'microMarket'
  | 'totalArea' | 'targetPrice' | 'parkingSlots' | 'parkingCost' | 'parkingRevenue'>;

/** `field` null = information only (e.g. a lock-in period with no start date to count from). */
export type ScanFinding = { field: ScanField | null; label: string; value: string | number; snippet: string };

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const pad = (n: string | number) => String(n).padStart(2, '0');

/** A written date (31/12/2026, 1st Jan 2026, January 1, 2026) as ISO, or null. */
export function textDate(input: string | null | undefined): string | null {
  if (!input) return null;
  const s = input.trim();
  let m = s.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/);
  if (m) return `${m[3]}-${pad(m[2])}-${pad(m[1])}`;
  m = s.match(/^(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})$/);
  if (m && MONTHS[m[2].slice(0, 3).toLowerCase()]) return `${m[3]}-${pad(MONTHS[m[2].slice(0, 3).toLowerCase()])}-${pad(m[1])}`;
  m = s.match(/^([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/);
  if (m && MONTHS[m[1].slice(0, 3).toLowerCase()]) return `${m[3]}-${pad(MONTHS[m[1].slice(0, 3).toLowerCase()])}-${pad(m[2])}`;
  return null;
}

const DATE_RE = '(\\d{1,2}[\\/\\-.]\\d{1,2}[\\/\\-.]\\d{4}|\\d{1,2}(?:st|nd|rd|th)?\\s+[A-Za-z]{3,9}\\.?,?\\s+\\d{4}|[A-Za-z]{3,9}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4})';
const MONEY_RE = '(?:₹|rs\\.?|inr)?\\s*([\\d,]+(?:\\.\\d+)?)\\s*(lakhs?|lacs?|crores?|cr\\b|l\\b)?';

/** "14,50,000" / "14.5 lakh" / "2 cr" as whole rupees. */
export function amount(n: string, unit?: string): number | null {
  let v = parseFloat(String(n).replace(/,/g, ''));
  if (Number.isNaN(v)) return null;
  const u = (unit || '').toLowerCase();
  if (/^(lakh|lac|l)/.test(u)) v *= 1e5;
  else if (/^(cr)/.test(u)) v *= 1e7;
  return Math.round(v);
}

const CITIES = ['Bengaluru', 'Bangalore', 'Hyderabad', 'Pune', 'Mumbai', 'Chennai', 'Gurugram', 'Gurgaon', 'Noida', 'Delhi', 'New Delhi', 'Kolkata', 'Ahmedabad', 'Kochi', 'Coimbatore', 'Jaipur', 'Chandigarh', 'Indore'];
const MICRO = ['Outer Ring Road', 'ORR', 'Indiranagar', 'Koramangala', 'Whitefield', 'HSR Layout', 'Bellandur', 'Electronic City', 'MG Road', 'CBD', 'Manyata', 'Hebbal', 'HITEC City', 'Madhapur', 'Gachibowli', 'Financial District', 'Baner', 'Hinjewadi', 'Kharadi', 'Viman Nagar', 'BKC', 'Bandra Kurla Complex', 'Andheri', 'Powai', 'Lower Parel', 'Thane', 'Cyber City', 'Golf Course Road', 'Sohna Road', 'Noida Sector 62', 'OMR', 'Guindy'];

export function scanText(text: string): ScanFinding[] {
  const T = text.replace(/ /g, ' ').replace(/[ \t]+/g, ' ');
  const out: ScanFinding[] = [];
  const snip = (i: number, len: number) => {
    const a = Math.max(0, i - 35);
    const b = Math.min(T.length, i + len + 35);
    return `${a ? '…' : ''}${T.slice(a, b).replace(/\s+/g, ' ').trim()}${b < T.length ? '…' : ''}`;
  };
  /** First pattern that matches and yields a value wins. `field` null = looked up but not offered. */
  function find<V extends string | number>(field: ScanField | null, label: string, patterns: string[], read: (m: RegExpExecArray) => V | null): V | null {
    for (const r of patterns) {
      const m = new RegExp(r, 'i').exec(T);
      if (!m) continue;
      const v = read(m);
      if (v != null && v !== '') {
        if (field) out.push({ field, label, value: v, snippet: snip(m.index, m[0].length) });
        return v;
      }
    }
    return null;
  }
  /** Like `find`, but OFFERED as information only (field null): shown to the owner, never written to the building. */
  function note<V extends string | number>(label: string, patterns: string[], read: (m: RegExpExecArray) => V | null): V | null {
    for (const r of patterns) {
      const m = new RegExp(r, 'i').exec(T);
      if (!m) continue;
      const v = read(m);
      if (v != null && v !== '') {
        out.push({ field: null, label, value: v, snippet: snip(m.index, m[0].length) });
        return v;
      }
    }
    return null;
  }
  const money = (m: RegExpExecArray) => amount(m[1], m[2]);
  const int = (m: RegExpExecArray) => { const v = parseInt(m[1].replace(/,/g, ''), 10); return Number.isNaN(v) ? null : v; };
  const str = (m: RegExpExecArray) => m[1].trim().replace(/[.;,]+$/, '');
  const word = (c: string) => new RegExp(`\\b${c.replace(/ /g, '\\s+')}\\b`, 'i');

  find('name', 'Building name', ['(?:building|property|project)\\s*name\\s*[:\\-]\\s*([^\\n,;]{3,60})', 'premises known as\\s+["“]?([^"”\\n,;]{3,60})'], str);
  find('code', 'Building code', ['building code\\s*[:\\-]\\s*([A-Za-z0-9]{2,10})'], (m) => m[1].toUpperCase());
  find('address', 'Address', ['(?:address|situated at|located at)\\s*[:\\-]?\\s*([^\\n]{10,140})'], str);

  const city = CITIES.find((c) => word(c).test(T));
  if (city) {
    out.push({ field: 'city', label: 'City', value: city === 'Bangalore' ? 'Bengaluru' : city === 'Gurgaon' ? 'Gurugram' : city, snippet: snip(T.search(word(city)), city.length) });
  }
  if (!find('microMarket', 'Micro-market', ['micro[\\s-]?market\\s*[:\\-]\\s*([^\\n,;]{2,40})'], str)) {
    const mm = MICRO.find((c) => word(c).test(T));
    if (mm) out.push({ field: 'microMarket', label: 'Micro-market', value: mm, snippet: snip(T.search(word(mm)), mm.length) });
  }

  note('Rent at lease start — add on the Landlord lease tab', [`(?:rent\\s+(?:at|during|upon|on)\\s+hand\\s*-?\\s*over|hand\\s*-?\\s*over\\s+rent|initial\\s+(?:monthly\\s+)?rent|rent\\s+at\\s+commencement|commencement\\s+rent)[^\\d₹]{0,40}${MONEY_RE}`], (m) => { const v = money(m); return v == null ? null : inr(v); });
  note('Current rent — add on the Landlord lease tab', [`(?:current|ongoing|present|revised)\\s+(?:monthly\\s+)?rent[^\\d₹]{0,60}${MONEY_RE}`, `monthly rent\\s+(?:of|is|:)?[^\\d₹]{0,15}${MONEY_RE}`], (m) => { const v = money(m); return v == null ? null : inr(v); });

  // Lease terms belong to the LANDLORD LEASE (one source of truth), not the building, so they are
  // offered as information pointing to the Landlord lease tab rather than as building fields.
  note('Lease start date — add on the Landlord lease tab', [`(?:commencement|handover|hand-over|rent commencement|effective)\\s+date[^\\d\\w]{0,15}${DATE_RE}`], (m) => { const d = textDate(m[1]); return d ? fdate(d) : null; });
  const m = /lock[\s-]?in(?:\s+period)?[^\d\n]{0,30}(\d{1,3})\s*months/i.exec(T);
  if (m) {
    const months = Number(m[1]);
    out.push({ field: null, label: 'Lock-in period — add on the Landlord lease tab', value: `${months} months`, snippet: snip(m.index, m[0].length) });
  } else {
    note('Lock-in ends on — check against the Landlord lease', [`lock[\\s-]?in[^\\n]{0,60}?(?:until|till|up to|ends? on|expir\\w*\\s+on)\\s*${DATE_RE}`], (m2) => { const d = textDate(m2[1]); return d ? fdate(d) : null; });
  }

  find('totalArea', 'Total leasable area (sq ft)', ['(?:super\\s+built[\\s-]?up|chargeable|leasable|total|carpet)\\s+area[^\\d]{0,40}([\\d,]+(?:\\.\\d+)?)\\s*(?:sq\\.?\\s*ft|sft|sq\\.?\\s*feet|square\\s+feet)', '([\\d,]{4,})\\s*(?:sq\\.?\\s*ft|sft|square\\s+feet)'], (m) => Math.round(parseFloat(m[1].replace(/,/g, ''))));
  note('Seats — enter billable seats per floor on the Floors tab', ['(?:total|capacity\\s+of|accommodate\\s+(?:a\\s+total\\s+of\\s+)?|seating\\s+capacity)[^\\d\\n]{0,25}([\\d,]+)\\s*(?:seats|workstations|work\\s*stations|desks)', '([\\d,]+)\\s*(?:seats|workstations|desks)'], int);
  find('targetPrice', 'Target price per seat', [`target\\s+(?:price|rate)(?:\\s+per\\s+(?:seat|workstation))?[^\\d₹]{0,25}${MONEY_RE}`], money);

  const slots = find('parkingSlots', 'Car parking slots', ['(\\d{1,4})\\s*(?:car\\s+parking|car\\s+parks|parking\\s+slots|parking\\s+spaces|covered\\s+parking)', '(?:car\\s+parking|parking)\\s*(?:slots|spaces)?\\s*[:\\-]\\s*(\\d{1,4})'], int);
  const pc = /parking[^\n]{0,60}?(?:payable|paid)\s+to\s+(?:the\s+)?(?:lessor|landlord|owner)[^\d₹]{0,25}(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d+)?)\s*(lakhs?|lacs?)?([^\n]{0,30})/i.exec(T);
  if (pc) {
    let v = amount(pc[1], pc[2]);
    let note = '';
    if (v != null && /per\s+(?:slot|car|park)/i.test(pc[3]) && slots) {
      note = ` (${inr(v)} per slot × ${slots} slots)`;
      v *= slots;
    }
    if (v != null) out.push({ field: 'parkingCost', label: 'Parking cost paid to landlord', value: v, snippet: snip(pc.index, pc[0].length) + note });
  }
  find('parkingRevenue', 'Parking revenue', [`(?:revenue|income)\\s+(?:from|generated\\s+from)\\s+(?:car\\s+)?parking[^\\d₹]{0,30}${MONEY_RE}`, `parking\\s+(?:revenue|income)[^\\d₹]{0,30}${MONEY_RE}`], money);
  return out;
}

/** The demo's sample lease summary: what a readable document looks like to the scanner. */
export const SAMPLE_DOC_TEXT = `BUILDING FACT SHEET AND LEASE SUMMARY
Building name: Skyline Business Park
Building code: BLR05
Address: Survey No. 42, Outer Ring Road, Bellandur, Bengaluru 560103
Micro-market: Outer Ring Road (ORR)

LEASE TERMS
Lessor: Phoenix Group. Lessee: Operator Workspaces Pvt Ltd.
Commencement date: 01/10/2024
Rent at handover: Rs. 14,50,000 per month
Current monthly rent (after first escalation): Rs. 15,22,500 per month. Rent escalates by 5% every 12 months.
Lock-in period: 36 months from the commencement date.

SPACE
Super built-up area: 62,500 sq ft across 5 floors, designed to accommodate a total of 640 workstations.
Average price per seat: Rs. 8,600 per month. Target price per seat: Rs. 9,000 per month.

CAR PARKING
60 car parking slots are allotted to the Lessee. Parking charges payable to the Lessor: Rs. 1,500 per slot per month.
Revenue from car parking: Rs. 1,20,000 per month (sub-let to clients).`;
