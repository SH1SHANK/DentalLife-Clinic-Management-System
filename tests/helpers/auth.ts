import type { AuthChangeEvent, Session } from "@supabase/supabase-js"
import { vi } from "vitest"
import { supabase } from "@/infrastructure/supabase/client"
import { makeSession } from "./fixtures"

export function observeSession() {
  if (!supabase) throw new Error("Supabase must be configured for tests")
  const subscriptions: {
    emit: (event: AuthChangeEvent, session: Session | null) => void
    unsubscribe: ReturnType<typeof vi.fn>
  }[] = []
  vi.spyOn(supabase.auth, "onAuthStateChange").mockImplementation((callback) => {
    const unsubscribe = vi.fn()
    subscriptions.push({ emit: callback, unsubscribe })
    return { data: { subscription: { id: "test", callback, unsubscribe } } }
  })
  return { subscriptions }
}

export function restoreSession(session: Session = makeSession()) {
  if (!supabase) throw new Error("Supabase must be configured for tests")
  vi.spyOn(supabase.auth, "onAuthStateChange").mockImplementation((callback) => {
    queueMicrotask(() => callback("INITIAL_SESSION", session))
    return { data: { subscription: { id: "test", callback, unsubscribe: vi.fn() } } }
  })
}

export function deferred() {
  let resolve!: () => void
  const promise = new Promise<void>((done) => { resolve = done })
  return { promise, resolve }
}
