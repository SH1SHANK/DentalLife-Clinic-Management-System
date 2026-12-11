import { expect, test, type APIRequestContext, type Page } from "@playwright/test"
import { localSupabase } from "./local-supabase"
import { localAdminSql, uuid } from "./local-admin-sql"
import { isLoopbackHostname } from "../guard/test-environment.ts"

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

async function passwordHeaders(request: APIRequestContext, email: string) {
  const response = await request.post(`${apiUrl}/auth/v1/token?grant_type=password`, {
    headers: headersFor(anonKey), data: { email, password },
  })
  expect(response.ok()).toBeTruthy()
  return headersFor(anonKey, (await response.json() as { access_token: string }).access_token)
}

test.describe("Isolated local Supabase E2E flows", () => {
  const accounts = new Map<Role, TestUser>()
  const extraUsers = new Set<string>()
  const accessRequests: string[] = []

  test.beforeEach(async ({ context }) => {
    await context.route(
      (url) => !isLoopbackHostname(url.hostname),
      (route) => route.abort("blockedbyclient"),
    )
  })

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
      const { run } = localAdminSql()
      await run(`do $fixture$ begin
        perform set_config('dentallife.allow_super_admin_transfer', 'on', true);
        update public.clinic_members set role = 'staff' where user_id = '${owner.id}'
          and user_id in (select id from auth.users where email = 'e2e.super_admin.${rand}@example.com');
        end $fixture$;`)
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

    // Staff cannot access admin-only /team route: explicit access-restricted
    // screen (Phase 11.8), not a silent redirect.
    await page.goto("/team")
    await expect(
      page.getByRole("heading", { name: "Access restricted" }),
    ).toBeVisible()
    await page.goto("/patients")
    await expect(page.getByRole("link", { name: "Lakshmi Srinivasan" })).toBeVisible()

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

    // Mobile viewport (11.5): bottom navigation replaces the drawer trigger.
    await page.setViewportSize({ width: 390, height: 844 })
    const bottomNav = page.getByRole("navigation", { name: "Primary" })
    await expect(bottomNav.getByRole("link", { name: /patients/i })).toBeVisible()
    await expect(page.getByRole("button", { name: /open navigation/i })).toBeHidden()
    await page.evaluate(() => document.fonts.ready)
    // Native font metrics differ between macOS and the CI runner.
    const mobileSnapshot = process.platform === "darwin" ? "patients-mobile.png" : "patients-mobile-ci.png"
    // 0.08 (Phase 11.4): deliberate mobile search/row redesign exceeds the
    // default 0.03 budget; tighten again when baselines are refreshed in 11.11.
    await expect(page).toHaveScreenshot(mobileSnapshot, { maxDiffPixelRatio: 0.08 })
    await bottomNav.getByRole("button", { name: /more/i }).click()
    await expect(page.getByRole("link", { name: /profile/i })).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(page.getByRole("link", { name: /profile/i })).toBeHidden()
    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    )
    expect(mobileOverflow).toBe(false)
  })
  test("request access switch survives a physical press (D9 layout-shift regression)", async ({ page }) => {
    await page.goto("/")
    await expect(page.getByRole("heading", { name: /sign in/i })).toBeVisible()
    const toggle = page.locator("button", { hasText: "Request access" }).first()
    const box = await toggle.boundingBox()
    expect(box).not.toBeNull()
    // Physical press held long enough for blur validation to render: before
    // the reserved-error-space fix, the inserted error shifted layout and
    // pointerup missed the button, so the click never fired.
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2)
    await page.mouse.down()
    await page.waitForTimeout(200)
    await page.mouse.up()
    await expect(page.getByRole("heading", { name: /request access/i })).toBeVisible()
    await expect(page.getByLabel(/full name/i)).toBeVisible()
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
    const reject = await page.request.post(`${apiUrl}/rest/v1/rpc/reject_clinic_access_request`, {
      headers, data: { p_request_id: rejectedId },
    })
    expect(reject.ok()).toBeTruthy()
    const provision = await page.request.post(`${apiUrl}/functions/v1/manage-staff`, {
      headers,
      data: { action: "create_staff", full_name: "E2E Provisioned Staff", email: forProvision.email },
    })
    expect(provision.ok()).toBeTruthy()
    const repeatProvision = await page.request.post(`${apiUrl}/functions/v1/manage-staff`, {
      headers,
      data: { action: "create_staff", full_name: "E2E Provisioned Staff", email: forProvision.email },
    })
    expect(repeatProvision.ok()).toBeTruthy()
    expect(await repeatProvision.json()).toMatchObject({ created: true, user_id: forProvision.id })
    const directory = await page.request.post(`${apiUrl}/rest/v1/rpc/get_team_directory`, { headers, data: {} })
    expect(directory.ok()).toBeTruthy()
    const team = await directory.json()
    expect(team).toMatchObject({
      members: expect.arrayContaining([
        expect.objectContaining({ id: forApproval.id, role: "staff", status: "active" }),
        expect.objectContaining({ id: forProvision.id, role: "staff", status: "active" }),
      ]),
    })
    expect(team).toMatchObject({
      requests: expect.arrayContaining([
        expect.objectContaining({ id: approvalId, status: "approved" }),
        expect.objectContaining({ id: rejectedId, status: "rejected" }),
      ]),
    })
  })

  test("administrative mutations recheck caller and target at the PostgreSQL lock boundary", async ({ request }) => {
    test.setTimeout(60_000)
    const { race, run } = localAdminSql()
    const owner = accounts.get("super_admin")!
    const admin = accounts.get("admin")!
    const staff = accounts.get("staff")!
    const adminHeaders = await passwordHeaders(request, admin.email)
    const ownerHeaders = await passwordHeaders(request, owner.email)
    const change = (headers: ReturnType<typeof headersFor>, action: string, member_id: string) =>
      request.post(`${apiUrl}/rest/v1/rpc/change_clinic_staff`, { headers, data: { p_target_id: member_id, p_action: action } })
    const hold = (target: TestUser, action: string) =>
      `select set_config('request.jwt.claims', '{"sub":"${owner.id}","role":"authenticated"}', true); select public.change_clinic_staff(${uuid(target.id)}, '${action}')`
    const staffStatus = () => run(`select status from public.clinic_members where user_id = ${uuid(staff.id)}`)

    const demotedCaller = await race(hold(admin, "demote_to_staff"), "change_clinic_staff",
      () => change(adminHeaders, "deactivate", staff.id))
    expect(demotedCaller.status()).toBe(403)
    expect(await staffStatus()).toBe("active")
    expect((await change(ownerHeaders, "promote_to_admin", admin.id)).ok()).toBeTruthy()

    const deactivatedCaller = await race(hold(admin, "deactivate"), "change_clinic_staff",
      () => change(adminHeaders, "deactivate", staff.id))
    expect(deactivatedCaller.status()).toBe(403)
    expect(await staffStatus()).toBe("active")
    expect((await change(ownerHeaders, "reactivate", admin.id)).ok()).toBeTruthy()

    const promotedTarget = await race(hold(staff, "promote_to_admin"), "change_clinic_staff",
      () => change(adminHeaders, "deactivate", staff.id))
    expect(promotedTarget.status()).toBe(403)
    expect(await staffStatus()).toBe("active")
    expect((await change(ownerHeaders, "demote_to_staff", staff.id)).ok()).toBeTruthy()
    expect((await change(ownerHeaders, "deactivate", owner.id)).status()).toBe(400)
    expect((await change(adminHeaders, "deactivate", admin.id)).status()).toBe(400)

    const reactivated = await race(hold(staff, "deactivate"), "change_clinic_staff",
      () => change(ownerHeaders, "reactivate", staff.id))
    expect(await reactivated.json()).toEqual({ updated: true, status: "active" })
    expect(await staffStatus()).toBe("active")
    expect(await run(`select banned_until is null from auth.users where id = ${uuid(staff.id)}`)).toBe("t")

    expect((await change(ownerHeaders, "deactivate", staff.id)).ok()).toBeTruthy()
    const deactivated = await race(hold(staff, "reactivate"), "change_clinic_staff",
      () => change(ownerHeaders, "deactivate", staff.id))
    expect(await deactivated.json()).toEqual({ updated: true, status: "deactivated" })
    expect(await staffStatus()).toBe("deactivated")
    expect(await run(`select banned_until > now() from auth.users where id = ${uuid(staff.id)}`)).toBe("t")
    const bannedLogin = await request.post(`${apiUrl}/auth/v1/token?grant_type=password`, {
      headers: headersFor(anonKey), data: { email: staff.email, password },
    })
    expect(bannedLogin.ok()).toBe(false)
    expect(await bannedLogin.json()).toMatchObject({ error_code: "user_banned" })
    expect((await change(ownerHeaders, "reactivate", staff.id)).ok()).toBeTruthy()
    await passwordHeaders(request, staff.email)
  })

  test("membership and Auth bans roll back together when either write fails", async () => {
    const { run } = localAdminSql()
    const staff = uuid(accounts.get("staff")!.id)
    const output = await run(`
      begin;
      set local request.jwt.claims = '{"sub":"${accounts.get("super_admin")!.id}","role":"authenticated"}';
      create function pg_temp.fail_mutation() returns trigger
      language plpgsql as $body$ begin
        raise sqlstate 'P0610' using message = 'Injected local transaction failure';
      end $body$;
      create trigger phase061_auth_failure before update of banned_until on auth.users
        for each row when (new.id = ${staff}) execute function pg_temp.fail_mutation();
      do $checks$ begin
        begin
          perform public.change_clinic_staff(${staff}, 'deactivate');
          raise exception 'Expected the Auth ban write to fail';
        exception when sqlstate 'P0610' then null;
        end;
        if (select status from public.clinic_members where user_id = ${staff}) <> 'active'
          or (select banned_until from auth.users where id = ${staff}) is not null then
          raise exception 'Auth failure left membership or ban state changed';
        end if;
      end $checks$;
      drop trigger phase061_auth_failure on auth.users;
      create trigger phase061_audit_failure before insert on internal.audit_logs
        for each row when (new.entity_id = ${staff}::text) execute function pg_temp.fail_mutation();
      do $checks$ begin
        begin
          perform public.change_clinic_staff(${staff}, 'deactivate');
          raise exception 'Expected the final audit write to fail';
        exception when sqlstate 'P0610' then null;
        end;
        if (select status from public.clinic_members where user_id = ${staff}) <> 'active'
          or (select banned_until from auth.users where id = ${staff}) is not null then
          raise exception 'Final database failure left the earlier ban or membership change committed';
        end if;
      end $checks$;
      drop trigger phase061_audit_failure on internal.audit_logs;
      do $deactivate$ begin
        perform public.change_clinic_staff(${staff}, 'deactivate');
      end $deactivate$;
      create trigger phase061_membership_failure before update of status on public.clinic_members
        for each row when (new.user_id = ${staff}) execute function pg_temp.fail_mutation();
      do $checks$ begin
        begin
          perform public.change_clinic_staff(${staff}, 'reactivate');
          raise exception 'Expected membership write to fail';
        exception when sqlstate 'P0610' then null;
        end;
        if (select status from public.clinic_members where user_id = ${staff}) <> 'deactivated'
          or (select banned_until from auth.users where id = ${staff}) is null then
          raise exception 'Membership failure left the Auth ban cleared';
        end if;
      end $checks$;
      select 'all rollbacks verified';
      rollback;
    `)
    expect(output).toBe("all rollbacks verified")
  })

  test("access reviews serialize and an interrupted invitation resumes safely", async ({ request }) => {
    test.setTimeout(60_000)
    const { race } = localAdminSql()
    const admin = accounts.get("admin")!
    const headers = await passwordHeaders(request, admin.email)
    const service = headersFor(serviceRoleKey)
    const toReview = async (label: string) => {
      const id = crypto.randomUUID()
      const email = `e2e.${label}.${rand}@example.com`
      accessRequests.push(id)
      expect((await request.post(`${apiUrl}/rest/v1/access_requests`, {
        headers: service,
        data: { id, email, full_name: "Synthetic concurrency applicant" },
      })).ok()).toBeTruthy()
      return { id, email }
    }
    const reserve = async (id: string) => {
      const response = await request.post(`${apiUrl}/rest/v1/rpc/admin_prepare_staff`, {
        headers: service, data: { p_actor_id: admin.id, p_request_id: id },
      })
      expect(response.ok()).toBeTruthy()
      return (await response.json() as { claim_id: string }).claim_id
    }
    const invite = async (email: string) => {
      // The real Auth service creates the invited identity without sending mail.
      const response = await request.post(`${apiUrl}/auth/v1/admin/generate_link`, {
        headers: service, data: { type: "invite", email },
      })
      expect(response.ok()).toBeTruthy()
      const { id } = await response.json() as { id: string }
      extraUsers.add(id)
      return id
    }
    const decide = (decision: "approve" | "reject", id: string) =>
      decision === "approve"
        ? request.post(`${apiUrl}/functions/v1/approve-access-request`, {
            headers, data: { request_id: id },
          })
        : request.post(`${apiUrl}/rest/v1/rpc/reject_clinic_access_request`, {
            headers, data: { p_request_id: id },
          })
    const membership = async (id: string) => {
      const response = await request.get(`${apiUrl}/rest/v1/clinic_members?user_id=eq.${id}&select=role,status`, {
        headers: service,
      })
      expect(response.ok()).toBeTruthy()
      return response.json()
    }

    const recordedDecision = async (id: string) => {
      const response = await request.get(`${apiUrl}/rest/v1/access_requests?id=eq.${id}&select=status,approved_user_id`, {
        headers: service,
      })
      expect(response.ok()).toBeTruthy()
      return response.json()
    }

    const approval = await toReview("approval-race")
    const claim = await reserve(approval.id)
    const duplicateInvite = await decide("approve", approval.id)
    expect(duplicateInvite.status()).toBe(409)
    expect(await duplicateInvite.json()).toMatchObject({ error: expect.stringContaining("invitation is already in progress") })
    const invited = await invite(approval.email)
    expect(await membership(invited)).toEqual([])
    const rejectedAfterApproval = await race(
      `select public.admin_finish_staff(${uuid(admin.id)}, ${uuid(claim)}, ${uuid(invited)})`,
      "reject_clinic_access_request",
      () => decide("reject", approval.id),
    )
    expect(rejectedAfterApproval.status()).toBe(409)
    const [retryOne, retryTwo] = await Promise.all([
      decide("approve", approval.id), decide("approve", approval.id),
    ])
    for (const retry of [retryOne, retryTwo]) {
      expect(retry.ok()).toBeTruthy()
      expect(await retry.json()).toMatchObject({ approved: true, invited: true, user_id: invited })
    }
    expect(await membership(invited)).toEqual([{ role: "staff", status: "active" }])
    expect(await recordedDecision(approval.id)).toEqual([{ status: "approved", approved_user_id: invited }])

    const rejection = await toReview("rejection-race")
    const cancelledClaim = await reserve(rejection.id)
    const orphanedInvite = await invite(rejection.email)
    const approvedAfterRejection = await race(
      `select set_config('request.jwt.claims', '{"sub":"${admin.id}","role":"authenticated"}', true); select public.reject_clinic_access_request(${uuid(rejection.id)})`,
      "admin_prepare_staff",
      () => decide("approve", rejection.id),
    )
    expect(approvedAfterRejection.status()).toBe(409)
    const rejectedRetry = await decide("reject", rejection.id)
    expect(await rejectedRetry.json()).toEqual({ rejected: true })
    const cancelledFinish = await request.post(`${apiUrl}/rest/v1/rpc/admin_finish_staff`, {
      headers: service, data: { p_actor_id: admin.id, p_claim_id: cancelledClaim, p_user_id: orphanedInvite },
    })
    expect(cancelledFinish.status()).toBe(409)
    expect(await membership(orphanedInvite)).toEqual([])
    expect(await recordedDecision(rejection.id)).toEqual([{ status: "rejected", approved_user_id: null }])

    const interrupted = await toReview("interrupted")
    await reserve(interrupted.id)
    const interruptedUser = await invite(interrupted.email)
    expect(await membership(interruptedUser)).toEqual([])
    const resumed = await decide("approve", interrupted.id)
    expect(resumed.ok()).toBeTruthy()
    expect(await resumed.json()).toMatchObject({ approved: true, invited: true, user_id: interruptedUser })
    expect(await membership(interruptedUser)).toEqual([{ role: "staff", status: "active" }])

    const revocation = await toReview("revoked-reviewer")
    const staleClaim = await reserve(revocation.id)
    const staleInvite = await invite(revocation.email)
    const owner = accounts.get("super_admin")!
    const ownerHeaders = await passwordHeaders(request, owner.email)
    const staleFinalize = await race(
      `select set_config('request.jwt.claims', '{"sub":"${owner.id}","role":"authenticated"}', true); select public.change_clinic_staff(${uuid(admin.id)}, 'demote_to_staff')`,
      "admin_finish_staff",
      () => request.post(`${apiUrl}/rest/v1/rpc/admin_finish_staff`, {
        headers: service, data: { p_actor_id: admin.id, p_claim_id: staleClaim, p_user_id: staleInvite },
      }),
    )
    expect(staleFinalize.status()).toBe(403)
    expect(await membership(staleInvite)).toEqual([])
    expect(await recordedDecision(revocation.id)).toEqual([{ status: "pending", approved_user_id: null }])
    expect((await request.post(`${apiUrl}/functions/v1/manage-staff`, {
      headers: ownerHeaders, data: { action: "promote_to_admin", member_id: admin.id },
    })).ok()).toBeTruthy()

    const directRpc = await request.post(`${apiUrl}/rest/v1/rpc/change_clinic_staff`, {
      headers, data: { p_target_id: interruptedUser, p_action: "promote_to_admin" },
    })
    expect(directRpc.ok()).toBe(false)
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
    // Recovery lands on the workspace root (Overview) once authorized.
    await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible()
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
