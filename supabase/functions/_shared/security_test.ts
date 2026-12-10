import { assert, assertEquals } from "@std/assert"
import { corsHeaders, logEvent, sanitizeErrorClass } from "./clinic-edge.ts"
import {
  decryptRefreshToken,
  encryptRefreshToken,
  hashState,
} from "./google-calendar.ts"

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

  assertEquals(
    corsFor("http://localhost:5173")["Access-Control-Allow-Origin"],
    "http://localhost:5173",
  )
  assertEquals(
    corsFor("http://127.0.0.1:3000")["Access-Control-Allow-Origin"],
    "http://127.0.0.1:3000",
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

Deno.test("oauth state hashing is deterministic and collision-free", async () => {
  const first = await hashState("state-value")
  assertEquals(first, await hashState("state-value"))
  assert(first !== await hashState("state-value-2"))
})

Deno.test("refresh token encryption round-trips and rejects tampering", async () => {
  const key = new Uint8Array(32).map((_, index) => index + 1)
  Deno.env.set(
    "GOOGLE_TOKEN_ENCRYPTION_KEY",
    btoa(String.fromCharCode(...key)),
  )
  const { encrypted, iv } = await encryptRefreshToken("refresh-token-value")
  assertEquals(
    await decryptRefreshToken(encrypted, iv),
    "refresh-token-value",
  )

  let failed = false
  try {
    const tampered = `${encrypted.slice(0, -2)}AA`
    await decryptRefreshToken(tampered, iv)
  } catch {
    failed = true
  }
  assert(failed)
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
  assertEquals(sanitizeErrorClass(new Error("Queue unavailable")), "queue_unavailable")
  assertEquals(sanitizeErrorClass(new Error("Google API 503")), "transient_external")
  assertEquals(sanitizeErrorClass(new Error("Unexpected crash")), "internal_error")
})
