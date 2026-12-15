import { expect, test, type Page } from "@playwright/test"
import { localSupabase } from "./local-supabase"
import { localAdminSql, uuid } from "./local-admin-sql"
import { isLoopbackHostname } from "../guard/test-environment.ts"

/**
 * Regression guard for the upload picker activation path: each choice
 * button must synchronously open a native file chooser. Runs on the
 * WebKit project (Desktop Safari device) — not iOS Safari, but the
 * same engine class whose label-activation cancellation originally
 * presented as "tap does nothing". Desktop Chromium cannot reproduce
 * that class; this spec exists so it cannot regress silently.
 */

const { apiUrl, serviceRoleKey } = localSupabase()
const password = "E2eTestPassword!2026"
const email = `e2e.upload.${crypto.randomUUID()}@example.com`
const PNG_1PX = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=",
  "base64",
)
let userId = ""

test.beforeAll(async ({ request }) => {
  const headers = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    "Content-Type": "application/json",
  }
  const createRes = await request.post(`${apiUrl}/auth/v1/admin/users`, {
    headers,
    data: { email, password, email_confirm: true },
  })
  expect(createRes.ok(), await createRes.text()).toBeTruthy()
  userId = ((await createRes.json()) as { id: string }).id
  // Staff writes are RPC-only by design (service_role REST insert is
  // denied), so fixture membership is seeded over local SQL.
  await localAdminSql().run(
    `insert into public.staff (id, full_name, email, role, status)
     values (${uuid(userId)}, 'E2E Upload Admin', '${email}', 'super_admin', 'active')`,
  )
})

test.afterAll(async ({ request }) => {
  if (!userId) return
  const headers = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
  }
  await localAdminSql().run(
    `delete from public.staff where id = ${uuid(userId)}`,
  )
  await request.delete(`${apiUrl}/auth/v1/admin/users/${userId}`, { headers })
})

test.beforeEach(async ({ context }) => {
  await context.route(
    (url) => !isLoopbackHostname(url.hostname),
    (route) => route.abort("blockedbyclient"),
  )
})

async function signIn(page: Page) {
  await page.goto("/patients/new")
  await expect(
    page.getByRole("heading", { name: /welcome back/i }),
  ).toBeVisible()
  await page.getByLabel("Email").fill(email)
  await page.getByLabel("Password", { exact: true }).fill(password)
  const login = page.waitForResponse(
    (response) =>
      response.url().startsWith(`${apiUrl}/auth/v1/token`) &&
      response.request().method() === "POST",
  )
  await page.getByRole("button", { name: /^sign in$/i }).click()
  expect((await login).ok()).toBeTruthy()
  await page.goto("/patients/new")
  await expect(
    page.getByRole("button", { name: /click to add clinical files/i }),
  ).toBeVisible()
}

async function openChoiceDialog(page: Page) {
  await signIn(page)
  await page.getByRole("button", { name: /click to add clinical files/i }).click()
  await expect(page.getByRole("dialog")).toBeVisible()
}

test("photo gallery opens a multiple file chooser and stages the file", async ({
  page,
}) => {
  await openChoiceDialog(page)
  const chooserPromise = page.waitForEvent("filechooser")
  await page.getByRole("button", { name: /photo gallery/i }).click()
  const chooser = await chooserPromise
  expect(chooser.isMultiple()).toBe(true)
  await chooser.setFiles({
    name: "molar.png",
    mimeType: "image/png",
    buffer: PNG_1PX,
  })
  await expect(page.getByText("molar.png")).toBeVisible()
})

test("take a photo opens a single file chooser", async ({ page }) => {
  await openChoiceDialog(page)
  const chooserPromise = page.waitForEvent("filechooser")
  await page.getByRole("button", { name: /take a photo/i }).click()
  const chooser = await chooserPromise
  expect(chooser.isMultiple()).toBe(false)
})

test("files and documents opens a multiple file chooser", async ({ page }) => {
  await openChoiceDialog(page)
  const chooserPromise = page.waitForEvent("filechooser")
  await page.getByRole("button", { name: /files & documents/i }).click()
  const chooser = await chooserPromise
  expect(chooser.isMultiple()).toBe(true)
  await chooser.setFiles({
    name: "consent.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\n% test consent\n"),
  })
  await expect(page.getByText("consent.pdf")).toBeVisible()
})
