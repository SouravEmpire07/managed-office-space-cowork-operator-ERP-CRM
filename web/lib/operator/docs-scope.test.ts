import { beforeEach, describe, expect, test, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { pathInScope } from './docs-path';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const BLD1 = '33333333-3333-4333-8333-333333333333';
const BLD2 = '44444444-4444-4444-8444-444444444444';
const ID = '55555555-5555-4555-8555-555555555555';
const row = (storage_path: string) => ({ id: ID, company_id: A, building_id: BLD1, storage_path });

describe('pathInScope', () => {
  const ok = `${A}/operator/buildings/${BLD1}/1700000000-lease.pdf`;
  test('accepts one safe segment inside the row own building folder', () => {
    expect(pathInScope(row(ok))).toBe(true);
  });
  test.each([
    ['another company', `${B}/operator/buildings/${BLD1}/x.pdf`],
    ['another building of the same company', `${A}/operator/buildings/${BLD2}/x.pdf`],
    ['an extra segment', `${A}/operator/buildings/${BLD1}/sub/x.pdf`],
    ['traversal', `${A}/operator/buildings/${BLD1}/../../${B}/x.pdf`],
    ['dot dot as the file', `${A}/operator/buildings/${BLD1}/..`],
    ['dot as the file', `${A}/operator/buildings/${BLD1}/.`],
    ['dot dot inside a name', `${A}/operator/buildings/${BLD1}/a..b.pdf`],
    ['an empty file name', `${A}/operator/buildings/${BLD1}/`],
    ['unsafe characters', `${A}/operator/buildings/${BLD1}/a b.pdf`],
    ['a project path', `${A}/projects/${BLD1}/x.pdf`],
    ['an absolute path', `/${ok}`],
  ])('refuses %s', (_n, p) => {
    expect(pathInScope(row(p))).toBe(false);
  });
});

// Route level: a forged row (which the DB CHECK now also refuses) must never reach the service role.
const h = vi.hoisted(() => ({ doc: null as unknown, serviceUsed: 0, deleted: 0 }));

vi.mock('@/lib/operator/supabase/server', () => ({
  createServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: (t: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: t === 'members' ? { is_active: true } : h.doc }),
        }),
      }),
      delete: () => { h.deleted++; return { eq: () => ({ select: async () => ({ data: [{ id: ID }], error: null }) }) }; },
    }),
  }),
  createServiceClient: () => { h.serviceUsed++; return { storage: { from: () => ({ createSignedUrl: async () => ({ data: { signedUrl: 'http://x?token=t' } }), remove: async () => ({ error: null }) }) } }; },
}));

describe('document route refuses a forged storage_path', () => {
  beforeEach(() => { h.serviceUsed = 0; h.deleted = 0; });
  const req = (m: string) => new NextRequest(`http://localhost/api/operator/docs/${ID}`, { method: m });
  const ctx = { params: Promise.resolve({ id: ID }) };

  test.each([
    ['another company', `${B}/operator/buildings/${BLD1}/contract.pdf`],
    ['another building of the same company', `${A}/operator/buildings/${BLD2}/contract.pdf`],
  ])('GET and DELETE return 404 for a path in %s, with no signing and no delete', async (_n, p) => {
    const { GET, DELETE } = await import('@/app/api/operator/docs/[id]/route');
    h.doc = row(p);
    expect((await GET(req('GET'), ctx)).status).toBe(404);
    expect((await DELETE(req('DELETE'), ctx)).status).toBe(404);
    expect(h.serviceUsed).toBe(0);
    expect(h.deleted).toBe(0);
  });

  test('a path inside its own building folder is still served', async () => {
    const { GET } = await import('@/app/api/operator/docs/[id]/route');
    h.doc = row(`${A}/operator/buildings/${BLD1}/ok.pdf`);
    expect((await GET(req('GET'), ctx)).status).toBe(302);
  });
});
