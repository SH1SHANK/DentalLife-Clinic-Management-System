import { expect, test, type APIRequestContext, type Page } from "@playwright/test"
import { localSupabase } from "./local-supabase"
import { localAdminSql } from "./local-admin-sql"
import { isLoopbackHostname } from "../guard/test-environment.ts"

/**
 * Phase 11.9 optimistic-workflow fault injection (real local backend):
 * appointment status optimistic patch + rollback, patient archive Undo,
 * profile optimistic rollback, book-from-patient, and search-context
 * restoration. Mutation success states remain authoritative (server
 * confirmation required before success feedback).
 */
const CLINIC_ID = "00000000-0000-0000-0000-000000000001"
const password = "E2eTestPassword!2026"
const { apiUrl, anonKey, serviceRoleKey } = localSupabase()
const rand = crypto.randomUUID()
const headersFor = (key: string, token = key) => ({ apikey: key, Authorization: `Bearer ${token}` })

let staff: { id: string; email: string }
const createdPatientIds: string[] = []

async function signIn(page: Page) {
  await page.goto("/")
  await expect(page.getByRole("heading", { name: /sign in/i })).toBeVisible()
  await page.getByLabel(/email/i).fill(staff.email)
  await page.getByLabel("Password", { exact: true }).fill(password)
  await page.getByRole("button", { name: /^sign in$/i }).click()
  await expect(page.getByText("Today's appointments").first()).toBeVisible({ timeout: 15_000 })
}

async function staffTokenHeaders(request: APIRequestContext) {
  const res = await request.post(`${apiUrl}/auth/v1/token?grant_type=password`, {
    headers: headersFor(anonKey),
    data: { email: staff.email, password },
  })
  const { access_token } = (await res.json()) as { access_token: string }
  return headersFor(anonKey, access_token)
}

test.describe("Phase 11.9 optimistic workflows (real local backend)", () => {
  test.beforeEach(async ({ context }) => {
    await context.route(
      (url) => !isLoopbackHostname(url.hostname),
      (route) => route.abort("blockedbyclient"),
    )
  })

  test.beforeAll(async ({ request }) => {
    const headers = headersFor(serviceRoleKey)
    const email = `e2e.opt9.staff.${rand}@example.com`
    const createRes = await request.post(`${apiUrl}/auth/v1/admin/users`, {
      headers,
      data: { email, password, email_confirm: true },
    })
    expect(createRes.ok()).toBeTruthy()
    const { id } = (await createRes.json()) as { id: string }
    staff = { id, email }
    expect((await request.post(`${apiUrl}/rest/v1/users`, {
      headers: { ...headers, Prefer: "return=minimal" },
      data: { id, full_name: "Opt9 Staff", designation: "Dentist" },
    })).ok()).toBeTruthy()
    expect((await request.post(`${apiUrl}/rest/v1/clinic_members`, {
      headers: { ...headers, Prefer: "return=minimal" },
      data: { clinic_id: CLINIC_ID, user_id: id, role: "staff", status: "active" },
    })).ok()).toBeTruthy()
  })

  test.afterAll(async ({ request }) => {
    const headers = headersFor(serviceRoleKey)
    // REST DELETE is denied to service_role on patients by design; clean up
    // through the local-admin SQL helper like the clinical-records suite.
    if (createdPatientIds.length > 0) {
      const { run } = localAdminSql()
      const ids = createdPatientIds.map((id) => `'${id}'::uuid`).join(",")
      await run(`
        delete from public.appointments where patient_id in (${ids});
        delete from public.patient_files where patient_id in (${ids});
        delete from public.patients where id in (${ids});
      `)
    }
    await request.delete(`${apiUrl}/auth/v1/admin/users/${staff.id}`, { headers })
  })

  test("appointment status patches optimistically, rolls back on failure, and needs no refetch on success", async ({ page, request }) => {
    const headers = await staffTokenHeaders(request)
    const created = await request.post(`${apiUrl}/rest/v1/rpc/save_patient_tx`, {
      headers,
      data: {
        p_operation_id: crypto.randomUUID(),
        p_input: {
          op_number: `OPT9C-${rand.slice(0, 8)}`,
          full_name: "Opt9 Appt Patient",
          phone: "+919800000011",
          age_years: 40,
          sex: null,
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
    const createdResult = (await created.json()) as { outcome: string; patient_id?: string }
    expect(createdResult.outcome).toBe("ok")
    createdPatientIds.push(createdResult.patient_id!)
    const tomorrowKolkata = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(Date.now() + 86_400_000))
    const appt = await request.post(`${apiUrl}/rest/v1/appointments`, {
      headers: { ...headers, Prefer: "return=minimal" },
      data: {
        patient_id: createdResult.patient_id,
        start_at: `${tomorrowKolkata}T09:00:00+05:30`,
        end_at: `${tomorrowKolkata}T09:30:00+05:30`,
        status: "scheduled",
        reason: "Optimistic workflow check",
      },
    })
    expect(appt.ok()).toBeTruthy()

    await signIn(page)
    await page.goto("/calendar")
    await page.getByRole("button", { name: /Opt9 Appt Patient/ }).first().click()
    await expect(page.getByRole("button", { name: /mark completed/i })).toBeVisible({ timeout: 10_000 })

    let appointmentGets = 0
    await page.route(`**/rest/v1/appointments*`, async (route) => {
      if (route.request().method() === "GET") appointmentGets++
      if (route.request().method() === "PATCH") {
        await route.abort("internetdisconnected")
        return
      }
      await route.continue()
    })
    await page.getByRole("button", { name: /mark completed/i }).click()
    await expect(page.getByText(/could not update appointment status/i)).toBeVisible({ timeout: 15_000 })
    // Rolled back: appointment still shows as scheduled in its details.
    await expect(page.getByRole("button", { name: /mark completed/i })).toBeVisible()

    await page.unrouteAll({ behavior: "wait" })
    const getsBeforeSuccess = appointmentGets
    await page.getByRole("button", { name: /mark completed/i }).click()
    await expect(page.getByText(/appointment marked completed/i)).toBeVisible({ timeout: 15_000 })
    await page.waitForTimeout(1500)
    // Authoritative success applied from the cache patch — no refetch storm.
    expect(appointmentGets).toBe(getsBeforeSuccess)
  })

  test("patient archive is reversible through the Undo action", async ({ page, request }) => {
    const headers = await staffTokenHeaders(request)
    const created = await request.post(`${apiUrl}/rest/v1/rpc/save_patient_tx`, {
      headers,
      data: {
        p_operation_id: crypto.randomUUID(),
        p_input: {
          op_number: `OPT9-${rand.slice(0, 8)}`,
          full_name: "Opt9 Archive Patient",
          phone: "+919800000009",
          age_years: 28,
          sex: null,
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
    const result = (await created.json()) as { outcome: string; patient_id?: string }
    expect(result.outcome).toBe("ok")
    createdPatientIds.push(result.patient_id!)

    await signIn(page)
    await page.goto(`/patients/${result.patient_id}`)
    await page.getByRole("button", { name: /more actions/i }).click()
    await page.getByRole("menuitem", { name: /archive patient/i }).click()
    await page.getByRole("button", { name: /^archive patient$/i }).click()
    await expect(page.getByText(/patient archived/i)).toBeVisible({ timeout: 15_000 })
    await page.getByRole("button", { name: /undo/i }).click()
    await expect(page.getByText(/patient restored/i)).toBeVisible({ timeout: 15_000 })

    const check = await request.get(
      `${apiUrl}/rest/v1/patients?id=eq.${result.patient_id}&select=archived_at`,
      { headers },
    )
    expect(await check.json()).toMatchObject([{ archived_at: null }])
  })

  test("book appointment from the patient record prefills identity without search steps", async ({ page, request }) => {
    const headers = await staffTokenHeaders(request)
    const created = await request.post(`${apiUrl}/rest/v1/rpc/save_patient_tx`, {
      headers,
      data: {
        p_operation_id: crypto.randomUUID(),
        p_input: {
          op_number: `OPT9B-${rand.slice(0, 8)}`,
          full_name: "Opt9 Booking Patient",
          phone: "+919800000010",
          age_years: 31,
          sex: null,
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
    const result = (await created.json()) as { outcome: string; patient_id?: string }
    expect(result.outcome).toBe("ok")
    createdPatientIds.push(result.patient_id!)

    await signIn(page)
    await page.goto(`/patients/${result.patient_id}`)
    await page.getByRole("button", { name: /book appointment/i }).click()
    await expect(page.getByText(/add appointment/i)).toBeVisible()
    await expect(page.locator("#appt-patient")).toContainText("Opt9 Booking Patient")
  })

  test("patients search context survives navigation in memory, never in the URL", async ({ page }) => {
    await signIn(page)
    // Type the search (not ?q=): terms are potentially identifiable and
    // must stay out of the URL/history (Phase 11.10 §16).
    await page.goto("/patients")
    await page.getByLabel(/search patients by name/i).fill("Lakshmi")
    // Wait for the debounced query to apply (heading flips to Search
    // results) — that is also when the in-memory context is recorded.
    await expect(page.getByText("Search results")).toBeVisible({ timeout: 15_000 })
    await expect(page.getByRole("link", { name: /Lakshmi Srinivasan/ }).first()).toBeVisible({ timeout: 15_000 })
    expect(page.url()).not.toContain("Lakshmi")
    await page.getByRole("link", { name: /Lakshmi Srinivasan/ }).first().click()
    await page.waitForTimeout(1500)
    await page.goBack()
    await expect(page.getByRole("link", { name: /Lakshmi Srinivasan/ }).first()).toBeVisible({ timeout: 15_000 })
    await expect(page.getByLabel(/search patients by name/i)).toHaveValue("Lakshmi")
    expect(page.url()).not.toContain("Lakshmi")
  })

  test("profile edit rolls back optimistically on server failure", async ({ page }) => {
    await signIn(page)
    await page.goto("/profile")
    await page.waitForTimeout(1200)
    await page.route(`**/rest/v1/users*`, (route) => {
      if (route.request().method() === "PATCH") return route.abort("internetdisconnected")
      return route.continue()
    })
    const nameInput = page.getByLabel(/full name/i)
    await nameInput.fill("Optimistic Name")
    await page.getByRole("button", { name: /save profile|save changes/i }).first().click()
    await expect(page.getByText(/could not update profile/i)).toBeVisible({ timeout: 15_000 })
    await page.unrouteAll({ behavior: "wait" })
  })
})
