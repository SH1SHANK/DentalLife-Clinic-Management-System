import {
  assertEquals,
} from "jsr:@std/assert@1.0.19"
import { decideTunnelForward } from "./posthog-tunnel.ts"

const TOKEN = "phc_test-token-value"

Deno.test("tunnel forwards valid ingestion payloads", () => {
  const decision = decideTunnelForward({
    method: "POST",
    pathname: "/i/v0/e/",
    bodyBytes: 128,
    body: { api_key: TOKEN, batch: [{ event: "$exception" }] },
    expectedToken: TOKEN,
  })
  assertEquals(decision.action, "forward")
})

Deno.test("tunnel accepts token-shaped batch payloads", () => {
  const decision = decideTunnelForward({
    method: "POST",
    pathname: "/batch/",
    bodyBytes: 128,
    body: { api_key: TOKEN, batch: [{ event: "x", properties: { token: TOKEN } }] },
    expectedToken: TOKEN,
  })
  assertEquals(decision.action, "forward")
})

Deno.test("tunnel rejects unknown paths, wrong methods, oversize and bad tokens", () => {
  const base = {
    method: "POST",
    pathname: "/i/v0/e/",
    bodyBytes: 128,
    body: { api_key: TOKEN },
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
      body: null,
      expectedToken: TOKEN,
    }).action,
    "forward",
  )
  assertEquals(
    decideTunnelForward({
      method: "GET",
      pathname: "/array/phc_whatever/config",
      bodyBytes: 0,
      body: null,
      expectedToken: TOKEN,
    }).action,
    "forward",
  )
  assertEquals(
    decideTunnelForward({ ...base, bodyBytes: 2 * 1024 * 1024 }).action,
    "reject",
  )
  assertEquals(
    decideTunnelForward({ ...base, body: { api_key: "phc_other" } }).action,
    "reject",
  )
  assertEquals(
    decideTunnelForward({ ...base, expectedToken: undefined }).action,
    "reject",
  )
})
