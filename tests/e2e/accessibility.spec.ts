import AxeBuilder from "@axe-core/playwright"
import { expect, test } from "@playwright/test"
import { cleanupAdmin, seedAdmin, signIn } from "./auth-helper"
import { isLoopbackHostname } from "../guard/test-environment.ts"

/**
 * WCAG 2.2 AA smoke (critical/serious impact only) on the core clinical
 * surfaces in light and dark themes, plus a 200%-zoom-equivalent
 * narrow-viewport pass on the patient form. Runs on WebKit (CI
 * e2e-webkit job) against the isolated local stack.
 */

let admin: Awaited<ReturnType<typeof seedAdmin>>

test.beforeAll(async ({ request }) => {
  admin = await seedAdmin(request)
})

test.afterAll(async ({ request }) => {
  await cleanupAdmin(request, admin.userId)
})

test.beforeEach(async ({ context }) => {
  await context.route(
    (url) => !isLoopbackHostname(url.hostname),
    (route) => route.abort("blockedbyclient"),
  )
})

async function expectNoSeriousViolations(
  page: import("@playwright/test").Page,
  label: string,
) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa"])
    .analyze()
  const blocking = results.violations.filter(
    (v) => v.impact === "critical" || v.impact === "serious",
  )
  expect(
    blocking.map((v) => `${v.id}: ${v.nodes.length} node(s)`),
    `${label} serious/critical violations`,
  ).toEqual([])
}

const ROUTES: Array<{ path: string; heading: RegExp }> = [
  { path: "/today", heading: /^today$/i },
  { path: "/patients", heading: /^patients$/i },
  { path: "/calendar", heading: /^calendar$/i },
  { path: "/patients/new", heading: /register patient/i },
]

for (const route of ROUTES) {
  test(`light theme ${route.path} has no serious axe violations`, async ({
    page,
  }) => {
    await signIn(page, admin.email, admin.password)
    await page.goto(route.path)
    await expect(page.locator("h1").first()).toBeVisible()
    if (route.path === "/today") {
      // Avoid analyzing the loading skeleton (muted placeholders).
      await expect(page.getByText(/next up/i).first()).toBeVisible()
    }
    await expectNoSeriousViolations(page, route.path)
  })

  test(`dark theme ${route.path} has no serious axe violations`, async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem(
        "dentallife:workspace-prefs",
        JSON.stringify({ theme: "dark" }),
      )
    })
    await signIn(page, admin.email, admin.password)
    await page.goto(route.path)
    await expect(page.locator("h1").first()).toBeVisible()
    if (route.path === "/today") {
      await expect(page.getByText(/next up/i).first()).toBeVisible()
    }
    await expectNoSeriousViolations(page, `${route.path} dark`)
  })
}

test("patient form at 200% zoom width has no serious axe violations", async ({
  page,
}) => {
  await page.setViewportSize({ width: 640, height: 420 })
  await signIn(page, admin.email, admin.password)
  await page.goto("/patients/new")
  await expect(page.locator("h1").first()).toBeVisible()
  await expectNoSeriousViolations(page, "patient form narrow")
})
