import type { Allocation, Building, Floor, Snapshot, Stage } from './types';

/** Small, pure lookups shared by the calculation modules. */

export const byId = <T extends { id: string }>(xs: readonly T[], id: string): T | undefined =>
  xs.find((x) => x.id === id);

/** The stage of the agreement an allocation belongs to (null if the agreement is missing). */
export function stageOf(s: Snapshot, al: Allocation): Stage | null {
  const a = byId(s.agreements, al.agreementId);
  return a ? a.stage : null;
}

export const floorsOf = (s: Snapshot, b: Building): Floor[] => s.floors.filter((f) => f.buildingId === b.id);

export const floorIdsOf = (s: Snapshot, b: Building): string[] => floorsOf(s, b).map((f) => f.id);
