/**
 * Build-time precache validation (Phase 11.7 §1). Runs after `vite build`:
 * parses the precache manifest embedded in dist/sw.js and verifies that
 * every entry exists on disk, nothing clinical/API-shaped is precached,
 * total precache transfer stays within budget, and the generated web app
 * manifest's icons resolve. Fails the build (exit 1) on any violation.
 */
import { existsSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"

const distDir = join(process.cwd(), "dist")
const swPath = join(distDir, "sw.js")
const errors = []

if (!existsSync(swPath)) {
  console.error("validate-precache: dist/sw.js not found — run vite build first")
  process.exit(1)
}

const sw = readFileSync(swPath, "utf8")
const entries = [...new Set([...sw.matchAll(/"url":"([^"]+)"/g)].map((m) => m[1]))]

const FORBIDDEN = [
  /^\/(auth|rest|storage|functions|realtime|oauth2|api)\//,
  /access_token|refresh_token|api[_-]?key/i,
]

let totalBytes = 0
const missing = []
for (const url of entries) {
  if (FORBIDDEN.some((pattern) => pattern.test(url))) {
    errors.push(`forbidden precache entry: ${url}`)
  }
  const filePath = join(distDir, url)
  if (!existsSync(filePath)) {
    missing.push(url)
    continue
  }
  totalBytes += statSync(filePath).size
}
for (const url of missing) errors.push(`precache entry missing on disk: ${url}`)

const BUDGET_BYTES = 3 * 1024 * 1024
if (totalBytes > BUDGET_BYTES) {
  errors.push(
    `precache budget exceeded: ${totalBytes} > ${BUDGET_BYTES} bytes (${entries.length} entries)`,
  )
}

if (!entries.includes("index.html")) {
  errors.push("precache must include the shell document index.html")
}
if (!entries.some((u) => u === "manifest.webmanifest")) {
  errors.push("precache must include manifest.webmanifest")
}

// Manifest icons declared in the generated manifest must resolve.
const manifestPath = join(distDir, "manifest.webmanifest")
if (!existsSync(manifestPath)) {
  errors.push("dist/manifest.webmanifest missing")
} else {
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"))
  const icons = [...(manifest.icons ?? []), ...((manifest.shortcuts ?? []).flatMap((s) => s.icons ?? []))]
  for (const icon of icons) {
    const src = icon.src?.replace(/^\//, "")
    if (src && !existsSync(join(distDir, src))) {
      errors.push(`manifest icon missing on disk: ${icon.src}`)
    }
  }
}

if (errors.length > 0) {
  console.error("validate-precache: FAILED")
  for (const error of errors) console.error(`  - ${error}`)
  process.exit(1)
}

console.log(
  `validate-precache: OK — ${entries.length} entries, ${(totalBytes / 1024).toFixed(0)} KiB raw (budget ${(BUDGET_BYTES / 1024).toFixed(0)} KiB)`,
)
