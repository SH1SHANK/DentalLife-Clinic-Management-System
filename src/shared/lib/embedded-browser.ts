/**
 * Embedded WebView detection for social-app in-app browsers (WhatsApp,
 * Instagram, Facebook, LINE, WeChat, Android WebViews). Google blocks
 * OAuth in embedded WebViews, so sign-in surfaces need a calm notice
 * steering people to the system browser instead of a dead-end error.
 * Detection only — never used to block sign-in.
 */
export function isEmbeddedBrowser(userAgent: string): boolean {
  return /FBAN|FBAV|Instagram|Line\/|MicroMessenger|; wv\)/.test(userAgent)
}

export function isEmbeddedBrowserNow(): boolean {
  return (
    typeof navigator !== "undefined" && isEmbeddedBrowser(navigator.userAgent)
  )
}
