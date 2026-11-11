import { isSafePath } from '@/lib/operator/storage';

/**
 * `{company}/operator/buildings/{building}/{one safe segment}`, nothing else. The document route
 * signs and removes this path with the service role, so it must lie inside the row's OWN building
 * folder whatever the column holds. Mirrors the op_documents_storage_path_scope CHECK.
 */
export function pathInScope(d: { company_id: string; building_id: string; storage_path: string }): boolean {
  const p = d.storage_path;
  const prefix = `${d.company_id}/operator/buildings/${d.building_id}/`;
  if (!isSafePath(p) || !p.startsWith(prefix)) return false;
  const rest = p.slice(prefix.length);
  return /^[A-Za-z0-9._-]+$/.test(rest) && rest !== '.' && rest !== '..' && !rest.includes('..');
}
