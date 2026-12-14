import { assert, assertEquals } from "@std/assert"
import { corsHeaders, logEvent, sanitizeErrorClass } from "./clinic-edge.ts"

const PROD_ORIGIN = "https://clinic.example"

function originRequest(origin?: string): Request {
  const headers = new Headers()
  if (origin) headers.set("origin", origin)
  return new Request("https://functions.test/endpoint", { headers })
}

function corsFor(origin?: string): Record<string, string> {
  return corsHeaders(originRequest(origin)) as Record<string, string>
}

Deno.test("cors echoes configured, loopback, and extra origins only", () => {
  Deno.env.set("DENTALLIFE_APP_URL", PROD_ORIGIN)
  Deno.env.set(
    "DENTALLIFE_ALLOWED_ORIGINS",
    "https://staff.example, http://insecure.example",
  )

  const allowed = corsFor(PROD_ORIGIN)
  assertEquals(allowed["Access-Control-Allow-Origin"], PROD_ORIGIN)
  assertEquals(allowed.Vary, "Origin")

  // Loopback origins are NOT trusted when the app origin is production.
  assertEquals(
    corsFor("http://localhost:5173")["Access-Control-Allow-Origin"],
    PROD_ORIGIN,
  )
  assertEquals(
    corsFor("http://127.0.0.1:3000")["Access-Control-Allow-Origin"],
    PROD_ORIGIN,
  )
  assertEquals(
    corsFor("https://staff.example")["Access-Control-Allow-Origin"],
    "https://staff.example",
  )

  // Unknown and insecure origins are never echoed.
  assertEquals(
    corsFor("https://evil.example")["Access-Control-Allow-Origin"],
    PROD_ORIGIN,
  )
  assertEquals(
    corsFor("http://insecure.example")["Access-Control-Allow-Origin"],
    PROD_ORIGIN,
  )
})

Deno.test("cors falls back to empty when no origin is configured", () => {
  const previous = Deno.env.get("DENTALLIFE_APP_URL")
  Deno.env.delete("DENTALLIFE_APP_URL")
  Deno.env.delete("DENTALLIFE_ALLOWED_ORIGINS")
  try {
    assertEquals(
      corsFor("https://evil.example")["Access-Control-Allow-Origin"],
      "",
    )
  } finally {
    if (previous) Deno.env.set("DENTALLIFE_APP_URL", previous)
  }
})

Deno.test("structured logs redact sensitive fields", () => {
  const lines: string[] = []
  const original = console.info
  console.info = (line: string) => lines.push(String(line))
  try {
    logEvent("info", "test_event", {
      email: "secret@example.com",
      authorization: "Bearer abc",
      processed: 3,
    })
  } finally {
    console.info = original
  }
  assert(lines.length === 1)
  assert(lines[0].includes('"email":"[redacted]"'))
  assert(lines[0].includes('"authorization":"[redacted]"'))
  assert(!lines[0].includes("secret@example.com"))
  assert(lines[0].includes('"processed":3'))
})

Deno.test("structured logs redact clinical, cookie, and credential fields", () => {
  const lines: string[] = []
  const original = console.warn
  console.warn = (line: string) => lines.push(String(line))
  try {
    logEvent("warn", "telemetry_redaction_test", {
      cookie: "sid=xyz",
      credential: "priv-key",
      diagnosis: "acute pulpitis",
      clinical_notes: "sensitive chart",
      duration_ms: 12,
    }, "req-94-log")
  } finally {
    console.warn = original
  }
  assertEquals(lines.length, 1)
  assert(lines[0].includes('"request_id":"req-94-log"'))
  assert(lines[0].includes('"cookie":"[redacted]"'))
  assert(lines[0].includes('"credential":"[redacted]"'))
  assert(lines[0].includes('"diagnosis":"[redacted]"'))
  assert(lines[0].includes('"clinical_notes":"[redacted]"'))
  assert(!lines[0].includes("acute pulpitis"))
  assert(lines[0].includes('"duration_ms":12'))
})

Deno.test("sanitizeErrorClass categorizes failures without leaking raw messages", () => {
  assertEquals(sanitizeErrorClass(new Error("Request timeout aborted")), "timeout")
  assertEquals(sanitizeErrorClass(new Error("Google authorization expired or was revoked")), "permanent_auth")
  assertEquals(sanitizeErrorClass(new Error("Storage bucket unavailable")), "storage_error")
  assertEquals(sanitizeErrorClass(new Error("Google API 503")), "transient_external")
  assertEquals(sanitizeErrorClass(new Error("Unexpected crash")), "internal_error")
})


Deno.test("requireClinicMember enforces active membership server-side", async () => {
  Deno.env.set("SUPABASE_URL", "http://local.test")
  Deno.env.set("SUPABASE_ANON_KEY", "anon-key")
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "service-key")
  const { requireClinicMember, requireClinicAdmin, ClinicAuthError } = await import("./clinic-edge.ts")

  const roles = new Map<string, string>([
    ["u-staff", "staff"],
    ["u-admin", "admin"],
  ])
  const originalFetch = globalThis.fetch
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
    const auth = headers.get("authorization") ?? ""
    const tokenUser = auth.startsWith("Bearer token-") ? auth.slice("Bearer token-".length) : null
    if (url.includes("/auth/v1/user")) {
      if (tokenUser && roles.has(tokenUser)) {
        return Response.json({
          id: tokenUser,
          email: `${tokenUser}@clinic.test`,
          email_confirmed_at: new Date().toISOString(),
          aud: "authenticated",
          app_metadata: {},
          user_metadata: {},
          created_at: new Date().toISOString(),
        })
      }
      return Response.json({ message: "invalid JWT" }, { status: 401 })
    }
    if (url.includes("/rest/v1/staff")) {
      const parsed = new URL(url)
      const idParam = parsed.searchParams.get("id") ?? ""
      const userId = idParam.replace("eq.", "")
      const role = roles.get(userId)
      return Response.json(role ? [{ role }] : [])
    }
    return originalFetch(input as never, init)
  }) as typeof fetch

  const requestFor = (token: string) =>
    new Request("http://local.test/functions/v1/x", { method: "POST", headers: { authorization: `Bearer ${token}` } })

  try {
    const staff = await requireClinicMember(requestFor("token-u-staff"))
    assertEquals(staff.role, "staff")

    let deniedStatus = 0
    try {
      await requireClinicAdmin(requestFor("token-u-staff"))
    } catch (error) {
      assert(error instanceof ClinicAuthError)
      deniedStatus = (error as InstanceType<typeof ClinicAuthError>).status
    }
    assertEquals(deniedStatus, 403)

    const admin = await requireClinicAdmin(requestFor("token-u-admin"))
    assertEquals(admin.role, "admin")

    let nonMemberStatus = 0
    try {
      await requireClinicMember(requestFor("token-u-unknown"))
    } catch (error) {
      assert(error instanceof ClinicAuthError)
      nonMemberStatus = (error as InstanceType<typeof ClinicAuthError>).status
    }
    // Unknown user: Auth lookup fails (401) before membership is consulted,
    // and either way no clinical access is granted.
    assertEquals(nonMemberStatus, 401)
  } finally {
    globalThis.fetch = originalFetch
  }
})

Deno.test("cors echoes loopback origins only for loopback app deployments", () => {
  Deno.env.set("DENTALLIFE_APP_URL", "http://localhost:5173")
  Deno.env.delete("DENTALLIFE_ALLOWED_ORIGINS")
  try {
    assertEquals(
      corsFor("http://localhost:5173")["Access-Control-Allow-Origin"],
      "http://localhost:5173",
    )
    assertEquals(
      corsFor("https://evil.example")["Access-Control-Allow-Origin"],
      "http://localhost:5173",
    )
  } finally {
    Deno.env.set("DENTALLIFE_APP_URL", PROD_ORIGIN)
  }
})
