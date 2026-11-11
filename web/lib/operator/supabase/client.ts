import { createBrowserClient as create } from '@supabase/ssr';
import type { Database } from '@/types/operator';

/**
 * Browser client for Workspace. Same project, same session cookie as the rest of the
 * admin, but on the `public` schema (the op_* tables), where `lib/supabase/client.ts`
 * is pinned to `archive`. RLS applies; the anon key is public by design.
 */
export function createBrowserClient() {
  return create<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );
}
