import { render } from "@testing-library/react"
import { afterEach, describe, expect, test, vi } from "vitest"
import { QueryProvider } from "@/app/QueryProvider"
import { AuthContext } from "@/features/auth/providers/auth-context"
import type { AuthState } from "@/features/auth/api/types"
import { getAppQueryClient } from "@/shared/lib/query-client"
import {
  _resetCriticalOperationsForTests,
  beginCriticalOperation,
} from "@/shared/lib/critical-operations"

const KEY = ["patients", "clinic-1", "user-a", "staff", "list", "", 20]

function readyState(userId: string, role: "staff" | "admin"): AuthState {
  return {
    status: "ready",
    userId,
    access: {
      role,
      fullName: "Test User",
      email: "user@dentallife.test",
      designation: "Dentist",
    },
  }
}

function ctxForState(state: AuthState) {
  return (
    <AuthContext.Provider
      value={{
        state,
        signOut: vi.fn(async () => {}),
        refreshAccess: vi.fn(async () => {}),
        completeRecovery: vi.fn(async () => {}),
      }}
    >
      <QueryProvider>
        <div>app</div>
      </QueryProvider>
    </AuthContext.Provider>
  )
}

function renderWithState(state: AuthState) {
  const value = {
    state,
    signOut: vi.fn(async () => {}),
    refreshAccess: vi.fn(async () => {}),
    completeRecovery: vi.fn(async () => {}),
  }
  return render(
    <AuthContext.Provider value={value}>
      <QueryProvider>
        <div>app</div>
      </QueryProvider>
    </AuthContext.Provider>,
  )
}

describe("auth query-cache fence (Phase 11.8 §4)", () => {
  afterEach(() => {
    getAppQueryClient().clear()
    _resetCriticalOperationsForTests()
    vi.restoreAllMocks()
  })

  test("routine re-renders with the same identity keep cached server state", () => {
    const client = getAppQueryClient()
    client.setQueryData(KEY, [{ id: "p-1" }])
    const { rerender } = renderWithState(readyState("user-a", "staff"))
    // Same identity (e.g. after a TOKEN_REFRESHED that kept state ready):
    // the fence must not clear.
    rerender(
      <AuthContext.Provider
        value={{
          state: readyState("user-a", "staff"),
          signOut: vi.fn(async () => {}),
          refreshAccess: vi.fn(async () => {}),
          completeRecovery: vi.fn(async () => {}),
        }}
      >
        <QueryProvider>
          <div>app</div>
        </QueryProvider>
      </AuthContext.Provider>,
    )
    expect(client.getQueryData(KEY)).toEqual([{ id: "p-1" }])
  })

  test("account switch clears protected query state", () => {
    const client = getAppQueryClient()
    client.setQueryData(KEY, [{ id: "p-1" }])
    const { rerender } = renderWithState(readyState("user-a", "staff"))
    rerender(
      <AuthContext.Provider
        value={{
          state: readyState("user-b", "staff"),
          signOut: vi.fn(async () => {}),
          refreshAccess: vi.fn(async () => {}),
          completeRecovery: vi.fn(async () => {}),
        }}
      >
        <QueryProvider>
          <div>app</div>
        </QueryProvider>
      </AuthContext.Provider>,
    )
    expect(client.getQueryData(KEY)).toBeUndefined()
  })

  test("role change clears protected query state", () => {
    const client = getAppQueryClient()
    client.setQueryData(KEY, [{ id: "p-1" }])
    const { rerender } = renderWithState(readyState("user-a", "staff"))
    rerender(
      <AuthContext.Provider
        value={{
          state: readyState("user-a", "admin"),
          signOut: vi.fn(async () => {}),
          refreshAccess: vi.fn(async () => {}),
          completeRecovery: vi.fn(async () => {}),
        }}
      >
        <QueryProvider>
          <div>app</div>
        </QueryProvider>
      </AuthContext.Provider>,
    )
    expect(client.getQueryData(KEY)).toBeUndefined()
  })

  test("losing authorization (signed_out) clears protected query state", () => {
    const client = getAppQueryClient()
    client.setQueryData(KEY, [{ id: "p-1" }])
    const { rerender } = renderWithState(readyState("user-a", "staff"))
    rerender(
      <AuthContext.Provider
        value={{
          state: { status: "signed_out", reason: "expired" },
          signOut: vi.fn(async () => {}),
          refreshAccess: vi.fn(async () => {}),
          completeRecovery: vi.fn(async () => {}),
        }}
      >
        <QueryProvider>
          <div>app</div>
        </QueryProvider>
      </AuthContext.Provider>,
    )
    expect(client.getQueryData(KEY)).toBeUndefined()
  })

  test("expiry with active critical operations retains cache until same-user resume", () => {
    const client = getAppQueryClient()
    client.setQueryData(KEY, [{ id: "p-1" }])
    const endOperation = beginCriticalOperation("unsaved-form")
    try {
      const { rerender } = render(ctxForState(readyState("user-a", "staff")))
      rerender(ctxForState({ status: "signed_out", reason: "expired" }))
      // Suspended episode: cache retained for a legitimate same-user resume.
      expect(client.getQueryData(KEY)).toEqual([{ id: "p-1" }])
      rerender(ctxForState(readyState("user-a", "staff")))
      expect(client.getQueryData(KEY)).toEqual([{ id: "p-1" }])
    } finally {
      endOperation()
    }
  })

  test("suspended cache is cleared when a different user resumes", () => {
    const client = getAppQueryClient()
    client.setQueryData(KEY, [{ id: "p-1" }])
    const endOperation = beginCriticalOperation("unsaved-form")
    try {
      const { rerender } = render(ctxForState(readyState("user-a", "staff")))
      rerender(ctxForState({ status: "signed_out", reason: "expired" }))
      expect(client.getQueryData(KEY)).toEqual([{ id: "p-1" }])
      rerender(ctxForState(readyState("user-b", "staff")))
      expect(client.getQueryData(KEY)).toBeUndefined()
    } finally {
      endOperation()
    }
  })

  test("suspended cache is cleared on plain signed_out (explicit sign-out)", () => {
    const client = getAppQueryClient()
    client.setQueryData(KEY, [{ id: "p-1" }])
    const endOperation = beginCriticalOperation("unsaved-form")
    try {
      const { rerender } = render(ctxForState(readyState("user-a", "staff")))
      rerender(ctxForState({ status: "signed_out", reason: "expired" }))
      expect(client.getQueryData(KEY)).toEqual([{ id: "p-1" }])
      rerender(ctxForState({ status: "signed_out" }))
      expect(client.getQueryData(KEY)).toBeUndefined()
    } finally {
      endOperation()
    }
  })
})
