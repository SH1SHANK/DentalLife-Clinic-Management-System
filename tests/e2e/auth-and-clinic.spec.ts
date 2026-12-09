import { execFileSync } from "node:child_process"
import { expect, test, type Page } from "@playwright/test"
import { localSupabase } from "./local-supabase"

const CLINIC_ID = "00000000-0000-0000-0000-000000000001"
const password = "E2eTestPassword!2026"
const { apiUrl, anonKey, serviceRoleKey } = localSupabase()
const roles = ["staff", "admin", "super_admin"] as const
type Role = (typeof roles)[number]
type TestUser = { id: string; email: string }
const rand = crypto.randomUUID()
const headersFor = (key: string, token = key) => ({ apikey: key, Authorization: `Bearer ${token}` })

async function signIn(page: Page, account: TestUser, path: string) {
  await page.goto(path)
  await expect(page.getByRole("heading", { name: /sign in/i })).toBeVisible()
  await page.getByLabel(/email/i).fill(account.email)
  await page.getByLabel("Password", { exact: true }).fill(password)
  const login = page.waitForResponse((response) =>
    response.url().startsWith(`${apiUrl}/auth/v1/token`) && response.request().method() === "POST",
  )
  await page.getByRole("button", { name: /^sign in$/i }).click()
  const response = await login
  expect(response.ok()).toBeTruthy()
  const { access_token: token } = await response.json() as { access_token: string }
  return headersFor(anonKey, token)
}

test.describe("Isolated local Supabase E2E flows", () => {
  const accounts = new Map<Role, TestUser>()
  const extraUsers = new Set<string>()
  const accessRequests: string[] = []

  test.beforeAll(async ({ request }) => {
    const headers = headersFor(serviceRoleKey)
    for (const role of roles) {
      const email = `e2e.${role}.${rand}@example.com`
      const createRes = await request.post(`${apiUrl}/auth/v1/admin/users`, {
        headers,
        data: { email, password, email_confirm: true },
      })
      expect(createRes.ok()).toBeTruthy()
      const { id } = await createRes.json() as { id: string }
      accounts.set(role, { id, email })

      const userRes = await request.post(`${apiUrl}/rest/v1/users`, {
        headers,
        data: { id, full_name: role === "staff" ? "E2E Staff Doctor" : `E2E ${role}`, designation: "Dentist" },
      })
      expect(userRes.ok()).toBeTruthy()

      const memberRes = await request.post(`${apiUrl}/rest/v1/clinic_members`, {
        headers,
        data: { clinic_id: CLINIC_ID, user_id: id, role, status: "active" },
      })
      expect(memberRes.ok()).toBeTruthy()
    }
  })

  test.afterAll(async ({ request }) => {
    const owner = accounts.get("super_admin")
    if (owner) {
      if (!/^[0-9a-f-]{36}$/.test(owner.id)) throw new Error("Invalid fixture user ID")
      // The normal API protects the active super-admin. Release only the local fixture.
      execFileSync("supabase", ["db", "query",
        `do $fixture$ begin
        perform set_config('dentallife.allow_super_admin_transfer', 'on', true);
        update public.clinic_members set role = 'staff' where user_id = '${owner.id}'
          and user_id in (select id from auth.users where email = 'e2e.super_admin.${rand}@example.com');
        end $fixture$;`,
      ], { stdio: "pipe" })
    }
    for (const id of accessRequests) {
      const res = await request.delete(`${apiUrl}/rest/v1/access_requests?id=eq.${id}`, {
        headers: headersFor(serviceRoleKey),
      })
      expect(res.ok()).toBeTruthy()
    }
    for (const id of [...accounts.values()].map(({ id }) => id).concat([...extraUsers])) {
      const res = await request.delete(`${apiUrl}/auth/v1/admin/users/${id}`, {
        headers: headersFor(serviceRoleKey),
      })
      expect(res.ok()).toBeTruthy()
    }
  })

  test("unauthenticated visitor sees sign-in gate, staff signs in, views seeded patients, and is blocked from /team", async ({
    page,
  }) => {
    const headers = await signIn(page, accounts.get("staff")!, "/patients")
    expect((await page.request.get(`${apiUrl}/functions/v1/manage-staff`, { headers })).status()).toBe(403)

    await expect(
      page.getByRole("heading", { name: /^patients$/i }),
    ).toBeVisible()

    await expect(
      page.getByRole("link", { name: "Lakshmi Srinivasan" }),
    ).toBeVisible()

    // Staff cannot access admin-only /team route
    await page.goto("/team")
    await expect(page).toHaveURL(/\/patients/)

    // Desktop viewport: sidebar visible, no horizontal overflow, visual baseline
    await page.emulateMedia({ reducedMotion: "reduce" })
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.evaluate(() => document.fonts.ready)
    await expect(page.getByRole("navigation", { name: /navigation/i })).toBeVisible()
    const desktopOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    )
    expect(desktopOverflow).toBe(false)
    await expect(page).toHaveScreenshot("patients-desktop.png", {
      mask: [page.getByRole("button", { name: /account menu/i })],
    })

    // Mobile viewport: drawer trigger visible, opens/closes cleanly, no overflow, visual baseline
    await page.setViewportSize({ width: 390, height: 844 })
    const openNav = page.getByRole("button", { name: /open navigation/i })
    await expect(openNav).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    await expect(page).toHaveScreenshot("patients-mobile.png")
    await openNav.click()
    await expect(page.getByRole("button", { name: /close navigation/i })).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(page.getByRole("button", { name: /close navigation/i })).toBeHidden()
    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    )
    expect(mobileOverflow).toBe(false)
  })
  test("admin manages staff but cannot change roles, its own status, or the super-admin", async ({ page }) => {
    const admin = accounts.get("admin")!
    const staff = accounts.get("staff")!
    const staffLogin = await page.request.post(`${apiUrl}/auth/v1/token?grant_type=password`, {
      headers: headersFor(anonKey), data: { email: staff.email, password },
    })
    expect(staffLogin.ok()).toBeTruthy()
    const { access_token } = await staffLogin.json() as { access_token: string }
    const owner = accounts.get("super_admin")!
    const headers = await signIn(page, admin, "/team")
    await expect(page.getByRole("heading", { name: "Team & Access" })).toBeVisible()
    const endpoint = `${apiUrl}/functions/v1/manage-staff`
    const actOn = (action: string, member_id: string) =>
      page.request.post(endpoint, { headers, data: { action, member_id } })

    expect((await actOn("promote_to_admin", staff.id)).status()).toBe(403)
    expect((await actOn("deactivate", admin.id)).status()).toBe(400)
    expect((await actOn("deactivate", owner.id)).status()).toBe(400)
    expect((await actOn("deactivate", staff.id)).ok()).toBeTruthy()
    const directory = await page.request.get(endpoint, { headers })
    expect(directory.ok()).toBeTruthy()
    expect(await directory.json()).toMatchObject({
      members: expect.arrayContaining([expect.objectContaining({ id: staff.id, status: "deactivated" })]),
    })
    const readAfterDeactivation = await page.request.get(`${apiUrl}/rest/v1/patients?select=id&limit=1`, {
      headers: headersFor(anonKey, access_token),
    })
    expect(readAfterDeactivation.ok()).toBeTruthy()
    expect(await readAfterDeactivation.json()).toEqual([])
    expect((await actOn("reactivate", staff.id)).ok()).toBeTruthy()
  })

  test("super-admin changes staff roles and profile RLS rejects writes to another user", async ({ page }) => {
    const owner = accounts.get("super_admin")!
    const staff = accounts.get("staff")!
    const headers = await signIn(page, owner, "/team")
    await expect(page.getByRole("heading", { name: "Team & Access" })).toBeVisible()
    const endpoint = `${apiUrl}/functions/v1/manage-staff`
    const changeRole = (action: string) =>
      page.request.post(endpoint, { headers, data: { action, member_id: staff.id } })
    const promote = await changeRole("promote_to_admin")
    expect(promote.ok()).toBeTruthy()
    expect(await promote.json()).toMatchObject({ role: "admin" })
    const adminLogin = await page.request.post(`${apiUrl}/auth/v1/token?grant_type=password`, {
      headers: headersFor(anonKey), data: { email: accounts.get("admin")!.email, password },
    })
    expect(adminLogin.ok()).toBeTruthy()
    const { access_token } = await adminLogin.json() as { access_token: string }
    const peerStatus = await page.request.post(endpoint, {
      headers: headersFor(anonKey, access_token),
      data: { action: "deactivate", member_id: staff.id },
    })
    expect(peerStatus.status()).toBe(403)
    expect((await changeRole("deactivate")).ok()).toBeTruthy()
    expect((await changeRole("reactivate")).ok()).toBeTruthy()
    const demote = await changeRole("demote_to_staff")
    expect(demote.ok()).toBeTruthy()
    expect(await demote.json()).toMatchObject({ role: "staff" })

    const profileHeaders = { ...headers, Prefer: "return=representation" }
    const foreignWrite = await page.request.patch(`${apiUrl}/rest/v1/users?id=eq.${staff.id}`, {
      headers: profileHeaders, data: { full_name: "Must not persist" },
    })
    expect(foreignWrite.ok()).toBeTruthy()
    expect(await foreignWrite.json()).toEqual([])
    const ownWrite = await page.request.patch(`${apiUrl}/rest/v1/users?id=eq.${owner.id}`, {
      headers: profileHeaders, data: { full_name: "Updated E2E Owner" },
    })
    expect(ownWrite.ok()).toBeTruthy()
    expect(await ownWrite.json()).toMatchObject([{ id: owner.id, full_name: "Updated E2E Owner" }])
  })

  test("admin provisions an unlinked synthetic account and reviews access requests", async ({ page }) => {
    const headers = await signIn(page, accounts.get("admin")!, "/team")
    await expect(page.getByRole("heading", { name: "Team & Access" })).toBeVisible()
    const service = headersFor(serviceRoleKey)
    const createIdentity = async (label: string) => {
      const email = `${label}.${rand}@example.com`
      const response = await page.request.post(`${apiUrl}/auth/v1/admin/users`, {
        headers: service, data: { email, password, email_confirm: true },
      })
      expect(response.ok()).toBeTruthy()
      const { id } = await response.json() as { id: string }
      extraUsers.add(id)
      return { id, email }
    }
    const queue = async (email: string) => {
      const id = crypto.randomUUID()
      accessRequests.push(id)
      const response = await page.request.post(`${apiUrl}/rest/v1/access_requests`, {
        headers: service,
        data: { id, clinic_id: CLINIC_ID, full_name: "E2E Applicant", email, status: "pending" },
      })
      expect(response.ok()).toBeTruthy()
      return id
    }

    const forApproval = await createIdentity("e2e.approval")
    const approvalId = await queue(forApproval.email)
    const rejectedId = await queue(`e2e.rejection.${rand}@example.com`)
    const forProvision = await createIdentity("e2e.provision")
    const approve = await page.request.post(`${apiUrl}/functions/v1/approve-access-request`, {
      headers, data: { request_id: approvalId },
    })
    expect(approve.ok()).toBeTruthy()
    expect(await approve.json()).toMatchObject({ approved: true, user_id: forApproval.id })
    const reject = await page.request.post(`${apiUrl}/functions/v1/reject-access-request`, {
      headers, data: { request_id: rejectedId },
    })
    expect(reject.ok()).toBeTruthy()
    const provision = await page.request.post(`${apiUrl}/functions/v1/manage-staff`, {
      headers,
      data: { action: "create_staff", full_name: "E2E Provisioned Staff", email: forProvision.email },
    })
    expect(provision.ok()).toBeTruthy()
    const directory = await page.request.get(`${apiUrl}/functions/v1/manage-staff`, { headers })
    expect(await directory.json()).toMatchObject({
      members: expect.arrayContaining([
        expect.objectContaining({ id: forApproval.id, role: "staff", status: "active" }),
        expect.objectContaining({ id: forProvision.id, role: "staff", status: "active" }),
      ]),
    })
    const requests = await page.request.get(`${apiUrl}/functions/v1/list-access-requests`, { headers })
    expect(await requests.json()).toMatchObject({
      requests: expect.arrayContaining([
        expect.objectContaining({ id: approvalId, status: "approved" }),
        expect.objectContaining({ id: rejectedId, status: "rejected" }),
      ]),
    })
  })

  test("a local recovery link stays in password update until the new password is saved", async ({ page }) => {
    const staff = accounts.get("staff")!
    const generated = await page.request.post(`${apiUrl}/auth/v1/admin/generate_link`, {
      headers: headersFor(serviceRoleKey),
      data: { type: "recovery", email: staff.email, redirect_to: "http://localhost:5173/reset-password" },
    })
    expect(generated.ok()).toBeTruthy()
    const { action_link } = await generated.json() as { action_link: string }
    expect(new URL(action_link).origin).toBe(apiUrl)
    await page.goto(action_link)
    await expect(page.getByRole("heading", { name: "Set new password" })).toBeVisible()
    await expect(page.getByRole("navigation", { name: /navigation/i })).toHaveCount(0)
    await page.getByLabel("New password", { exact: true }).fill("E2eRecoveredPassword!2026")
    await page.getByLabel("Confirm password", { exact: true }).fill("E2eRecoveredPassword!2026")
    await page.getByRole("button", { name: "Update password" }).click()
    await expect(page.getByRole("heading", { name: "Patients", exact: true })).toBeVisible()
    await page.getByRole("button", { name: "Account menu" }).click()
    await page.getByRole("menuitem", { name: "Sign out" }).click()
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible()
    await page.reload()
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible()
  })

  test("an invitation URL opens setup before workspace access and saves the invited profile", async ({ page }) => {
    const email = `e2e.invited.${rand}@example.com`
    const headers = headersFor(serviceRoleKey)
    const generated = await page.request.post(`${apiUrl}/auth/v1/admin/generate_link`, {
      headers,
      data: { type: "invite", email, redirect_to: "http://localhost:5173/create-account" },
    })
    expect(generated.ok()).toBeTruthy()
    const { id, hashed_token } = await generated.json() as { id: string; hashed_token: string }
    extraUsers.add(id)
    const profile = await page.request.post(`${apiUrl}/rest/v1/users`, {
      headers, data: { id, full_name: "Invited E2E Staff" },
    })
    expect(profile.ok()).toBeTruthy()
    const membership = await page.request.post(`${apiUrl}/rest/v1/clinic_members`, {
      headers, data: { clinic_id: CLINIC_ID, user_id: id, role: "staff", status: "active" },
    })
    expect(membership.ok()).toBeTruthy()

    let releasePatients!: () => void
    const patientsModule = new Promise<void>((resolve) => { releasePatients = resolve })
    await page.route(/\/assets\/PatientsPage-[^/]+\.js$/, async (route) => {
      await patientsModule
      await route.continue()
    })
    await page.goto(`/create-account?token_hash=${encodeURIComponent(hashed_token)}&type=invite`)
    await expect(page.getByText(email, { exact: true })).toBeVisible()
    await expect(page.getByRole("navigation", { name: /navigation/i })).toHaveCount(0)
    await page.getByLabel(/full name/i).fill("E2E Completed Setup")
    await page.getByLabel("Password", { exact: true }).fill(password)
    await page.getByLabel(/confirm password/i).fill(password)
    await page.getByRole("button", { name: /complete setup/i }).click()
    try {
      await expect(page).toHaveURL(/\/patients$/)
      await expect(page.getByRole("heading", { name: "Create your account" })).toHaveCount(0)
    } finally {
      releasePatients()
    }
    await expect(page.getByRole("heading", { name: "Patients", exact: true })).toBeVisible()
    const persisted = await page.request.get(`${apiUrl}/rest/v1/users?id=eq.${id}&select=full_name`, { headers })
    expect(await persisted.json()).toEqual([{ full_name: "E2E Completed Setup" }])
  })

})
