import { expect, test, type APIRequestContext, type Page } from "@playwright/test"
import { localSupabase } from "./local-supabase"
import { localAdminSql } from "./local-admin-sql"
import { isLoopbackHostname } from "../guard/test-environment.ts"

const CLINIC_ID = "00000000-0000-0000-0000-000000000001"
const password = "E2eTestPassword!2026"
const { apiUrl, anonKey, serviceRoleKey } = localSupabase()
const rand = crypto.randomUUID().slice(0, 8)

type TestUser = { id: string; email: string }
const accounts = new Map<"staff" | "admin", TestUser>()
const createdPatientIds: string[] = []

const headersFor = (key: string, token = key) => ({
  apikey: key,
  Authorization: `Bearer ${token}`,
})

async function signIn(page: Page, account: TestUser, path: string) {
  await page.goto(path)
  await expect(page.getByRole("heading", { name: /sign in/i })).toBeVisible()
  await page.getByLabel(/email/i).fill(account.email)
  await page.getByLabel("Password", { exact: true }).fill(password)
  const login = page.waitForResponse(
    (response) =>
      response.url().startsWith(`${apiUrl}/auth/v1/token`) &&
      response.request().method() === "POST",
  )
  await page.getByRole("button", { name: /^sign in$/i }).click()
  const response = await login
  expect(response.ok()).toBeTruthy()
  return response
}

async function staffHeaders(request: APIRequestContext) {
  const response = await request.post(
    `${apiUrl}/auth/v1/token?grant_type=password`,
    { headers: headersFor(anonKey), data: { email: accounts.get("staff")!.email, password } },
  )
  expect(response.ok()).toBeTruthy()
  const { access_token } = (await response.json()) as { access_token: string }
  return headersFor(anonKey, access_token)
}

async function adminHeaders(request: APIRequestContext) {
  const response = await request.post(
    `${apiUrl}/auth/v1/token?grant_type=password`,
    { headers: headersFor(anonKey), data: { email: accounts.get("admin")!.email, password } },
  )
  expect(response.ok()).toBeTruthy()
  const { access_token } = (await response.json()) as { access_token: string }
  return headersFor(anonKey, access_token)
}

async function createPatient(
  request: APIRequestContext,
  label: string,
): Promise<string> {
  // Phase 7.1: Direct INSERT on patients is revoked; use the transactional RPC.
  const response = await request.post(`${apiUrl}/rest/v1/rpc/save_patient_tx`, {
    headers: await staffHeaders(request),
    data: {
      p_operation_id: crypto.randomUUID(),
      p_input: {
        op_number: `E2E-${rand}-${label}`,
        full_name: `Synthetic ${label} ${rand}`,
        phone: "+919800000001",
        age_years: 41,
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
  expect(response.ok()).toBeTruthy()
  const result = (await response.json()) as { outcome: string; patient_id?: string }
  expect(result.outcome).toBe("ok")
  expect(result.patient_id).toBeTruthy()
  createdPatientIds.push(result.patient_id!)
  return result.patient_id!
}

async function createPatientAndVisit(
  request: APIRequestContext,
  label: string,
): Promise<{ patientId: string; visitId: string }> {
  const patientId = await createPatient(request, label)
  const headers = await staffHeaders(request)
  const visit = await request.post(`${apiUrl}/rest/v1/visits`, {
    headers: { ...headers, Prefer: "return=representation" },
    data: {
      patient_id: patientId,
      diagnosis: "Initial diagnosis",
      chief_complaint: "Synthetic complaint",
    },
  })
  expect(visit.ok()).toBeTruthy()
  const [row] = (await visit.json()) as Array<{ id: string }>
  return { patientId, visitId: row!.id }
}

test.describe("Phase 7 patient, clinical and file workflows", () => {
  test.beforeEach(async ({ context }) => {
    await context.route(
      (url) => !isLoopbackHostname(url.hostname),
      (route) => route.abort("blockedbyclient"),
    )
  })

  test.beforeAll(async ({ request }) => {
    const headers = headersFor(serviceRoleKey)
    for (const role of ["staff", "admin"] as const) {
      const email = `e2e.p7.${role}.${rand}@example.com`
      const createRes = await request.post(`${apiUrl}/auth/v1/admin/users`, {
        headers,
        data: { email, password, email_confirm: true },
      })
      expect(createRes.ok()).toBeTruthy()
      const { id } = (await createRes.json()) as { id: string }
      accounts.set(role, { id, email })

      expect(
        (await request.post(`${apiUrl}/rest/v1/users`, {
          headers,
          data: { id, full_name: `E2E Phase7 ${role}`, designation: "Dentist" },
        })).ok(),
      ).toBeTruthy()
      expect(
        (await request.post(`${apiUrl}/rest/v1/clinic_members`, {
          headers,
          data: { clinic_id: CLINIC_ID, user_id: id, role, status: "active" },
        })).ok(),
      ).toBeTruthy()
    }
  })

  test.afterAll(async ({ request }) => {
    if (createdPatientIds.length > 0) {
      const { run } = localAdminSql()
      const ids = createdPatientIds.map((id) => `'${id}'::uuid`).join(",")
      // Storage blocks direct SQL deletes; remove objects through the Storage API.
      const storedPaths = await run(
        `select storage_path from public.patient_files where patient_id in (${ids})`,
      )
      for (const path of storedPaths.split("\n").filter(Boolean)) {
        await request.delete(
          `${apiUrl}/storage/v1/object/patient-files/${path}`,
          { headers: headersFor(serviceRoleKey) },
        )
      }
      await run(`
        delete from public.treatment_sessions where patient_id in (${ids});
        delete from public.treatments where patient_id in (${ids});
        delete from public.patient_files where patient_id in (${ids});
        delete from public.visit_revisions where patient_id in (${ids});
        delete from public.visits where patient_id in (${ids});
        delete from public.appointments where patient_id in (${ids});
        delete from public.patients where id in (${ids});
      `)
    }
    const headers = headersFor(serviceRoleKey)
    for (const { id } of accounts.values()) {
      expect(
        (await request.delete(`${apiUrl}/auth/v1/admin/users/${id}`, { headers })).ok(),
      ).toBeTruthy()
    }
  })

  test("staff creates a patient and duplicate OP numbers are rejected", async ({
    page,
  }) => {
    await signIn(page, accounts.get("staff")!, "/patients/new")

    await page.getByRole("button", { name: /save patient/i }).click()
    await expect(page.getByRole("alert").first()).toBeVisible()

    const op = `E2E-${rand}-UI`
    await page.locator("#op-number").fill(op)
    await page.locator("#full-name").fill("Synthetic Ui Patient")
    await page.locator("#phone").fill("9876543210")
    await page.getByRole("button", { name: /save patient/i }).click()

    await page.waitForURL(/\/patients\/[0-9a-f-]{36}$/)
    const patientId = page.url().split("/").pop()!
    createdPatientIds.push(patientId)
    await expect(
      page.getByRole("heading", { name: "Synthetic Ui Patient" }),
    ).toBeVisible()
    await expect(page.getByLabel(/^OP No/i)).toHaveValue(op)

    // Duplicate OP is rejected before a second patient is written.
    await page.goto("/patients/new")
    await page.locator("#op-number").fill(op)
    await page.locator("#full-name").fill("Duplicate Op Patient")
    await page.locator("#phone").fill("9876543210")
    await page.getByRole("button", { name: /save patient/i }).click()

    await expect(page.getByText(/already used by/i).first()).toBeVisible()
    await expect(page).toHaveURL(/\/patients\/new$/)
  })

  test("staff archives and restores a patient through the real lifecycle", async ({
    page,
    request,
  }) => {
    const patientId = await createPatient(request, "Lifecycle")
    await signIn(page, accounts.get("staff")!, `/patients/${patientId}`)
    await expect(
      page.getByRole("heading", { name: `Synthetic Lifecycle ${rand}` }),
    ).toBeVisible()

    await page.getByRole("button", { name: /more actions/i }).click()
    await page.getByRole("menuitem", { name: /archive patient/i }).click()
    await page.getByRole("button", { name: /^archive patient$/i }).click()
    await page.waitForURL(/\/patients$/)

    const archived = await request.get(
      `${apiUrl}/rest/v1/patients?id=eq.${patientId}&select=archived_at`,
      { headers: await staffHeaders(request) },
    )
    expect(await archived.json()).toMatchObject([{ archived_at: expect.any(String) }])

    await page.goto(`/patients/${patientId}`)
    await page.getByRole("button", { name: /more actions/i }).click()
    await page.getByRole("menuitem", { name: /restore patient/i }).click()
    await page.getByRole("button", { name: /^restore patient$/i }).click()

    await expect(
      page.getByText(/patient restored/i).first(),
    ).toBeVisible()
    const restored = await request.get(
      `${apiUrl}/rest/v1/patients?id=eq.${patientId}&select=archived_at`,
      { headers: await staffHeaders(request) },
    )
    expect(await restored.json()).toEqual([{ archived_at: null }])
  })

  test("only administrators can change a patient OP number", async ({ request }) => {
    const patientId = await createPatient(request, "OpAuth")
    const staff = await staffHeaders(request)
    const admin = await adminHeaders(request)

    // Phase 7.1: Direct UPDATE on patients is revoked; use the transactional RPC.
    // Staff attempt should fail with 'forbidden' outcome.
    const staffEdit = await request.post(`${apiUrl}/rest/v1/rpc/save_patient_tx`, {
      headers: staff,
      data: {
        p_operation_id: crypto.randomUUID(),
        p_input: {
          op_number: `E2E-${rand}-STAFF-EDIT`,
          full_name: `Synthetic OpAuth ${rand}`,
          phone: "+919800000001",
          age_years: 41,
          sex: null,
          phone_secondary: null,
          email: null,
          address: null,
          blood_group: null,
          medical_alerts: null,
          general_notes: null,
          created_at: new Date().toISOString(),
        },
        p_patient_id: patientId,
        p_expected_revision: 1,
        p_treatments: [],
      },
    })
    expect(staffEdit.ok()).toBeTruthy()
    const staffResult = (await staffEdit.json()) as { outcome: string }
    expect(staffResult.outcome).toBe("forbidden")

    // Admin attempt should succeed.
    const adminEdit = await request.post(`${apiUrl}/rest/v1/rpc/save_patient_tx`, {
      headers: admin,
      data: {
        p_operation_id: crypto.randomUUID(),
        p_input: {
          op_number: `E2E-${rand}-ADMIN-EDIT`,
          full_name: `Synthetic OpAuth ${rand}`,
          phone: "+919800000001",
          age_years: 41,
          sex: null,
          phone_secondary: null,
          email: null,
          address: null,
          blood_group: null,
          medical_alerts: null,
          general_notes: null,
          created_at: new Date().toISOString(),
        },
        p_patient_id: patientId,
        p_expected_revision: 1,
        p_treatments: [],
      },
    })
    expect(adminEdit.ok()).toBeTruthy()
    const adminResult = (await adminEdit.json()) as { outcome: string; revision?: number }
    expect(adminResult.outcome).toBe("ok")
    expect(adminResult.revision).toBe(2)
  })

  test("finalized visits are immutable and amendments keep revision history", async ({
    request,
  }) => {
    const headers = await staffHeaders(request)
    const patientId = await createPatient(request, "Visits")

    const start = new Date(
      Date.UTC(2099, 0, 1) +
        Math.floor(Math.random() * 300) * 86_400_000 +
        Math.floor(Math.random() * 1_440) * 60_000,
    )
    const end = new Date(start.getTime() + 15 * 60_000)
    const appointment = await request.post(`${apiUrl}/rest/v1/appointments`, {
      headers: { ...headers, Prefer: "return=representation" },
      data: {
        patient_id: patientId,
        start_at: start.toISOString(),
        end_at: end.toISOString(),
        status: "scheduled",
        reason: "Synthetic visit",
      },
    })
    expect(appointment.ok()).toBeTruthy()
    const [appointmentRow] = (await appointment.json()) as Array<{ id: string }>

    const completed = await request.post(
      `${apiUrl}/rest/v1/rpc/complete_appointment_with_visit`,
      {
        headers,
        data: {
          p_appointment_id: appointmentRow!.id,
          p_diagnosis: "Initial diagnosis",
          p_finalize: true,
        },
      },
    )
    expect(completed.ok()).toBeTruthy()
    const visit = (await completed.json()) as {
      id: string
      finalized_at: string | null
      diagnosis: string | null
    }
    expect(visit.finalized_at).toBeTruthy()

    const directEdit = await request.patch(
      `${apiUrl}/rest/v1/visits?id=eq.${visit.id}`,
      { headers, data: { diagnosis: "Unauthorized edit" } },
    )
    expect(directEdit.ok()).toBe(false)

    const amended = await request.post(`${apiUrl}/rest/v1/rpc/amend_visit`, {
      headers,
      data: {
        p_visit_id: visit.id,
        p_diagnosis: "Amended diagnosis",
        p_reason: "Corrected after review",
      },
    })
    expect(amended.ok()).toBeTruthy()
    expect(await amended.json()).toMatchObject({
      diagnosis: "Amended diagnosis",
      amendment_reason: "Corrected after review",
    })

    const revisions = await request.get(
      `${apiUrl}/rest/v1/visit_revisions?visit_id=eq.${visit.id}&select=revision_number,previous_data,amendment_reason,amended_by`,
      { headers },
    )
    const rows = (await revisions.json()) as Array<{
      revision_number: number
      previous_data: { diagnosis: string | null }
      amendment_reason: string
      amended_by: string
    }>
    expect(rows).toHaveLength(1)
    expect(rows[0]?.revision_number).toBe(1)
    expect(rows[0]?.previous_data.diagnosis).toBe("Initial diagnosis")
    expect(rows[0]?.amended_by).toBe(accounts.get("staff")!.id)

    const invalidAmendment = await request.post(
      `${apiUrl}/rest/v1/rpc/amend_visit`,
      { headers, data: { p_visit_id: visit.id, p_reason: "ab" } },
    )
    expect(invalidAmendment.ok()).toBe(false)
  })

  test("treatment sessions honor patient linkage and status transitions", async ({
    request,
  }) => {
    const headers = await staffHeaders(request)
    const { patientId, visitId } = await createPatientAndVisit(request, "Treatments")

    const treatment = await request.post(`${apiUrl}/rest/v1/treatments`, {
      headers: { ...headers, Prefer: "return=representation" },
      data: {
        patient_id: patientId,
        treatment_type: "RCT",
        status: "planned",
        visit_id: visitId,
      },
    })
    expect(treatment.ok()).toBeTruthy()
    const [treatmentRow] = (await treatment.json()) as Array<{ id: string }>

    const session = await request.post(`${apiUrl}/rest/v1/treatment_sessions`, {
      headers: { ...headers, Prefer: "return=representation" },
      data: {
        treatment_id: treatmentRow!.id,
        visit_id: visitId,
        patient_id: patientId,
        session_notes: "First sitting",
      },
    })
    expect(session.ok()).toBeTruthy()

    const otherPatient = await createPatient(request, "TreatmentMismatch")
    const mismatched = await request.post(
      `${apiUrl}/rest/v1/treatment_sessions`,
      {
        headers,
        data: {
          treatment_id: treatmentRow!.id,
          visit_id: visitId,
          patient_id: otherPatient,
        },
      },
    )
    expect(mismatched.ok()).toBe(false)

    const completed = await request.patch(
      `${apiUrl}/rest/v1/treatments?id=eq.${treatmentRow!.id}`,
      { headers: { ...headers, Prefer: "return=representation" }, data: { status: "completed" } },
    )
    expect(completed.ok()).toBeTruthy()
    const [completedRow] = (await completed.json()) as Array<{
      completed_at: string | null
    }>
    expect(completedRow?.completed_at).toBeTruthy()

    const reverted = await request.patch(
      `${apiUrl}/rest/v1/treatments?id=eq.${treatmentRow!.id}`,
      { headers, data: { status: "planned" } },
    )
    expect(reverted.ok()).toBe(false)
  })

  test("patient files enforce ownership, archival and admin-only deletion", async ({
    page,
    request,
  }) => {
    const patientId = await createPatient(request, "Files")
    await signIn(page, accounts.get("staff")!, `/patients/${patientId}`)

    const pdf = Buffer.from("%PDF-1.4\n% Synthetic E2E document\n")
    await page
      .locator('input[type="file"]')
      .first()
      .setInputFiles({ name: "e2e-scan.pdf", mimeType: "application/pdf", buffer: pdf })

    await expect(page.getByText("e2e-scan.pdf")).toBeVisible()
    await page.getByRole("button", { name: /save changes/i }).click()
    await expect(page.getByText(/^Saved$/).first()).toBeVisible({ timeout: 15_000 })

    const staff = await staffHeaders(request)
    const files = await request.get(
      `${apiUrl}/rest/v1/patient_files?patient_id=eq.${patientId}&select=id,upload_status`,
      { headers: staff },
    )
    const rows = (await files.json()) as Array<{ id: string; upload_status: string }>
    expect(rows).toHaveLength(1)
    expect(rows[0]?.upload_status).toBe("finalized")

    const staffDelete = await request.post(
      `${apiUrl}/rest/v1/rpc/request_patient_file_deletion`,
      { headers: staff, data: { p_file_id: rows[0]!.id, p_reason: "Unauthorized staff delete" } },
    )
    expect(staffDelete.ok()).toBeTruthy()
    expect(await staffDelete.json()).toMatchObject({ outcome: "forbidden" })

    const admin = await adminHeaders(request)
    const archived = await request.post(
      `${apiUrl}/rest/v1/rpc/archive_patient_file`,
      {
        headers: admin,
        data: { p_file_id: rows[0]!.id, p_reason: "Synthetic archive" },
      },
    )
    expect(archived.ok()).toBeTruthy()

    const staffVisible = await request.get(
      `${apiUrl}/rest/v1/patient_files?patient_id=eq.${patientId}&select=id`,
      { headers: staff },
    )
    expect(await staffVisible.json()).toEqual([])
    const adminVisible = await request.get(
      `${apiUrl}/rest/v1/patient_files?patient_id=eq.${patientId}&select=upload_status`,
      { headers: admin },
    )
    expect(await adminVisible.json()).toEqual([{ upload_status: "archived" }])
  })

  test("the shell palette searches patients through the feature API", async ({
    page,
    request,
  }) => {
    const viewingId = await createPatient(request, "PaletteView")
    const targetId = await createPatient(request, "PaletteTarget")
    await signIn(page, accounts.get("staff")!, `/patients/${viewingId}`)
    await expect(
      page.getByRole("heading", { name: `Synthetic PaletteView ${rand}` }),
    ).toBeVisible()

    await page.getByRole("button", { name: /find patient/i }).click()
    const search = page.getByPlaceholder(/search patients by name/i)
    await expect(search).toBeVisible()
    await search.fill(`Synthetic PaletteTarget ${rand}`)

    const result = page.getByRole("option", {
      name: new RegExp(`Synthetic PaletteTarget ${rand}`, "i"),
    })
    await expect(result).toBeVisible({ timeout: 10_000 })
    await result.click()

    await page.waitForURL(new RegExp(`/patients/${targetId}$`))
  })

  test("the file deletion retry RPC enforces admin authorization and retries failed jobs", async ({
    page,
    request,
  }) => {
    const patientId = await createPatient(request, "RetryDeletion")
    await signIn(page, accounts.get("staff")!, `/patients/${patientId}`)

    const pdf = Buffer.from("%PDF-1.4\n% Synthetic Retry E2E\n")
    await page
      .locator('input[type="file"]')
      .first()
      .setInputFiles({ name: "retry-e2e.pdf", mimeType: "application/pdf", buffer: pdf })
    await expect(page.getByText("retry-e2e.pdf")).toBeVisible()
    await page.getByRole("button", { name: /save changes/i }).click()
    await expect(page.getByText(/^Saved$/).first()).toBeVisible({ timeout: 15_000 })

    const staff = await staffHeaders(request)
    const admin = await adminHeaders(request)
    const files = await request.get(
      `${apiUrl}/rest/v1/patient_files?patient_id=eq.${patientId}&select=id`,
      { headers: staff },
    )
    const [file] = (await files.json()) as Array<{ id: string }>
    expect(file?.id).toBeTruthy()

    const delReq = await request.post(
      `${apiUrl}/rest/v1/rpc/request_patient_file_deletion`,
      { headers: admin, data: { p_file_id: file!.id, p_reason: "E2E retry test" } },
    )
    expect(delReq.ok()).toBeTruthy()
    const delResult = (await delReq.json()) as { outcome: string; deletion_job_id?: string }
    expect(delResult.outcome).toBe("ok")
    const jobId = delResult.deletion_job_id!

    const { run } = localAdminSql()
    await run(
      `update internal.patient_file_deletions set status = 'failed', attempts = 5 where id = '${jobId}'::uuid`,
    )

    const staffRetry = await request.post(`${apiUrl}/rest/v1/rpc/retry_failed_patient_file_deletion`, {
      headers: staff,
      data: { p_job_id: jobId },
    })
    expect(staffRetry.status()).toBe(403)

    const adminRetry = await request.post(`${apiUrl}/rest/v1/rpc/retry_failed_patient_file_deletion`, {
      headers: admin,
      data: { p_job_id: jobId },
    })
    expect(adminRetry.status()).toBe(200)
    expect(await adminRetry.json()).toBe(true)

    const duplicateRetry = await request.post(`${apiUrl}/rest/v1/rpc/retry_failed_patient_file_deletion`, {
      headers: admin,
      data: { p_job_id: jobId },
    })
    expect(duplicateRetry.status()).toBe(404)
  })
})
