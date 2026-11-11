import { createServerClient as createSSR } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import type { Database } from '@/types/operator';

/**
 * Auth-aware server client for Workspace: the `public` schema (op_* tables), reading
 * the same session cookie the v1 admin login writes. `lib/supabase/server.ts` is
 * pinned to `archive` and must stay that way, so Workspace has its own.
 */
export async function createServerClient() {
  const store = await cookies();
  return createSSR<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => store.getAll(),
        setAll(list) {
          try {
            list.forEach(({ name, value, options }) => store.set(name, value, options));
          } catch {
            // Server Component context — cookies are read-only here.
          }
        },
      },
    },
  );
}

/** Service role, server only. Used solely to sign and remove storage objects. */
export function createServiceClient() {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
}
