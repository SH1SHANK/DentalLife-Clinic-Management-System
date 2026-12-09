import "@testing-library/jest-dom/vitest"
import { cleanup } from "@testing-library/react"
import { afterAll, afterEach, beforeAll, beforeEach, vi } from "vitest"
import { server } from "./mocks/server.ts"
import { assertIsolatedSupabaseEnv } from "./guard/test-environment.ts"
import { installLoopbackNetworkGuard } from "./guard/network-guard.ts"

assertIsolatedSupabaseEnv(
  import.meta.env as unknown as Record<string, unknown>,
  "vitest import.meta.env",
)

if (typeof window !== "undefined") {
  if (!window.matchMedia) {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    })
  }

  if (!window.ResizeObserver) {
    window.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  }

  if (!window.HTMLElement.prototype.scrollIntoView) {
    window.HTMLElement.prototype.scrollIntoView = vi.fn()
  }

  if (!window.HTMLElement.prototype.hasPointerCapture) {
    window.HTMLElement.prototype.hasPointerCapture = vi.fn(() => false)
  }
}

beforeAll(() => {
  server.listen()
  installLoopbackNetworkGuard()
  server.events.on("request:unhandled", ({ request }) => {
    throw new Error(`Unhandled MSW request: ${request.method} ${request.url}`)
  })
})

beforeEach(() => {
  installLoopbackNetworkGuard()
})

afterEach(() => {
  cleanup()
  server.resetHandlers()
})

afterAll(() => {
  server.close()
})
