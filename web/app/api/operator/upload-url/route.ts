import { type NextRequest, NextResponse } from 'next/server';
import { DOCS_BUCKET, DOCS_MIME, isSafePath, isUuid } from '@/lib/operator/storage';
import { createServerClient, createServiceClient } from '@/lib/operator/supabase/server';

/**
 * Mints a signed upload URL for a Workspace building document. The browser then PUTs
 * the file straight to Supabase — no file bytes pass through Next.
 *
 * Separate from /api/storage/upload-url on purpose: that route authorises against the
 * v1 `admins` table and v1 buckets; Workspace is authorised by `public.members`.
 *
 * Who may upload: an ACTIVE member. Where: only under
 * `{company}/operator/buildings/{building}/{file}`, and a company member only under their
 * own company id. Everything is checked against the CALLER's session. The op_documents
 * row (inserted first, under RLS) is what makes the file visible; an object with no row
 * is unreachable.
 *
 * POST { path, contentType }  →  { token, path }
 */
export const runtime = 'nodejs';

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(req: NextRequest) {
  const caller = await createServerClient();
  const { data: { user } } = await caller.auth.getUser();
  if (!user) return fail('Not signed in.', 401);

  const { data: me } = await caller
    .from('members').select('company_id, is_active').eq('id', user.id).maybeSingle();
  if (!me?.is_active) return fail('Not permitted.', 403);

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return fail('Malformed request.', 400);

  const path = String(body.path ?? '');
  const contentType = String(body.contentType ?? '');
  const [company, a, b, building, file, ...rest] = path.split('/');

  if (
    !isSafePath(path) || rest.length > 0 || !file ||
    !isUuid(company) || a !== 'operator' || b !== 'buildings' || !isUuid(building)
  ) {
    return fail('Invalid path.', 400);
  }
  if (!DOCS_MIME.test(contentType)) return fail('That file type is not accepted here.', 400);
  if (me.company_id !== null && me.company_id !== company) {
    return fail('You can only upload to your own company.', 403);
  }

  const { data, error } = await createServiceClient().storage
    .from(DOCS_BUCKET)
    .createSignedUploadUrl(path);
  if (error || !data) return fail('Could not prepare the upload.', 500);

  return NextResponse.json({ token: data.token, path: data.path });
}
