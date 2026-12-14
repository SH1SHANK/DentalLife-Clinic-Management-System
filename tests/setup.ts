import "@testing-library/jest-dom/vitest"
import { configure } from "@testing-library/dom"

// Full-App integration renders (auth resolution + lazy route chunks +
// MSW) exceed the 1s async default under parallel jsdom load.
configure({ asyncUtilTimeout: 5_000 })
import { cleanup } from "@testing-library/react"
import { afterAll, afterEach, beforeAll, beforeEach, vi } from "vitest"
import { server } from "./mocks/server.ts"
import { getAppQueryClient } from "@/shared/lib/query-client"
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

  if (!window.IntersectionObserver) {
    window.IntersectionObserver = class IntersectionObserver {
      root = null
      rootMargin = ""
      thresholds = []
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return []
      }
    } as unknown as typeof IntersectionObserver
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
  // The app QueryClient is a module singleton cleared only on identity
  // change; without this, cached server state leaks across tests that
  // render <App /> under the same test identity.
  getAppQueryClient().clear()
})

afterEach(() => {
  cleanup()
  server.resetHandlers()
})

afterAll(() => {
  server.close()
})
