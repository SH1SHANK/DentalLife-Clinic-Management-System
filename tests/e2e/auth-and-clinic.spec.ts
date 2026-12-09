import { execFileSync } from "node:child_process"
import { expect, test } from "@playwright/test"

function getLocalSupabaseConfig() {
  if (
    process.env.E2E_SUPABASE_URL &&
    process.env.E2E_SUPABASE_SERVICE_ROLE_KEY
  ) {
    return {
      apiUrl: process.env.E2E_SUPABASE_URL,
      serviceRoleKey: process.env.E2E_SUPABASE_SERVICE_ROLE_KEY,
    }
  }
  const raw = execFileSync("supabase", ["status", "--output-format", "json"], {
    encoding: "utf8",
  })
  const parsed = JSON.parse(raw) as {
    env?: { API_URL?: string; SERVICE_ROLE_KEY?: string }
  }
  return {
    apiUrl: parsed.env?.API_URL ?? "",
    serviceRoleKey: parsed.env?.SERVICE_ROLE_KEY ?? "",
  }
}

const CLINIC_ID = "00000000-0000-0000-0000-000000000001"

test.describe("Isolated local Supabase E2E flows", () => {
  const { apiUrl, serviceRoleKey } = getLocalSupabaseConfig()
  const testEmail = `e2e.staff.${Date.now()}@example.com`
  const testPassword = "E2eTestPassword!2026"
  let createdUserId: string | null = null

  test.beforeAll(async ({ request }) => {
    const createRes = await request.post(`${apiUrl}/auth/v1/admin/users`, {
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        "Content-Type": "application/json",
      },
      data: {
        email: testEmail,
        password: testPassword,
        email_confirm: true,
      },
    })
    expect(createRes.ok()).toBeTruthy()
    const created = (await createRes.json()) as { id: string }
    createdUserId = created.id

    const userRes = await request.post(`${apiUrl}/rest/v1/users`, {
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      data: {
        id: createdUserId,
        full_name: "E2E Staff Doctor",
        designation: "Dentist",
      },
    })
    expect(userRes.ok()).toBeTruthy()

    const memberRes = await request.post(`${apiUrl}/rest/v1/clinic_members`, {
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      data: {
        clinic_id: CLINIC_ID,
        user_id: createdUserId,
        role: "staff",
        status: "active",
      },
    })
    expect(memberRes.ok()).toBeTruthy()
  })

  test.afterAll(async ({ request }) => {
    if (!createdUserId) return
    await request.delete(`${apiUrl}/auth/v1/admin/users/${createdUserId}`, {
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
      },
    })
  })

  test("unauthenticated visitor sees sign-in gate, staff signs in, views seeded patients, and is blocked from /team", async ({
    page,
  }) => {
    await page.goto("/patients")
    await expect(page.getByRole("heading", { name: /sign in/i })).toBeVisible()

    await page.getByLabel(/email/i).fill(testEmail)
    await page.getByLabel("Password", { exact: true }).fill(testPassword)
    await page.getByRole("button", { name: /^sign in$/i }).click()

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
})
