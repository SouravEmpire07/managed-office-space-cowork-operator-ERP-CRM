import { type NextRequest, NextResponse } from 'next/server';
import { pathInScope } from '@/lib/operator/docs-path';
import { DOCS_BUCKET, isUuid } from '@/lib/operator/storage';
import { createServerClient, createServiceClient } from '@/lib/operator/supabase/server';

/**
 * A Workspace building document in the PRIVATE `documents` bucket.
 *
 * `/api/*` is outside proxy.ts, so the caller's own member row is re-checked here. The document row is then read with the CALLER's session, so RLS
 * (member of the company, or staff) decides what exists; neither the company nor the path is
 * ever taken from the request. The service role is used only to sign / remove the object.
 *
 * GET    → 302 to a 300-second signed URL (Cache-Control: no-store)
 * DELETE → 204. RLS lets only owners and staff delete the row; the object is removed after,
 *          so the bucket needs no storage DELETE policy.
 */
export const runtime = 'nodejs';

const TTL_SECONDS = 300;
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

type Params = { params: Promise<{ id: string }> };

type Authorised =
  | { res: NextResponse }
  | { res?: undefined; db: Awaited<ReturnType<typeof createServerClient>>; doc: { id: string; storage_path: string } };

async function authorise(params: Params['params']): Promise<Authorised> {
  const { id } = await params;
  if (!isUuid(id)) return { res: fail('Not found.', 404) };

  const db = await createServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { res: fail('Not signed in.', 401) };

  const { data: me } = await db
    .from('members').select('is_active').eq('id', user.id).maybeSingle();
  if (!me?.is_active) return { res: fail('Not permitted.', 403) };

  const { data: doc } = await db
    .from('op_documents').select('id, company_id, building_id, storage_path').eq('id', id).maybeSingle();
  if (!doc) return { res: fail('Not found.', 404) };
  const d = doc as { id: string; company_id: string; building_id: string; storage_path: string };
  // The service role signs / removes this path, so it must lie inside THIS row's own building
  // folder, whatever the column holds (a forged path would otherwise reach another tenant's object).
  if (!pathInScope(d)) return { res: fail('Not found.', 404) };
  return { db, doc: { id: d.id, storage_path: d.storage_path } };
}

export async function GET(_req: NextRequest, { params }: Params) {
  const a = await authorise(params);
  if (a.res) return a.res;

  const { data, error } = await createServiceClient().storage
    .from(DOCS_BUCKET).createSignedUrl(a.doc.storage_path, TTL_SECONDS);
  if (error || !data?.signedUrl) return fail('Could not open that document.', 500);

  const res = NextResponse.redirect(data.signedUrl, 302);
  res.headers.set('Cache-Control', 'no-store');
  return res;
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  const a = await authorise(params);
  if (a.res) return a.res;

  const { data, error } = await a.db.from('op_documents').delete().eq('id', a.doc.id).select('id');
  if (error) return fail('Could not remove that document.', 500);
  // RLS filters a forbidden row out silently: 0 rows is "not allowed", never success.
  if (!data || data.length === 0) return fail('Only owners can remove documents.', 403);

  const { error: rmErr } = await createServiceClient().storage.from(DOCS_BUCKET).remove([a.doc.storage_path]);
  if (rmErr) console.error('op document object not removed', a.doc.storage_path, rmErr.message);
  return new NextResponse(null, { status: 204 });
}
