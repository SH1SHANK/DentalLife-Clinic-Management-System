import { expect, test, type Page } from "@playwright/test"
import { localSupabase } from "./local-supabase"
import { isLoopbackHostname } from "../guard/test-environment.ts"

/**
 * Phase 11.7 fault injection against the real local backend: backend
 * unavailable, slow responses, 401 on access resolution, account switching,
 * interrupted uploads and offline launch. Offline uses route-abort (CDP
 * setOffline breaks SW navigations in this Chromium — see pwa.spec.ts);
 * a separate server-shutdown probe is recorded in PHASE_11_7_REPORT.md.
 */
const CLINIC_ID = "00000000-0000-0000-0000-000000000001"
const password = "E2eTestPassword!2026"
const { apiUrl, anonKey, serviceRoleKey } = localSupabase()
const rand = crypto.randomUUID()
const headersFor = (key: string, token = key) => ({ apikey: key, Authorization: `Bearer ${token}` })

const accounts = new Map<string, { id: string; email: string; fullName: string }>()
const createdPatientIds: string[] = []

async function signIn(page: Page, account: { email: string }) {
  await page.goto("/")
  await expect(page.getByRole("heading", { name: /sign in/i })).toBeVisible()
  await page.getByLabel(/email/i).fill(account.email)
  await page.getByLabel("Password", { exact: true }).fill(password)
  const login = page.waitForResponse((response) =>
    response.url().startsWith(`${apiUrl}/auth/v1/token`) && response.request().method() === "POST",
  )
  await page.getByRole("button", { name: /^sign in$/i }).click()
  const response = await login
  expect(response.ok()).toBeTruthy()
}

test.describe("Phase 11.7 network resilience (real local backend)", () => {
  test.beforeEach(async ({ context }) => {
    await context.route(
      (url) => !isLoopbackHostname(url.hostname),
      (route) => route.abort("blockedbyclient"),
    )
  })

  test.beforeAll(async ({ request }) => {
    const headers = headersFor(serviceRoleKey)
    for (const role of ["staff", "admin"] as const) {
      const email = `e2e.net7.${role}.${rand}@example.com`
      const fullName = `Net7 ${role === "staff" ? "Staff" : "Admin"}`
      const createRes = await request.post(`${apiUrl}/auth/v1/admin/users`, {
        headers,
        data: { email, password, email_confirm: true },
      })
      expect(createRes.ok()).toBeTruthy()
      const { id } = await createRes.json() as { id: string }
      accounts.set(role, { id, email, fullName })
      expect((await request.post(`${apiUrl}/rest/v1/users`, {
        headers: { ...headers, Prefer: "return=minimal" },
        data: { id, full_name: fullName, designation: "Dentist" },
      })).ok()).toBeTruthy()
      expect((await request.post(`${apiUrl}/rest/v1/clinic_members`, {
        headers: { ...headers, Prefer: "return=minimal" },
        data: { clinic_id: CLINIC_ID, user_id: id, role, status: "active" },
      })).ok()).toBeTruthy()
    }
  })

  test.afterAll(async ({ request }) => {
    const headers = headersFor(serviceRoleKey)
    for (const patientId of createdPatientIds) {
      await request.delete(`${apiUrl}/rest/v1/patient_files?patient_id=eq.${patientId}`, { headers })
      await request.delete(`${apiUrl}/rest/v1/patients?id=eq.${patientId}`, { headers })
    }
    for (const { id } of accounts.values()) {
      await request.delete(`${apiUrl}/auth/v1/admin/users/${id}`, { headers })
    }
  })

  test("backend unavailable shows inline error and preserves retry recovery", async ({ page }) => {
    const staff = accounts.get("staff")!
    await signIn(page, staff)
    await expect(page.getByText("Today's appointments").first()).toBeVisible()

    await page.route(`**/rpc/get_dashboard_snapshot`, (route) =>
      route.abort("internetdisconnected"),
    )
    await page.goto("/")
    await expect(page.getByText(/could not load the overview/i)).toBeVisible({ timeout: 15_000 })
    await expect(page.getByText(/server is unavailable|having trouble/i)).toBeVisible()

    await page.unrouteAll({ behavior: "wait" })
    await page.getByRole("button", { name: /try again/i }).click()
    await expect(page.getByText("Today's appointments").first()).toBeVisible({ timeout: 15_000 })
  })

  test("slow dashboard response keeps loading state then resolves", async ({ page }) => {
    const staff = accounts.get("staff")!
    await signIn(page, staff)
    await page.route(`**/rpc/get_dashboard_snapshot`, async (route) => {
      await new Promise((r) => setTimeout(r, 2500))
      await route.continue()
    })
    await page.goto("/")
    await expect(page.getByText(/reading today's clinic record/i)).toBeVisible()
    await expect(page.getByText("Today's appointments").first()).toBeVisible({ timeout: 15_000 })
    await page.unrouteAll({ behavior: "wait" })
  })

  test("401 during clinic-access resolution fails closed to a blocked screen", async ({ page }) => {
    const staff = accounts.get("staff")!
    await signIn(page, staff)
    await expect(page.getByText("Today's appointments").first()).toBeVisible()

    await page.route(`**/rpc/current_clinic_access`, (route) =>
      route.fulfill({
        status: 401,
        contentType: "application/json",
        body: JSON.stringify({ message: "JWT expired" }),
      }),
    )
    await page.reload()
    // A 401 means the session itself is invalid: fail closed to sign-in with
    // an expiry explanation, never workspace content (Phase 11.8).
    await expect(page.getByRole("heading", { name: /sign in/i })).toBeVisible({
      timeout: 15_000,
    })
    await expect(page.getByText(/your session expired/i)).toBeVisible()
    await expect(page.getByText("Today's appointments").first()).toHaveCount(0)
    await page.unrouteAll({ behavior: "wait" })
  })

  test("account switching never shows the previous account's cached identity", async ({ page }) => {
    const staff = accounts.get("staff")!
    const admin = accounts.get("admin")!
    await signIn(page, staff)
    await expect(page.getByText(staff.fullName).first()).toBeVisible()
    await page.goto("/patients")
    await expect(page.getByRole("heading", { name: "Patients", exact: true })).toBeVisible()

    await page.getByRole("button", { name: "Account menu" }).click()
    await page.getByRole("menuitem", { name: "Sign out" }).click()
    await expect(page.getByRole("heading", { name: /sign in/i })).toBeVisible()

    await page.getByLabel(/email/i).fill(admin.email)
    await page.getByLabel("Password", { exact: true }).fill(password)
    await page.getByRole("button", { name: /^sign in$/i }).click()
    await expect(page.getByText(admin.fullName).first()).toBeVisible({ timeout: 15_000 })
    await expect(page.getByText(staff.fullName)).toHaveCount(0)
  })

  test("interrupted file upload fails visibly, retains the staged file, and recovers on retry", async ({ page, request }) => {
    const staffHeaders = await (async () => {
      const res = await request.post(`${apiUrl}/auth/v1/token?grant_type=password`, {
        headers: headersFor(anonKey),
        data: { email: accounts.get("staff")!.email, password },
      })
      const { access_token } = (await res.json()) as { access_token: string }
      return headersFor(anonKey, access_token)
    })()
    const patientFullName = "Net7 Upload Patient"
    const created = await request.post(`${apiUrl}/rest/v1/rpc/save_patient_tx`, {
      headers: staffHeaders,
      data: {
        p_operation_id: crypto.randomUUID(),
        p_input: {
          op_number: `NET7-${rand.slice(0, 8)}`,
          full_name: patientFullName,
          phone: "+919800000002",
          age_years: 33,
          sex: "Female",
          phone_secondary: null,
          email: null,
          address: null,
          blood_group: null,
          medical_alerts: null,
          general_notes: null,
          created_at: new Date().toISOString(),
        },
        p_patient_id: null,
        p_expected_revision: null,
        p_treatments: [],
      },
    })
    expect(created.ok()).toBeTruthy()
    const createdResult = (await created.json()) as { outcome: string; patient_id?: string }
    expect(createdResult.outcome).toBe("ok")
    const patientId = createdResult.patient_id!
    createdPatientIds.push(patientId)

    await signIn(page, accounts.get("staff")!)
    await page.goto(`/patients/${patientId}`)
    await expect(page.getByText(patientFullName).first()).toBeVisible()

    const pdf = Buffer.from("%PDF-1.4\n% Synthetic 11.7 upload\n")
    await page.locator('input[type="file"]').first().setInputFiles({
      name: "net7-scan.pdf",
      mimeType: "application/pdf",
      buffer: pdf,
    })
    await expect(page.getByText("net7-scan.pdf")).toBeVisible()

    await page.route(`**/storage/v1/object/**`, (route) => route.abort("internetdisconnected"))
    await page.getByRole("button", { name: /save changes/i }).click()
    await expect(page.getByText(/could not upload/i).first()).toBeVisible({ timeout: 30_000 })
    // The staged file is still here for an explicit retry.
    await expect(page.getByText("net7-scan.pdf")).toBeVisible()

    await page.unrouteAll({ behavior: "wait" })
    await page.getByRole("button", { name: /save changes/i }).click()
    await expect(page.getByText(/^Saved$/).first()).toBeVisible({ timeout: 30_000 })

    const files = await request.get(
      `${apiUrl}/rest/v1/patient_files?patient_id=eq.${patientId}&select=upload_status`,
      { headers: staffHeaders },
    )
    expect(await files.json()).toEqual([{ upload_status: "finalized" }])
  })

  test("offline launch renders the shell and sign-in from cache", async ({ page, context }) => {
    const staff = accounts.get("staff")!
    await signIn(page, staff)
    await page.waitForFunction(async () => {
      const reg = await navigator.serviceWorker.getRegistration()
      return Boolean(reg?.active && navigator.serviceWorker.controller)
    }, { timeout: 20_000 })
    await page.waitForFunction(
      async () => Boolean(await caches.match("/index.html", { ignoreSearch: true })),
      { timeout: 20_000 },
    )
    // Sign out first so the offline launch must render the signed-out shell.
    await page.getByRole("button", { name: "Account menu" }).click()
    await page.getByRole("menuitem", { name: "Sign out" }).click()
    await expect(page.getByRole("heading", { name: /sign in/i })).toBeVisible()

    await context.route("**/*", (route) => route.abort("internetdisconnected"))
    await page.goto("/patients", { waitUntil: "commit" })
    await expect(page.getByRole("heading", { name: /sign in/i })).toBeVisible({ timeout: 15_000 })
    await context.unrouteAll({ behavior: "wait" })
  })
})
