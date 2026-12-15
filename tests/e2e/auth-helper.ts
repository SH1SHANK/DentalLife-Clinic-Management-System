import { expect, type APIRequestContext, type Page } from "@playwright/test"
import { localSupabase } from "./local-supabase"
import { localAdminSql, uuid } from "./local-admin-sql"

/** Shared isolated-stack admin seeding/sign-in for WebKit specs. */
export const E2E_PASSWORD = "E2eTestPassword!2026"

export async function seedAdmin(request: APIRequestContext) {
  const { apiUrl, serviceRoleKey } = localSupabase()
  const email = `e2e.admin.${crypto.randomUUID()}@example.com`
  const headers = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    "Content-Type": "application/json",
  }
  const res = await request.post(`${apiUrl}/auth/v1/admin/users`, {
    headers,
    data: { email, password: E2E_PASSWORD, email_confirm: true },
  })
  expect(res.ok(), await res.text()).toBeTruthy()
  const userId = ((await res.json()) as { id: string }).id
  // Staff writes are RPC-only by design (service_role REST insert is
  // denied), so fixture membership is seeded over local SQL.
  await localAdminSql().run(
    `insert into public.staff (id, full_name, email, role, status)
     values (${uuid(userId)}, 'E2E Admin', '${email}', 'super_admin', 'active')`,
  )
  return { email, password: E2E_PASSWORD, userId }
}

export async function cleanupAdmin(
  request: APIRequestContext,
  userId: string,
) {
  if (!userId) return
  const { apiUrl, serviceRoleKey } = localSupabase()
  await localAdminSql().run(
    `delete from public.staff where id = ${uuid(userId)}`,
  )
  await request.delete(`${apiUrl}/auth/v1/admin/users/${userId}`, {
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
    },
  })
}

export async function signIn(page: Page, email: string, password: string) {
  const { apiUrl } = localSupabase()
  await page.goto("/today")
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
  // Let the app's own post-login transition settle before callers
  // navigate elsewhere, or its landing redirect races their goto.
  // (The login form itself sits at /today, so pathname checks race;
  // the Welcome heading disappearing means the session is ready.)
  await expect(
    page.getByRole("heading", { name: /welcome back/i }),
  )
    .toBeHidden({ timeout: 10_000 })
    .catch(() => undefined)
}
