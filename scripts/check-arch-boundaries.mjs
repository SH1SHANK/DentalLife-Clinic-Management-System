#!/usr/bin/env node
// Lightweight architecture boundary checker for the feature-first layout.
// Usage: node scripts/check-arch-boundaries.mjs [--root <dir>]
import fs from "node:fs"
import path from "node:path"

const args = process.argv.slice(2)
const rootFlag = args.indexOf("--root")
const root = path.resolve(rootFlag >= 0 ? args[rootFlag + 1] : process.cwd())
const srcRoot = path.join(root, "src")

const IMPORT_RE =
  /\bfrom\s*["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']|\bimport\s*["']([^"']+)["']/g

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full, out)
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full)
  }
  return out
}

const files = walk(srcRoot)

function resolveSpec(fromFile, spec) {
  if (!spec.startsWith(".") && !spec.startsWith("@/")) return null
  const base = spec.startsWith("@/")
    ? path.join(srcRoot, spec.slice(2))
    : path.resolve(path.dirname(fromFile), spec)
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.css`,
    path.join(base, "index.ts"),
    path.join(base, "index.tsx"),
  ]
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return path.normalize(candidate)
    }
  }
  return { unresolved: spec }
}

function owner(file) {
  const rel = path.relative(srcRoot, file).split(path.sep).join("/")
  if (rel.startsWith("features/")) return { kind: "feature", name: rel.split("/")[1], rel }
  if (rel.startsWith("app/")) return { kind: "app", rel }
  if (rel.startsWith("shared/")) return { kind: "shared", rel }
  if (rel.startsWith("infrastructure/")) return { kind: "infrastructure", rel }
  return { kind: "root", rel }
}

function isFeatureIndex(rel) {
  return /^features\/[^/]+\/index\.(ts|tsx)$/.test(rel)
}
function isFeaturePage(rel) {
  return /^features\/[^/]+\/pages\/[^/]+\.(ts|tsx)$/.test(rel)
}
function isUiComponent(rel) {
  return rel.startsWith("shared/ui/") || /^features\/[^/]+\/components\//.test(rel)
}

const violations = []
const graph = new Map()

for (const file of files) {
  const from = owner(file)
  const text = fs.readFileSync(file, "utf8")
  const targets = []
  for (const match of text.matchAll(IMPORT_RE)) {
    const spec = match[1] ?? match[2] ?? match[3]
    if (!spec) continue
    const resolved = resolveSpec(file, spec)
    if (resolved === null) continue
    if (resolved.unresolved) {
      violations.push(`${from.rel}: unresolved internal import "${resolved.unresolved}"`)
      continue
    }
    if (!resolved.startsWith(srcRoot)) continue
    const to = owner(resolved)
    targets.push(resolved)
    const where = `${from.rel} -> ${to.rel}`

    if (isUiComponent(from.rel) && to.kind === "infrastructure") {
      violations.push(`${where}: UI components must not import infrastructure/Supabase clients`)
    }

    if (from.kind === "shared" && to.kind !== "shared") {
      violations.push(`${where}: shared must not import ${to.kind}`)
    } else if (from.kind === "infrastructure" && !["infrastructure", "shared"].includes(to.kind)) {
      violations.push(`${where}: infrastructure must not import ${to.kind}`)
    } else if (from.kind === "app") {
      if (to.kind === "feature" && !isFeatureIndex(to.rel) && !isFeaturePage(to.rel)) {
        violations.push(`${where}: app may only import a feature's public index or page file`)
      }
    } else if (from.kind === "feature") {
      if (to.kind === "app") {
        violations.push(`${where}: features must not import the app layer`)
      } else if (to.kind === "feature" && to.name !== from.name && !isFeatureIndex(to.rel)) {
        violations.push(`${where}: cross-feature imports must use the target feature's index.ts`)
      }
    } else if (from.kind === "root") {
      if (!["app", "shared", "infrastructure"].includes(to.kind)) {
        violations.push(`${where}: application root may only import app/shared/infrastructure`)
      }
    }
  }
  graph.set(file, targets)
}

// Cycle detection
const WHITE = 0, GRAY = 1, BLACK = 2
const color = new Map(files.map((f) => [f, WHITE]))
const stack = []
function dfs(node) {
  color.set(node, GRAY)
  stack.push(node)
  for (const next of graph.get(node) ?? []) {
    if (!color.has(next)) continue
    const state = color.get(next)
    if (state === GRAY) {
      const cycle = [...stack.slice(stack.indexOf(next)), next].map((p) => path.relative(root, p))
      violations.push(`circular dependency: ${cycle.join(" -> ")}`)
    } else if (state === WHITE) dfs(next)
  }
  stack.pop()
  color.set(node, BLACK)
}
for (const file of files) if (color.get(file) === WHITE) dfs(file)

if (violations.length > 0) {
  console.error(`Architecture boundary violations (${violations.length}):`)
  for (const violation of [...new Set(violations)]) console.error(`  - ${violation}`)
  process.exit(1)
}

console.log(
  `Architecture boundaries OK: ${files.length} files, ${[...graph.values()].reduce((n, v) => n + v.length, 0)} internal imports, 0 cycles.`
)
