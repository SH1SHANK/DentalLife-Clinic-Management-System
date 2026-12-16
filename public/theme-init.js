// Apply saved personal appearance preferences before first paint
// (mirrors src/shared/lib/preferences.ts). Non-sensitive values only.
// External same-origin script (no inline script) so the production
// Content-Security-Policy can forbid inline scripts entirely.
try {
  var raw = localStorage.getItem("dentallife:workspace-prefs")
  var prefs = raw ? JSON.parse(raw) : {}
  var root = document.documentElement
  var dark =
    prefs.theme === "dark" ||
    (prefs.theme !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches)
  if (dark) root.classList.add("dark")
  root.style.colorScheme = dark ? "dark" : "light"
  if (prefs.accent && prefs.accent !== "blue") root.dataset.accent = prefs.accent
  if (prefs.density && prefs.density !== "comfortable") root.dataset.density = prefs.density
  if (prefs.textSize && prefs.textSize !== "standard") root.dataset.textSize = prefs.textSize
  root.dataset.motion =
    prefs.motion === "reduced" ||
    (prefs.motion !== "full" && window.matchMedia("(prefers-reduced-motion: reduce)").matches)
      ? "reduced"
      : "full"
} catch {
  /* defaults apply */
}
