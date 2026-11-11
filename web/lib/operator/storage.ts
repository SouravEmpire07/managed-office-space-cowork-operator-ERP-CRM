/**
 * Storage rules for Workspace building documents.
 *
 * They live in the PRIVATE `documents` bucket under
 * `{companyId}/operator/buildings/{buildingId}/{file}`. The first path segment is the
 * tenant boundary. A browser only ever gets a 300-second signed URL from
 * /api/operator/docs/[id]; what a row stores is the bucket PATH, not a URL.
 */

export const DOCS_BUCKET = 'documents';

/** Content types accepted. The bucket's own `allowed_mime_types` is the second line of defence. */
export const DOCS_MIME = /^(application\/pdf|image\/(png|jpeg|webp))$/;

/** Mirrors `storage.buckets.file_size_limit`. */
export const DOCS_MAX_BYTES = 50 * 1024 * 1024;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

/** No traversal, no absolute paths, no characters outside the key alphabet. */
export function isSafePath(p: string): boolean {
  return (
    p.length > 0 &&
    p.length <= 256 &&
    !p.startsWith('/') &&
    !p.includes('..') &&
    !p.includes('//') &&
    !p.includes('\\') &&
    /^[A-Za-z0-9/._-]+$/.test(p)
  );
}

/** Lower-case extension from a file name, falling back to its MIME subtype. */
function extOf(file: { name: string; type: string }): string {
  const dot = file.name.lastIndexOf('.');
  const fromName = dot > -1 ? file.name.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, '') : '';
  if (fromName) return fromName === 'jpeg' ? 'jpg' : fromName.slice(0, 8);
  const sub = file.type.split('/')[1] ?? '';
  return sub.replace(/[^a-z0-9]/g, '').slice(0, 8) || 'bin';
}

/** A unique, safe object name for uploads that must NOT overwrite each other. */
export function uniqueName(file: { name: string; type: string }): string {
  const dot = file.name.lastIndexOf('.');
  const stem =
    (dot > -1 ? file.name.slice(0, dot) : file.name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'file';
  return `${Date.now()}-${stem}.${extOf(file)}`;
}
