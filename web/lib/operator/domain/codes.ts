import type { Building, DocCategory, Floor } from './types';

/** `BLR01` + floor `2` → `BLR01-F02`; letters stay as they are (`BLR01-FG`, `HYD01-FB`). Demo: `floorCode`. */
export function floorCode(building: Building | undefined, floor: Floor): string {
  const label = /^\d+$/.test(floor.label) ? floor.label.padStart(2, '0') : floor.label;
  return `${building ? building.code : '?'}-F${label}`;
}

/**
 * Order floor codes ("BLR001-F01") building first, then floor. The building part is compared
 * literally: with numeric collation "BLR001" and "BLR01" are the same number, so two buildings'
 * floors interleaved in pickers. Floors within a building sort numerically (F2 before F10).
 */
export function compareFloorCodes(a: string, b: string): number {
  const cut = (c: string) => { const i = c.indexOf('-'); return i === -1 ? [c, ''] : [c.slice(0, i), c.slice(i + 1)]; };
  const [ab, af] = cut(a);
  const [bb, bf] = cut(b);
  return ab.localeCompare(bb, 'en', { sensitivity: 'base' }) || af.localeCompare(bf, 'en', { numeric: true, sensitivity: 'base' });
}

/** Best guess at a document's category from its name (and optional text). Demo: `guessCategory`. */
export function guessCategory(fileName: string, text = ''): DocCategory {
  const t = `${fileName} ${text.slice(0, 400)}`.toLowerCase();
  if (/lease|rent agreement|leave and licen/.test(t)) return 'Lease agreement';
  if (/floor ?plan|layout/.test(t)) return 'Floor plan';
  if (/occupancy cert|\boc\b/.test(t)) return 'Occupancy certificate';
  if (/parking/.test(t)) return 'Parking agreement';
  if (/fact ?sheet|summary|brochure/.test(t)) return 'Fact sheet';
  if (/invoice|bill/.test(t)) return 'Invoice';
  return 'Other';
}

export const DOC_CATEGORIES: readonly DocCategory[] = [
  'Lease agreement', 'Fact sheet', 'Floor plan', 'Occupancy certificate',
  'Parking agreement', 'Invoice', 'Photo', 'Other',
];
