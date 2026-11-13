import type { Stage } from './types';

/** Sales order. Only `agreement_signed` is contracted: it alone counts as revenue and occupancy. */
export const STAGES: readonly Stage[] = ['prospect', 'site_visit', 'loi', 'term_signed', 'agreement_signed'];

export const STAGE_LABEL: Record<Stage, string> = {
  prospect: 'Prospect',
  site_visit: 'Site visit done',
  loi: 'LOI done',
  term_signed: 'Term sheet signed',
  agreement_signed: 'Agreement signed',
};

export const isContracted = (stage: Stage): boolean => stage === 'agreement_signed';

export const isStage = (value: unknown): value is Stage =>
  typeof value === 'string' && (STAGES as readonly string[]).includes(value);
