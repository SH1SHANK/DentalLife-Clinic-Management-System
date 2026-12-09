import { assertIsolatedRequestUrl } from "./test-environment.ts"

let guardedFetch: typeof globalThis.fetch | null = null
let guardedOpen: XMLHttpRequest["open"] | null = null

// Wraps whatever fetch/XHR the environment currently exposes, so a stubbed
// transport cannot silently bypass the check. Call again after any stubbing.
export function installLoopbackNetworkGuard(): void {
  if (typeof globalThis.fetch === "function" && globalThis.fetch !== guardedFetch) {
    const original = globalThis.fetch
    guardedFetch = (async (
      input: Parameters<typeof fetch>[0],
      init?: Parameters<typeof fetch>[1],
    ) => {
      const target =
        typeof input === "string" ? input : input instanceof URL ? input.href : input.url
      assertIsolatedRequestUrl(target, "test fetch")
      return original(input, init)
    }) as typeof globalThis.fetch
    globalThis.fetch = guardedFetch
  }

  const xhr = globalThis.XMLHttpRequest
  if (xhr && xhr.prototype.open !== guardedOpen) {
    const original = xhr.prototype.open
    guardedOpen = function (
      this: XMLHttpRequest,
      ...args: Parameters<XMLHttpRequest["open"]>
    ) {
      assertIsolatedRequestUrl(String(args[1]), "test XMLHttpRequest")
      return original.apply(this, args)
    } as XMLHttpRequest["open"]
    xhr.prototype.open = guardedOpen
  }
}
