import {
  assertEquals,
  assertStringIncludes,
} from "jsr:@std/assert@1.0.19"
import {
  buildEdgeExceptionPayload,
  edgeFunctionSlug,
} from "./posthog.ts"

Deno.test("edge payload scrubs phone, email, OP numbers and URLs", () => {
  const error = new Error(
    "failed for user@example.com phone +91 93982 91234 OP 9398-2910 at https://ivuxbezewdyteqzeizvx.supabase.co/rest/v1/patients?x=1",
  )
  error.stack =
    "Error: boom\n  at handler (https://edge.example/functions/v1/google-calendar/index.ts:10:3)"
  const payload = buildEdgeExceptionPayload(error, "google-calendar", "abc1234")
  assertEquals(payload.event, "$exception")
  assertEquals(payload.properties.source, "edge")
  assertEquals(payload.properties.edge_function, "google-calendar")
  assertEquals(payload.properties.release, "abc1234")
  const message = payload.properties.$exception_message
  assertStringIncludes(message, "[email]")
  assertStringIncludes(message, "[phone]")
  assertStringIncludes(message, "[op]")
  assertStringIncludes(message, "[url]")
  const stack = payload.properties.$exception_stack_trace
  assertEquals(stack.includes("user@example.com"), false)
  assertEquals(stack.includes("https://"), false)
})

Deno.test("edge payload handles non-Error values", () => {
  const payload = buildEdgeExceptionPayload("plain failure", "unknown", undefined)
  assertEquals(payload.properties.$exception_type, "Error")
  assertEquals(payload.properties.$exception_message, "plain failure")
  assertEquals("release" in payload.properties, false)
})

Deno.test("edgeFunctionSlug parses the function slug from the URL", () => {
  assertEquals(
    edgeFunctionSlug(
      new Request("https://project.supabase.co/functions/v1/patient-files-r2"),
    ),
    "patient-files-r2",
  )
  assertEquals(
    edgeFunctionSlug(new Request("https://example.com/other")),
    "unknown",
  )
})
