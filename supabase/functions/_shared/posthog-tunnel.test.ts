import {
  assertEquals,
} from "jsr:@std/assert@1.0.19"
import {
  decideTunnelForward,
  extractPayloadToken,
  extractPayloadTokenFromBytes,
  tokenFromQueryString,
} from "./posthog-tunnel.ts"

const TOKEN = "phc_test-token-value"

Deno.test("tunnel forwards valid ingestion payloads", () => {
  const decision = decideTunnelForward({
    method: "POST",
    pathname: "/i/v0/e/",
    bodyBytes: 128,
    token: TOKEN,
    expectedToken: TOKEN,
  })
  assertEquals(decision.action, "forward")
})

Deno.test("tunnel accepts token-shaped batch payloads", () => {
  const decision = decideTunnelForward({
    method: "POST",
    pathname: "/batch/",
    bodyBytes: 128,
    token: TOKEN,
    expectedToken: TOKEN,
  })
  assertEquals(decision.action, "forward")
})

Deno.test("tunnel rejects unknown paths, wrong methods, oversize and bad tokens", () => {
  const base = {
    method: "POST",
    pathname: "/i/v0/e/",
    bodyBytes: 128,
    token: TOKEN,
    expectedToken: TOKEN,
  }
  assertEquals(
    decideTunnelForward({ ...base, pathname: "/admin/panel" }).action,
    "reject",
  )
  assertEquals(
    decideTunnelForward({ ...base, method: "GET" }).action,
    "reject",
  )
  // Read-only config endpoints forward over GET.
  assertEquals(
    decideTunnelForward({
      method: "GET",
      pathname: "/flags/",
      bodyBytes: 0,
      token: null,
      expectedToken: TOKEN,
    }).action,
    "forward",
  )
  assertEquals(
    decideTunnelForward({
      method: "GET",
      pathname: "/array/phc_whatever/config",
      bodyBytes: 0,
      token: null,
      expectedToken: TOKEN,
    }).action,
    "forward",
  )
  assertEquals(
    decideTunnelForward({
      method: "GET",
      pathname: "/api/surveys/?token=phc_x",
      bodyBytes: 0,
      token: null,
      expectedToken: TOKEN,
    }).action,
    "forward",
  )
  assertEquals(
    decideTunnelForward({
      method: "GET",
      pathname: "/static/1.461.0/web-vitals.js",
      bodyBytes: 0,
      token: null,
      expectedToken: TOKEN,
    }).action,
    "forward",
  )
  assertEquals(
    decideTunnelForward({ ...base, bodyBytes: 2 * 1024 * 1024 }).action,
    "reject",
  )
  assertEquals(
    decideTunnelForward({ ...base, token: "phc_other" }).action,
    "reject",
  )
  assertEquals(
    decideTunnelForward({ ...base, expectedToken: undefined }).action,
    "reject",
  )
})

Deno.test("tunnel forwards POST flags evaluation", () => {
  const decision = decideTunnelForward({
    method: "POST",
    pathname: "/flags/",
    bodyBytes: 128,
    token: TOKEN,
    expectedToken: TOKEN,
  })
  assertEquals(decision.action, "forward")
})

Deno.test("tunnel rejects dot-segment GET paths and non-boundary prefixes", () => {
  const base = { method: "GET", bodyBytes: 0, token: null, expectedToken: TOKEN }
  assertEquals(
    decideTunnelForward({ ...base, pathname: "/flags/../i/v0/e" }).action,
    "reject",
  )
  assertEquals(
    decideTunnelForward({ ...base, pathname: "/static/../admin" }).action,
    "reject",
  )
  assertEquals(
    decideTunnelForward({ ...base, pathname: "/flagsfoo" }).action,
    "reject",
  )
  assertEquals(
    decideTunnelForward({ ...base, pathname: "/flags" }).action,
    "forward",
  )
})

Deno.test("tunnel forwards POST logs ingestion", () => {
  const decision = decideTunnelForward({
    method: "POST",
    pathname: "/i/v1/logs",
    bodyBytes: 128,
    token: TOKEN,
    expectedToken: TOKEN,
  })
  assertEquals(decision.action, "forward")
})

Deno.test("extractPayloadTokenFromBytes finds a token nested in OTLP logs payloads", async () => {
  const otlp = {
    resourceLogs: [{
      resource: {
        attributes: [{ key: "api_key", value: { stringValue: TOKEN } }],
      },
      scopeLogs: [{ scope: { name: "dentallife-web" }, logRecords: [] }],
    }],
  }
  assertEquals(
    await extractPayloadTokenFromBytes(new TextEncoder().encode(JSON.stringify(otlp))),
    TOKEN,
  )
})

Deno.test("tokenFromQueryString reads the logs-transport token param", () => {
  assertEquals(tokenFromQueryString(`?token=${TOKEN}&x=1`), TOKEN)
  assertEquals(tokenFromQueryString(""), null)
  assertEquals(tokenFromQueryString("?other=1"), null)
})

Deno.test("extractPayloadToken reads plain and gzipped SDK envelopes", async () => {
  assertEquals(
    await extractPayloadToken(JSON.stringify({ api_key: TOKEN, batch: [] })),
    TOKEN,
  )
  const inner = JSON.stringify({
    api_key: TOKEN,
    batch: [{ event: "$exception", properties: { token: TOKEN } }],
  })
  const gzipped = await new Response(
    new Blob([inner]).stream().pipeThrough(new CompressionStream("gzip")),
  ).arrayBuffer()
  let binary = ""
  for (const byte of new Uint8Array(gzipped)) {
    binary += String.fromCharCode(byte)
  }
  const envelope = JSON.stringify({
    data: btoa(binary),
    compression: "gzip",
  })
  assertEquals(await extractPayloadToken(envelope), TOKEN)
  assertEquals(await extractPayloadToken("{not json"), null)
  assertEquals(
    await extractPayloadToken(JSON.stringify({ batch: [] })),
    null,
  )
})

Deno.test("extractPayloadTokenFromBytes reads raw gzipped SDK bodies", async () => {
  const inner = JSON.stringify({
    api_key: TOKEN,
    batch: [{ event: "$exception", properties: { token: TOKEN } }],
  })
  const gzipped = new Uint8Array(
    await new Response(
      new Blob([inner]).stream().pipeThrough(new CompressionStream("gzip")),
    ).arrayBuffer(),
  )
  assertEquals(await extractPayloadTokenFromBytes(gzipped), TOKEN)
  // Plain JSON bytes still work.
  assertEquals(
    await extractPayloadTokenFromBytes(new TextEncoder().encode(inner)),
    TOKEN,
  )
  // Garbage bytes yield no token.
  assertEquals(
    await extractPayloadTokenFromBytes(new Uint8Array([0, 1, 2, 3])),
    null,
  )
})
