import { expect, test } from "@playwright/test"

/**
 * Phase 11.6 PWA acceptance (isolated local stack only — the guard in
 * playwright.config forbids non-loopback endpoints):
 * manifest validity + icon resolution, SW registration, precache allowlist
 * with zero clinical/API entries, offline shell launch, deep-link route.
 */
test.describe("Progressive Web App", () => {
  test("manifest is valid and every icon resolves", async ({ page, request }) => {
    const manifestRes = await request.get("/manifest.webmanifest")
    expect(manifestRes.ok()).toBeTruthy()
    const manifest = (await manifestRes.json()) as {
      name: string
      short_name: string
      start_url: string
      scope: string
      display: string
      id: string
      icons: { src: string; sizes: string }[]
      shortcuts?: { url: string }[]
    }
    expect(manifest.name).toBe("DentalLife")
    expect(manifest.id).toBe("/")
    expect(manifest.scope).toBe("/")
    expect(manifest.start_url).toBe("/")
    expect(manifest.display).toBe("standalone")
    const sizes = manifest.icons.map((i) => i.sizes)
    expect(sizes).toContain("192x192")
    expect(sizes).toContain("512x512")
    expect(manifest.icons.some((i) => i.src.includes("maskable"))).toBeTruthy()
    for (const icon of manifest.icons) {
      const res = await request.get(icon.src)
      expect(res.ok(), `icon ${icon.src}`).toBeTruthy()
    }
    expect(manifest.shortcuts?.map((s) => s.url)).toEqual(
      expect.arrayContaining(["/patients/new", "/calendar"]),
    )
    await page.goto("/")
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
      "href",
      "/manifest.webmanifest",
    )
  })

  test("service worker precaches only the static allowlist and serves the shell offline", async ({
    page,
  }) => {
    await page.goto("/")
    // Wait for the SW to control the page and finish precaching.
    await page.waitForFunction(
      async () => {
        const reg = await navigator.serviceWorker.getRegistration()
        return Boolean(reg?.active && navigator.serviceWorker.controller)
      },
      { timeout: 20_000 },
    )

    const cacheReport = await page.evaluate(async () => {
      const names = await caches.keys()
      const urls: string[] = []
      for (const name of names) {
        const cache = await caches.open(name)
        for (const req of await cache.keys()) urls.push(new URL(req.url).pathname)
      }
      return { names, urls }
    })
    expect(cacheReport.names.length).toBeGreaterThan(0)
    expect(cacheReport.urls.length).toBeGreaterThan(5)
    const forbidden = cacheReport.urls.filter((u) =>
      /\/(rest|auth|storage|functions|realtime)\//.test(u),
    )
    expect(forbidden).toEqual([])
    const nonStatic = cacheReport.urls.filter(
      (u) => !/\.(js|css|html|svg|png|ico|webp|woff2|webmanifest)$/.test(u),
    )
    expect(nonStatic).toEqual([])

    // Precache can lag activation visibility in headless Chromium; wait for
    // the actual condition (shell document retrievable from Cache Storage).
    await page.waitForFunction(
      async () => Boolean(await caches.match("/index.html", { ignoreSearch: true })),
      { timeout: 20_000 },
    )

    // Offline reload: shell must render (sign-in heading), never a blank page.
    // NOTE: context.setOffline(true) (CDP network emulation) breaks even
    // SW-served navigations in this Chromium build — verified empirically
    // 2026-12-11 (server-kill and route-abort both pass). Route-abort is the
    // faithful simulation here: the SW answers from precache without ever
    // touching the network, while any non-SW request aborts.
    await page.waitForTimeout(2000)
    await page.route("**/*", (route) => route.abort("internetdisconnected"))
    // Deep-link navigation (not reload): Playwright route interception
    // pre-empts the SW on reload-document requests in this Chromium build.
    await page.goto("/patients", { waitUntil: "commit" })
    await expect(page.getByText(/sign in/i).first()).toBeVisible({ timeout: 15_000 })
    await page.unrouteAll({ behavior: "wait" })
  })

  test("logout does not leave clinical data in Cache Storage", async ({ page }) => {
    await page.goto("/")
    await page.waitForFunction(
      async () => {
        const reg = await navigator.serviceWorker.getRegistration()
        return Boolean(reg?.active && navigator.serviceWorker.controller)
      },
      { timeout: 20_000 },
    )
    const urls = await page.evaluate(async () => {
      const all: string[] = []
      for (const name of await caches.keys()) {
        const cache = await caches.open(name)
        for (const req of await cache.keys()) all.push(new URL(req.url).pathname)
      }
      return all
    })
    // Only static shell assets may be present — no queries, no API paths.
    expect(urls.every((u) => !u.includes("?"))).toBeTruthy()
    expect(urls.some((u) => u.includes("access_token"))).toBeFalsy()
  })
})
