/**
 * Minimal in-memory stand-in for a supabase-js client, for route/proxy unit tests.
 *
 * Every `from(table)…` chain is recorded in `calls` (so tests can assert ORDER —
 * e.g. "the DB insert happened before the CRM push") and resolved by `respond`,
 * which picks the result from the table + operation. Only the builder methods
 * this codebase actually uses are implemented; anything else throws loudly so a
 * test never passes by accident against an unmodelled call.
 */

export type Op = 'select' | 'insert' | 'update' | 'delete' | 'upsert'

export interface Call {
  table: string
  op: Op
  payload?: unknown
  filters: [string, unknown][]
}

export interface Result {
  data?: unknown
  error?: { message: string } | null
  count?: number | null
}

export type Responder = (call: Call) => Result | undefined

export interface FakeClientOptions {
  respond?: Responder
  user?: { id: string; email?: string } | null
  calls?: Call[]
}

export function fakeSupabase(opts: FakeClientOptions = {}) {
  const calls = opts.calls ?? []
  const respond = opts.respond ?? (() => undefined)

  function builder(table: string) {
    const call: Call = { table, op: 'select', filters: [] }
    let recorded = false
    const record = () => {
      if (!recorded) {
        calls.push(call)
        recorded = true
      }
    }
    const resolve = (): Result => {
      record()
      const r = respond(call) ?? {}
      return { data: r.data ?? null, error: r.error ?? null, count: r.count ?? null }
    }
    const self: Record<string, unknown> = {
      select: () => self,
      insert: (payload: unknown) => ((call.op = 'insert'), (call.payload = payload), self),
      update: (payload: unknown) => ((call.op = 'update'), (call.payload = payload), self),
      upsert: (payload: unknown) => ((call.op = 'upsert'), (call.payload = payload), self),
      delete: () => ((call.op = 'delete'), self),
      eq: (col: string, val: unknown) => (call.filters.push([col, val]), self),
      in: (col: string, val: unknown) => (call.filters.push([col, val]), self),
      limit: () => self,
      order: () => self,
      maybeSingle: () => Promise.resolve(resolve()),
      single: () => Promise.resolve(resolve()),
      then: (onOk: (r: Result) => unknown, onErr?: (e: unknown) => unknown) =>
        Promise.resolve(resolve()).then(onOk, onErr),
    }
    return new Proxy(self, {
      get(target, prop) {
        if (prop in target) return target[prop as string]
        throw new Error(`fake-supabase: builder method "${String(prop)}" is not modelled`)
      },
    })
  }

  const signOut = { count: 0, lastOptions: undefined as unknown }
  return {
    calls,
    signOut,
    from: (table: string) => builder(table),
    auth: {
      getUser: async () => ({ data: { user: opts.user ?? null }, error: null }),
      signOut: async (options?: unknown) => {
        signOut.count++
        signOut.lastOptions = options
        return { error: null }
      },
      admin: { deleteUser: async () => ({ data: null, error: null }) },
    },
    storage: {
      from: () => ({
        list: async () => ({ data: [], error: null }),
        remove: async () => ({ data: [], error: null }),
        createSignedUploadUrl: async (path: string) => ({ data: { signedUrl: `https://signed/${path}` }, error: null }),
        getPublicUrl: (path: string) => ({ data: { publicUrl: `https://public/${path}` } }),
      }),
    },
  }
}

export type FakeSupabase = ReturnType<typeof fakeSupabase>
