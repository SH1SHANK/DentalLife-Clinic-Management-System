import { describe, expect, test } from "vitest"
import { isEmbeddedBrowser } from "./embedded-browser.ts"

describe("isEmbeddedBrowser", () => {
  test("flags social-app and Android WebView user agents", () => {
    expect(
      isEmbeddedBrowser(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 300.0.0.0 (iPhone16,1)",
      ),
    ).toBe(true)
    expect(
      isEmbeddedBrowser(
        "Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36",
      ),
    ).toBe(true)
    expect(isEmbeddedBrowser("ExampleApp FBAN/FB4A;FBAV/400.0")).toBe(true)
  })

  test("does not flag regular mobile or desktop browsers", () => {
    expect(
      isEmbeddedBrowser(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1",
      ),
    ).toBe(false)
    expect(
      isEmbeddedBrowser(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36",
      ),
    ).toBe(false)
  })
})
