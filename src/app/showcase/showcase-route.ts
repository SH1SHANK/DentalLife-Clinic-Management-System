import { createElement, lazy, Suspense } from "react"
import type { RouteObject } from "react-router"

/**
 * Development-only showcase route (Phase 11.2/11.3).
 *
 * Build-time boundary: `import.meta.env.DEV` is statically replaced at build
 * time. In production builds this module evaluates to `null` and the dynamic
 * import below is never executed NOR emitted (verified: no ShowcasePage
 * chunk and no "/_showcase" string in dist). The @vite-ignore comment keeps
 * Vite from analyzing the runtime-only dev import. In development the route
 * registers normally.
 */
function createShowcaseRoute(): RouteObject | null {
  if (!import.meta.env.DEV) return null
  const ShowcasePage = lazy(() =>
    import(/* @vite-ignore */ "./ShowcasePage").then((m) => ({
      default: m.ShowcasePage,
    })),
  )
  return {
    path: "/_showcase",
    element: createElement(
      Suspense,
      { fallback: null },
      createElement(ShowcasePage),
    ),
  }
}

export const showcaseRoute: RouteObject | null = createShowcaseRoute()
