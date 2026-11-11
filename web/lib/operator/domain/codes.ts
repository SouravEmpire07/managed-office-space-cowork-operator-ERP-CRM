import type { Building, DocCategory, Floor } from './types';

/** `BLR01` + floor `2` → `BLR01-F02`; letters stay as they are (`BLR01-FG`, `HYD01-FB`). Demo: `floorCode`. */
export function floorCode(building: Building | undefined, floor: Floor): string {
  const label = /^\d+$/.test(floor.label) ? floor.label.padStart(2, '0') : floor.label;
  return `${building ? building.code : '?'}-F${label}`;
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
