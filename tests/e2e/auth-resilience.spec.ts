import { expect, test, type Page } from "@playwright/test"
import { localSupabase } from "./local-supabase"
import { isLoopbackHostname } from "../guard/test-environment.ts"

/**
 * Phase 11.8 fault injection against the real local backend: authorization
 * verification failures, invalid email links, focus refetch behavior,
 * multi-tab session sync, and mobile sign-in failure hygiene.
 */
const CLINIC_ID = "00000000-0000-0000-0000-000000000001"
const password = "E2eTestPassword!2026"
const { apiUrl, serviceRoleKey } = localSupabase()
const rand = crypto.randomUUID()
const headersFor = (key: string, token = key) => ({ apikey: key, Authorization: `Bearer ${token}` })

let staff: { id: string; email: string }

async function signIn(page: Page, email: string, pwd = password) {
  await page.goto("/")
  await expect(page.getByRole("heading", { name: /sign in/i })).toBeVisible()
  await page.getByLabel(/email/i).fill(email)
  await page.getByLabel("Password", { exact: true }).fill(pwd)
  await page.getByRole("button", { name: /^sign in$/i }).click()
}

test.describe("Phase 11.8 authentication resilience (real local backend)", () => {
  test.beforeEach(async ({ context }) => {
    await context.route(
      (url) => !isLoopbackHostname(url.hostname),
      (route) => route.abort("blockedbyclient"),
    )
  })

  test.beforeAll(async ({ request }) => {
    const headers = headersFor(serviceRoleKey)
    const email = `e2e.auth8.staff.${rand}@example.com`
    const createRes = await request.post(`${apiUrl}/auth/v1/admin/users`, {
      headers,
      data: { email, password, email_confirm: true },
    })
    expect(createRes.ok()).toBeTruthy()
    const { id } = (await createRes.json()) as { id: string }
    staff = { id, email }
    expect((await request.post(`${apiUrl}/rest/v1/users`, {
      headers: { ...headers, Prefer: "return=minimal" },
      data: { id, full_name: "Auth8 Staff", designation: "Dentist" },
    })).ok()).toBeTruthy()
    expect((await request.post(`${apiUrl}/rest/v1/clinic_members`, {
      headers: { ...headers, Prefer: "return=minimal" },
      data: { clinic_id: CLINIC_ID, user_id: id, role: "staff", status: "active" },
    })).ok()).toBeTruthy()
  })

  test.afterAll(async ({ request }) => {
    await request.delete(`${apiUrl}/auth/v1/admin/users/${staff.id}`, {
      headers: headersFor(serviceRoleKey),
    })
  })

  test("backend failure during access verification shows a retryable unavailable screen, then recovers", async ({ page }) => {
    await signIn(page, staff.email)
    await expect(page.getByText("Today's appointments").first()).toBeVisible()

    await page.route(`**/rpc/current_clinic_access`, (route) =>
      route.abort("internetdisconnected"),
    )
    await page.reload()
    await expect(
      page.getByRole("heading", { name: /couldn't verify your access/i }),
    ).toBeVisible({ timeout: 20_000 })
    await expect(page.getByText(/connection problem/i).first()).toBeVisible()
    await expect(page.getByText("Today's appointments")).toHaveCount(0)

    await page.unrouteAll({ behavior: "wait" })
    await page.getByRole("button", { name: /check status/i }).click()
    await expect(page.getByText("Today's appointments").first()).toBeVisible({ timeout: 20_000 })
  })

  test("invalid or expired email link explains itself on the sign-in screen", async ({ page }) => {
    await page.goto(
      "/#error=access_denied&error_description=Token%20has%20expired%20or%20is%20invalid&type=recovery",
    )
    await expect(page.getByRole("heading", { name: /sign in/i })).toBeVisible()
    await expect(page.getByText(/that link has expired or is invalid/i)).toBeVisible()
  })

  test("routine window focus does not re-resolve membership inside the freshness window", async ({ page }) => {
    let accessRequests = 0
    await page.route(`**/rpc/current_clinic_access`, async (route) => {
      accessRequests++
      await route.continue()
    })
    await signIn(page, staff.email)
    await expect(page.getByText("Today's appointments").first()).toBeVisible()
    const before = accessRequests
    await page.evaluate(() => {
      window.dispatchEvent(new Event("focus"))
      window.dispatchEvent(new Event("focus"))
    })
    await page.waitForTimeout(1500)
    expect(accessRequests).toBe(before)
    await page.unrouteAll({ behavior: "wait" })
  })

  test("multi-tab: second tab restores the session and follows sign-out", async ({ page, context }) => {
    await signIn(page, staff.email)
    await expect(page.getByText("Today's appointments").first()).toBeVisible()

    const page2 = await context.newPage()
    await page2.goto("/")
    await expect(page2.getByText("Today's appointments").first()).toBeVisible({ timeout: 15_000 })

    await page.getByRole("button", { name: "Account menu" }).click()
    await page.getByRole("menuitem", { name: "Sign out" }).click()
    await expect(page.getByRole("heading", { name: /sign in/i })).toBeVisible()
    // Supabase syncs auth across tabs; allow a reload-free transition with
    // a reload fallback inside the same assertion window.
    await page2.waitForTimeout(1500)
    if (await page2.getByText("Today's appointments").first().isVisible().catch(() => false)) {
      await page2.reload()
    }
    await expect(page2.getByRole("heading", { name: /sign in/i })).toBeVisible({ timeout: 15_000 })
    await page2.close()
  })

  test("mobile sign-in: failed attempt keeps email, clears password, shows generic error", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto("/")
    await expect(page.getByRole("heading", { name: /sign in/i })).toBeVisible()
    await page.getByLabel(/email/i).fill(staff.email)
    await page.getByLabel("Password", { exact: true }).fill("wrong-password")
    await page.getByRole("button", { name: /^sign in$/i }).click()
    await expect(page.getByText(/email or password is incorrect/i)).toBeVisible({ timeout: 15_000 })
    await expect(page.getByLabel(/email/i)).toHaveValue(staff.email)
    await expect(page.getByLabel("Password", { exact: true })).toHaveValue("")
  })

  test("direct navigation to a capability-restricted route explains instead of redirecting", async ({ page }) => {
    await signIn(page, staff.email)
    await expect(page.getByText("Today's appointments").first()).toBeVisible()
    await page.goto("/team")
    await expect(page.getByRole("heading", { name: "Access restricted" })).toBeVisible()
    expect(page.url()).toContain("/team")
    await page.goto("/no-such-page")
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible()
  })

  test("session loss during patient editing fails closed with an explained sign-in", async ({ page, context }) => {
    await signIn(page, staff.email)
    await expect(page.getByText("Today's appointments").first()).toBeVisible()
    await page.goto("/patients/new")
    await page.locator("#full-name").fill("Draft Patient Unsaved")
    await expect(page.locator("#full-name")).toHaveValue("Draft Patient Unsaved")

    const page2 = await context.newPage()
    await page2.goto("/")
    await expect(page2.getByText("Today's appointments").first()).toBeVisible({ timeout: 15_000 })
    await page2.getByRole("button", { name: "Account menu" }).click()
    await page2.getByRole("menuitem", { name: "Sign out" }).click()
    await expect(page2.getByRole("heading", { name: /sign in/i })).toBeVisible({ timeout: 15_000 })
    await page2.close()

    await expect(page.getByRole("heading", { name: /sign in/i })).toBeVisible({ timeout: 15_000 })
    await expect(page.getByText(/your session expired/i)).toBeVisible()
    await expect(page.locator("#full-name")).toHaveCount(0)
  })
})
