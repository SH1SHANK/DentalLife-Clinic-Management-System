import { expect, test, type Page } from "@playwright/test"
import {
  cleanupAdmin,
  seedAdmin,
  signIn as signInWithCreds,
} from "./auth-helper"
import { isLoopbackHostname } from "../guard/test-environment.ts"

/**
 * Regression guard for the upload picker activation path: each choice
 * button must synchronously open a native file chooser. Runs on the
 * WebKit project (Desktop Safari device) — not iOS Safari, but the
 * same engine class whose label-activation cancellation originally
 * presented as "tap does nothing". Desktop Chromium cannot reproduce
 * that class; this spec exists so it cannot regress silently.
 */

const PNG_1PX = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=",
  "base64",
)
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

async function signIn(page: Page) {
  await signInWithCreds(page, admin.email, admin.password)
}

async function openChoiceDialog(page: Page) {
  await signIn(page)
  await page.goto("/patients/new")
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
