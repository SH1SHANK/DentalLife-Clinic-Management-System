import { execFileSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import { resolve } from "node:path"
import { pathToFileURL } from "node:url"
import { chromium } from "@playwright/test"

const stack = process.env.SUPABASE_STACK
if (!stack) throw new Error("Set SUPABASE_STACK to a disposable, canonically seeded local stack.")

const app = resolve(process.argv[2] ?? ".")
const status = execFileSync("supabase", ["status", "--stack", stack, "--output-format", "json"], {
  cwd: app,
  encoding: "utf8",
  stdio: ["ignore", "pipe", "ignore"],
})
const { env } = JSON.parse(status)
const api = new URL(env.API_URL)
if (api.protocol !== "http:" || api.hostname !== "127.0.0.1" || !env.ANON_KEY || !env.SERVICE_ROLE_KEY) {
  throw new Error("The benchmark requires local Supabase credentials and a loopback API.")
}

process.env.VITE_SUPABASE_URL = api.origin
process.env.VITE_SUPABASE_ANON_KEY = env.ANON_KEY
execFileSync("npm", ["run", "build:test"], { cwd: app, stdio: "ignore" })
const { preview } = await import(pathToFileURL(resolve(app, "node_modules/vite/dist/node/index.js")).href)

async function fixtureRequest(method, route, body) {
  const response = await fetch(new URL(route, api), {
    method,
    headers: {
      apikey: env.SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.SERVICE_ROLE_KEY}`,
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!response.ok) throw new Error(`Local benchmark fixture request failed with ${response.status}`)
  const payload = await response.text()
  return payload ? JSON.parse(payload) : null
}

function median(samples) {
  return [...samples].sort((a, b) => a - b)[Math.floor(samples.length / 2)]
}

const email = `phase10-benchmark-${randomUUID()}@example.com`
const password = `Bench${randomUUID()}!A9`
const user = await fixtureRequest("POST", "/auth/v1/admin/users", { email, password, email_confirm: true })
let browser
let server

try {
  await fixtureRequest("POST", "/rest/v1/users", { id: user.id, full_name: "Synthetic Benchmark Admin" })
  await fixtureRequest("POST", "/rest/v1/clinic_members", {
    clinic_id: "00000000-0000-0000-0000-000000000001",
    user_id: user.id,
    role: "admin",
    status: "active",
  })

  server = await preview({
    root: app,
    configFile: resolve(app, "vite.test.config.ts"),
    preview: { host: "127.0.0.1", port: 4188, strictPort: true },
  })
  browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(10000)
  const origin = "http://127.0.0.1:4188"
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url())
    if (url.origin === origin || url.origin === api.origin) await route.continue()
    else await route.abort()
  })
  page.on("response", (response) => {
    const url = new URL(response.url())
    if (url.origin === api.origin && response.status() >= 400) {
      console.error(`Local API response ${response.status()} ${url.pathname}`)
    }
  })

  await page.goto(`${origin}/patients`)
  await page.getByLabel(/email/i).fill(email)
  await page.getByLabel("Password", { exact: true }).fill(password)
  await page.getByRole("button", { name: /sign in/i }).click()
  const patient = page.getByRole("link", { name: "Lakshmi Srinivasan", exact: true })
  const overview = page.getByRole("link", { name: "Overview", exact: true })
  const directory = page.getByRole("link", { name: "Patients", exact: true })
  const loadedDashboard = page.getByText("Active patients", { exact: true })
  await patient.waitFor()
  await overview.click()
  await loadedDashboard.waitFor()

  const patientTimes = []
  const dashboardTimes = []
  const dashboardRequests = []
  const dashboardEndpoints = new Set()
  const cdp = await page.context().newCDPSession(page)
  const dashboardHeapBytes = []

  for (let sample = 0; sample < 7; sample++) {
    const patientsStarted = performance.now()
    await directory.click()
    await patient.waitFor()
    patientTimes.push(performance.now() - patientsStarted)

    let reads = 0
    function countReads(request) {
      const url = new URL(request.url())
      if (url.origin === api.origin && request.method() !== "OPTIONS" &&
          (url.pathname.startsWith("/rest/v1/") || url.pathname.startsWith("/functions/v1/"))) {
        reads++
        dashboardEndpoints.add(url.pathname)
      }
    }
    page.on("request", countReads)
    const dashboardStarted = performance.now()
    await overview.click()
    await loadedDashboard.waitFor()
    dashboardTimes.push(performance.now() - dashboardStarted)
    page.off("request", countReads)
    dashboardRequests.push(reads)

    await cdp.send("HeapProfiler.collectGarbage")
    dashboardHeapBytes.push((await cdp.send("Runtime.getHeapUsage")).usedSize)
  }

  console.log(JSON.stringify({
    samples: patientTimes.length,
    patientsMs: median(patientTimes),
    dashboardMs: median(dashboardTimes),
    dashboardRequests,
    dashboardEndpoints: [...dashboardEndpoints].sort(),
    dashboardHeapBytes: median(dashboardHeapBytes),
  }, null, 2))
} finally {
  await browser?.close()
  await server?.close()
  await fixtureRequest("DELETE", `/auth/v1/admin/users/${user.id}`)
}
