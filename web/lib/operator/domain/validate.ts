import { capValid, floorStats } from './capacity';
import { floorCode } from './codes';
import { byId } from './lookup';
import { STAGE_LABEL } from './stages';
import type { Agreement, Allocation, Building, Client, ClientCharge, Floor, Lease, OperatingCost, Snapshot } from './types';

/**
 * Form validation, ported from the demo's `save` handlers. Used in the browser for
 * instant inline errors; the agreement rules are re-checked by `op_save_agreement`,
 * and the database constraints are the final backstop.
 *
 * Returns field → message. An empty object means valid. Keys are the form's field names
 * (and, for agreements, the same names the RPC returns in its error `detail`).
 */
export type FieldErrors = Record<string, string>;

export type AgreementInput = Omit<Agreement, 'id'>;
export type AllocationInput = Pick<Allocation, 'floorId' | 'workstations' | 'startDate' | 'endDate'>;

const blank = (v: unknown) => v == null || v === '';

function requireFields(o: Record<string, unknown>, keys: [string, string][], e: FieldErrors): void {
  for (const [field, errKey] of keys) if (blank(o[field])) e[errKey] = 'Required.';
}

const isFraction = (v: unknown) => typeof v === 'number' && !Number.isInteger(v);

/** Integer columns: a fraction would reach Postgres as a 22P02 and surface as a generic failure. */
function wholeNumbers(o: object, fields: [string, string, string][], e: FieldErrors): void {
  for (const [field, errKey, message] of fields) if (isFraction((o as Record<string, unknown>)[field])) e[errKey] = message;
}

function nonNegative(o: object, fields: [string, string][], e: FieldErrors): void {
  for (const [field, errKey] of fields) {
    const v = (o as Record<string, unknown>)[field];
    if (typeof v === 'number' && v < 0) e[errKey] = 'Cannot be negative.';
  }
}

/** Column limits: numeric(14,2), numeric(6,3) (capped at 100 like op_import_num), and int. Over these Postgres raises 22003. */
export const MAX_MONEY = 999_999_999_999.99;
export const MAX_PCT = 100;
export const MAX_INT = 2_147_483_647;

type Bound = 'money' | 'pct' | 'int';
const BOUND: Record<Bound, { max: number; message: string }> = {
  money: { max: MAX_MONEY, message: 'Too large. Use 999,999,999,999.99 or less.' },
  pct: { max: MAX_PCT, message: 'Cannot be more than 100.' },
  int: { max: MAX_INT, message: 'Too large. Use 2,147,483,647 or less.' },
};

/** One shared check for every validator: field -> key pairs per kind of column. Never overwrites an earlier message. */
export function withinBounds(o: object, spec: Partial<Record<Bound, [string, string][]>>, e: FieldErrors): void {
  for (const kind of Object.keys(spec) as Bound[]) {
    for (const [field, errKey] of spec[kind] ?? []) {
      const v = (o as Record<string, unknown>)[field];
      if (!e[errKey] && typeof v === 'number' && v > BOUND[kind].max) e[errKey] = BOUND[kind].message;
    }
  }
}

const overlaps = (x: { startDate: string; endDate: string | null }, start: string, end: string | null) =>
  (!x.endDate || x.endDate >= start) && (!end || x.startDate <= end);

export function validateAgreement(
  s: Snapshot, input: AgreementInput, rows: AllocationInput[], overrideReason: string, editingId: string | null,
): FieldErrors {
  const e: FieldErrors = {};
  requireFields(input as unknown as Record<string, unknown>, [
    ['clientId', 'client'], ['stage', 'stage'], ['startDate', 'start'], ['workstations', 'ws'],
  ], e);
  if (input.endDate && input.startDate && input.endDate < input.startDate) e.end = 'End date is before start date.';
  if (input.workstations != null && (input.workstations < 1 || !Number.isInteger(input.workstations))) e.ws = 'Whole number above 0.';
  if ((input.stage === 'agreement_signed' || input.stage === 'term_signed') && !input.signedDate) {
    e.signed = `${STAGE_LABEL[input.stage]} needs a signed date.`;
  }
  if (input.signedDate && input.startDate && input.signedDate > input.startDate) e.signed = 'Signed date is after the start date.';

  wholeNumbers(input, [['lockinMonths', 'lockin', 'Whole number of months.'], ['noticeMonths', 'notice', 'Whole number of months.']], e);
  withinBounds(input, {
    money: [['pricePerWs', 'price'], ['deposit', 'deposit']], pct: [['brokerPct', 'brokerPct'], ['escalationPct', 'escalation']],
    int: [['workstations', 'ws'], ['lockinMonths', 'lockin'], ['noticeMonths', 'notice']],
  }, e);

  const filled = rows.filter((r) => r.floorId || r.workstations);
  const used = filled.map((r) => ({ ...r, startDate: r.startDate || input.startDate }));
  for (const r of used) {
    if (r.floorId && isFraction(r.workstations)) { e.alloc = 'Each floor row needs a floor and a whole number of seats above 0.'; break; }
    if (!r.floorId || !r.workstations || r.workstations < 1) { e.alloc = 'Each floor row needs a floor and a seat count above 0.'; break; }
    if (r.startDate < input.startDate || (input.endDate && r.endDate && r.endDate > input.endDate)) {
      e.alloc = 'Floor dates must sit inside the agreement dates.'; break;
    }
  }
  if (!e.alloc && used.some((x) => x.workstations > MAX_INT)) e.alloc = 'Seat count is too large.';
  const seats = used.reduce((sum, r) => sum + (r.workstations || 0), 0);
  if (!e.alloc && input.workstations && seats > input.workstations) {
    e.alloc = `${seats} seats allocated but only ${input.workstations} contracted. Reduce seats or raise the contracted count.`;
  }

  if (!e.alloc && input.stage === 'agreement_signed') {
    // Deliberate fix vs the demo: this agreement's rows on the same floor are summed.
    const byFloor = new Map<string, AllocationInput[]>();
    for (const r of used) byFloor.set(r.floorId, [...(byFloor.get(r.floorId) ?? []), r]);
    const over: string[] = [];
    for (const [floorId, rs] of byFloor) {
      const f = byId(s.floors, floorId);
      if (!f || !capValid(f)) continue;
      const others = s.allocations.filter((x) => {
        if (x.floorId !== floorId || x.agreementId === editingId) return false;
        if (byId(s.agreements, x.agreementId)?.stage !== 'agreement_signed') return false;
        return rs.some((r) => overlaps(x, r.startDate, r.endDate));
      }).reduce((sum, x) => sum + x.workstations, 0);
      const mine = rs.reduce((sum, r) => sum + r.workstations, 0);
      const rentable = f.rentableSeats as number;
      if (others + mine > rentable) over.push(`${floorCode(byId(s.buildings, f.buildingId), f)} by ${others + mine - rentable}`);
    }
    if (over.length && !overrideReason.trim()) {
      e.override_reason = `Over rentable capacity on ${over.join(', ')}. Reduce seats, or give a reason to save anyway.`;
    }
  }
  return e;
}

const NUMERIC_BUILDING: (keyof Building)[] = [
  'handoverRent', 'currentRent', 'totalArea', 'totalSeats', 'avgPrice', 'targetPrice',
  'currentRevenue', 'parkingSlots', 'parkingCost', 'parkingRevenue',
];

export function validateBuilding(s: Snapshot, input: Partial<Building>, editingId: string | null): FieldErrors {
  const e: FieldErrors = {};
  requireFields(input, [['code', 'code'], ['name', 'name'], ['city', 'city']], e);
  const code = (input.code ?? '').toUpperCase();
  if (code && !/^[A-Z0-9]{2,10}$/.test(code)) e.code = 'Use 2–10 letters or digits.';
  else if (code && s.buildings.some((b) => b.code === code && b.id !== editingId)) e.code = 'Another building already uses this code.';
  for (const k of NUMERIC_BUILDING) {
    const v = input[k];
    if (typeof v === 'number' && v < 0) e[k] = 'Cannot be negative.';
  }
  if (input.totalSeats != null && !Number.isInteger(input.totalSeats)) e.totalSeats = 'Whole number of seats.';
  if (input.parkingSlots != null && !Number.isInteger(input.parkingSlots)) e.parkingSlots = 'Whole number of slots.';
  withinBounds(input, {
    money: ['handoverRent', 'currentRent', 'totalArea', 'avgPrice', 'targetPrice', 'currentRevenue', 'parkingCost', 'parkingRevenue'].map((k): [string, string] => [k, k]),
    int: [['totalSeats', 'totalSeats'], ['parkingSlots', 'parkingSlots']],
  }, e);
  return e;
}

/** Same pattern as the demo form and the op_floors CHECK. */
export const FLOOR_LABEL = /^(G|B|\d{1,2}|\d{1,2}B)$/;

export function validateFloor(s: Snapshot, input: Partial<Floor>, editingId: string | null, asOf: string): FieldErrors {
  const e: FieldErrors = {};
  requireFields(input, [['buildingId', 'building'], ['label', 'label'], ['level', 'level'], ['type', 'type']], e);
  const label = (input.label ?? '').toUpperCase();
  if (label && !FLOOR_LABEL.test(label)) e.label = 'Use a number, G or B.';
  else if (label && s.floors.some((f) => f.buildingId === input.buildingId && f.label.toUpperCase() === label && f.id !== editingId)) {
    e.label = 'This building already has that floor.';
  }
  const numeric: [keyof Floor, string][] = [
    ['totalSeats', 'total'], ['rentableSeats', 'rentable'], ['targetSeats', 'target'], ['chargeableArea', 'chargeable'], ['carpetArea', 'carpet'],
  ];
  for (const [k, errKey] of numeric) {
    const v = input[k];
    if (typeof v === 'number' && v < 0) e[errKey] = 'Cannot be negative.';
  }
  wholeNumbers(input, [
    ['level', 'level', 'Whole number.'], ['totalSeats', 'total', 'Whole number of seats.'],
    ['rentableSeats', 'rentable', 'Whole number of seats.'], ['targetSeats', 'target', 'Whole number of seats.'],
  ], e);
  withinBounds(input, {
    money: [['chargeableArea', 'chargeable'], ['carpetArea', 'carpet']],
    int: [['level', 'level'], ['totalSeats', 'total'], ['rentableSeats', 'rentable'], ['targetSeats', 'target']],
  }, e);
  if (!e.rentable && input.totalSeats != null && input.rentableSeats != null && input.rentableSeats > input.totalSeats) {
    e.rentable = 'Rental seats cannot be more than total seats.';
  }
  if (input.carpetArea != null && input.chargeableArea != null && input.carpetArea > input.chargeableArea) {
    e.carpet = 'Carpet area is usually smaller than chargeable area.';
  }
  const existing = editingId ? byId(s.floors, editingId) : undefined;
  if (!e.rentable && existing && input.rentableSeats != null) {
    const st = floorStats(s, { ...existing, ...input } as Floor, asOf);
    if (st.occ + st.com > input.rentableSeats) e.rentable = `Signed seats (${st.occ + st.com}) would exceed this capacity.`;
  }
  return e;
}

export function validateClient(s: Snapshot, input: Partial<Client>, editingId: string | null): FieldErrors {
  const e: FieldErrors = {};
  requireFields(input, [['name', 'name'], ['alias', 'alias']], e);
  const alias = (input.alias ?? '').toUpperCase();
  if (alias && !/^[A-Z0-9]{2,6}$/.test(alias)) e.alias = 'Use 2–6 letters or digits.';
  else if (alias && s.clients.some((c) => c.alias === alias && c.id !== editingId)) e.alias = 'Another client uses this alias.';
  return e;
}

export function validateLease(input: Partial<Lease>): FieldErrors {
  const e: FieldErrors = {};
  requireFields(input, [['landlord', 'landlord'], ['buildingId', 'building'], ['startDate', 'start']], e);
  if (input.endDate && input.startDate && input.endDate < input.startDate) e.end = 'End date is before start date.';
  nonNegative(input, [['rent', 'rent'], ['cam', 'cam'], ['escalationPct', 'escalation'], ['lockinMonths', 'lockin'], ['noticeMonths', 'notice']], e);
  wholeNumbers(input, [['lockinMonths', 'lockin', 'Whole number of months.'], ['noticeMonths', 'notice', 'Whole number of months.']], e);
  withinBounds(input, {
    money: [['rent', 'rent'], ['cam', 'cam']], pct: [['escalationPct', 'escalation']],
    int: [['lockinMonths', 'lockin'], ['noticeMonths', 'notice']],
  }, e);
  return e;
}

export function validateCost(input: Partial<OperatingCost>): FieldErrors {
  const e: FieldErrors = {};
  requireFields(input, [['buildingId', 'building'], ['category', 'category'], ['description', 'description'], ['amount', 'amount'], ['startDate', 'start']], e);
  if (input.endDate && input.startDate && input.endDate < input.startDate) e.end = 'End date is before start date.';
  nonNegative(input, [['amount', 'amount']], e);
  withinBounds(input, { money: [['amount', 'amount']] }, e);
  return e;
}

/** Charges check the amount and the dates; the floor and category are NOT NULL columns. */
export function validateCharge(input: Partial<ClientCharge>): FieldErrors {
  const e: FieldErrors = {};
  requireFields(input, [['floorId', 'floor'], ['category', 'category'], ['startDate', 'start']], e);
  if (input.endDate && input.startDate && input.endDate < input.startDate) e.end = 'End date is before start date.';
  nonNegative(input, [['amount', 'amount']], e);
  withinBounds(input, { money: [['amount', 'amount']] }, e);
  return e;
}
