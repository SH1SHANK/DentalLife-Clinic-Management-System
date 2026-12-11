/// <reference lib="webworker" />
import {
  cleanupOutdatedCaches,
  matchPrecache,
  precacheAndRoute,
} from "workbox-precaching"
import { NavigationRoute, registerRoute } from "workbox-routing"

/**
 * DentalLife application-shell service worker (Phase 11.6).
 *
 * Privacy contract: this worker caches ONLY the versioned static allowlist
 * generated at build time (entry JS/CSS, self-hosted fonts, icons, brand
 * assets, index.html). It never caches API/Auth/Storage/RPC/Edge responses,
 * tokens, or clinical payloads — there are deliberately NO runtime caching
 * routes, so every non-navigation request falls through to the network.
 * Updates use the `prompt` lifecycle: activation only via an explicit
 * SKIP_WAITING message from the in-app update prompt (never automatic).
 */
declare const self: ServiceWorkerGlobalScope

precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()

// SPA navigation fallback to the precached shell. API-shaped paths are
// denylisted defensively (in production they live on the Supabase origin,
// which this worker cannot control anyway).
registerRoute(
  new NavigationRoute(
    // Resolves the revision-keyed precache entry for the shell document.
    async () => (await matchPrecache("/index.html")) ?? Response.error(),
    {
      denylist: [
        /^\/auth\//,
        /^\/rest\//,
        /^\/storage\//,
        /^\/functions\//,
        /^\/realtime\//,
        /^\/oauth2\//,
        /^\/api\//,
      ],
    },
  ),
)

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") {
    void self.skipWaiting()
  }
})
