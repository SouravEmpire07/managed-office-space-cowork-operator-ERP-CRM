/**
 * The only translation applied when comparing the port with the demo's golden output:
 * the demo stores "Agreement signed" as `signed`; the port stores `agreement_signed`.
 * Applied ONLY to cell values in columns headed exactly "Stage" — never to other columns
 * (the agreements table also has a "Signed" DATE column), headers, findings or messages.
 */
export type GoldenTable = {
  id: string;
  headers: string[];
  rows: (string | number)[][];
  foot: (string | number)[] | null;
};

/** Demo stage code/label → the port's. The demo labels term_signed "Signed"; the port says "Signed". */
const STAGE_FIX: Record<string, string> = { signed: 'agreement_signed', Signed: 'Term sheet signed' };

export function normaliseGoldenTable(t: GoldenTable): GoldenTable {
  const stageCols = t.headers.map((h, i) => (h === 'Stage' ? i : -1)).filter((i) => i >= 0);
  if (!stageCols.length) return t;
  const fix = (row: (string | number)[]) =>
    row.map((v, i) => (stageCols.includes(i) && typeof v === 'string' && v in STAGE_FIX ? STAGE_FIX[v] : v));
  return { ...t, rows: t.rows.map(fix), foot: t.foot ? fix(t.foot) : null };
}
