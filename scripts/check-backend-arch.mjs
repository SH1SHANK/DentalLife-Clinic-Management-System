#!/usr/bin/env node
// Backend architecture boundary checker for Supabase Edge Functions.
import fs from "node:fs"
import path from "node:path"

const root = path.resolve(process.cwd())
const functionsDir = path.join(root, "supabase", "functions")
const sharedDir = path.join(functionsDir, "_shared")

const violations = []

function walkTs(dir, out = []) {
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walkTs(full, out)
    else if (entry.name.endsWith(".ts")) out.push(full)
  }
  return out
}

// 1. Every edge function entrypoint must exist, import only from ../_shared/, and call Deno.serve.
for (const entry of fs.readdirSync(functionsDir, { withFileTypes: true })) {
  if (!entry.isDirectory() || entry.name === "_shared") continue
  const indexPath = path.join(functionsDir, entry.name, "index.ts")
  if (!fs.existsSync(indexPath)) {
    violations.push(`${entry.name}: missing index.ts entrypoint`)
    continue
  }
  const source = fs.readFileSync(indexPath, "utf8")
  if (!source.includes("Deno.serve(")) {
    violations.push(`${entry.name}/index.ts: must call Deno.serve(...)`)
  }
  for (const match of source.matchAll(/\bfrom\s*["']([^"']+)["']/g)) {
    const spec = match[1]
    if (!spec.startsWith("../_shared/")) {
      violations.push(`${entry.name}/index.ts: entrypoint may only import from ../_shared/ (found "${spec}")`)
    }
  }
}

// 2. Single CORS implementation & no wildcard Access-Control-Allow-Origin.
const allowedCorsFiles = new Set([
  path.join(sharedDir, "clinic-edge.ts"),
  path.join(sharedDir, "core", "http.ts"),
])
for (const file of walkTs(functionsDir)) {
  if (file.endsWith("_test.ts")) continue
  const rel = path.relative(functionsDir, file)
  const source = fs.readFileSync(file, "utf8")
  if (/["']Access-Control-Allow-Origin["']\s*:\s*["']\*["']/.test(source)) {
    violations.push(`${rel}: wildcard Access-Control-Allow-Origin is forbidden`)
  }
  if (/export\s+function\s+corsHeaders\b/.test(source) && !allowedCorsFiles.has(file)) {
    violations.push(`${rel}: duplicate corsHeaders implementation outside _shared/clinic-edge.ts or _shared/core/http.ts`)
  }
}

// 3. Workers must use shared authenticateWorker and never fall back to service role bearer auth.
const workerAuthFile = path.join(sharedDir, "workers", "auth.ts")
if (!fs.existsSync(workerAuthFile)) {
  violations.push("_shared/workers/auth.ts: missing shared worker auth module")
}
for (const slug of ["google-calendar-worker", "patient-file-cleanup", "patient-file-reconciliation"]) {
  const indexPath = path.join(functionsDir, slug, "index.ts")
  if (!fs.existsSync(indexPath)) continue
  const indexSource = fs.readFileSync(indexPath, "utf8")
  if (indexSource.includes("SUPABASE_SERVICE_ROLE_KEY")) {
    violations.push(`${slug}/index.ts: service-role bearer fallback is forbidden in workers`)
  }
}
for (const handlerFile of [path.join(sharedDir, "handlers.ts"), path.join(sharedDir, "patient-file-handlers.ts")]) {
  const source = fs.readFileSync(handlerFile, "utf8")
  if (!source.includes("authenticateWorker(")) {
    violations.push(`${path.relative(functionsDir, handlerFile)}: worker handlers must use authenticateWorker()`)
  }
}

if (violations.length > 0) {
  console.error("Backend architecture check failed:")
  for (const v of violations) console.error(`  - ${v}`)
  process.exit(1)
}

const fnCount = fs
  .readdirSync(functionsDir, { withFileTypes: true })
  .filter((e) => e.isDirectory() && e.name !== "_shared").length
console.log(`Backend architecture OK (${fnCount} edge functions checked)`)
