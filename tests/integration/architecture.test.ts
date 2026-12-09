// @vitest-environment node
import { spawnSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { afterAll, describe, expect, test } from "vitest"

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..")
const checker = path.join(repoRoot, "scripts/check-arch-boundaries.mjs")
const fixtures: string[] = []

function makeFixture(files: Record<string, string>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "arch-fixture-"))
  fixtures.push(dir)
  for (const [relPath, content] of Object.entries(files)) {
    const full = path.join(dir, relPath)
    fs.mkdirSync(path.dirname(full), { recursive: true })
    fs.writeFileSync(full, content)
  }
  return dir
}

function runChecker(root: string) {
  return spawnSync(process.execPath, [checker, "--root", root], {
    encoding: "utf8",
  })
}

afterAll(() => {
  for (const dir of fixtures) fs.rmSync(dir, { recursive: true, force: true })
})

describe("architecture boundary enforcement", () => {
  test("repository satisfies all dependency rules with zero cycles", () => {
    const result = runChecker(repoRoot)
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain("Architecture boundaries OK")
    expect(result.stdout).toContain("0 cycles")
  })

  test("positive fixture: valid app, feature api, public index, and shared layers pass", () => {
    const dir = makeFixture({
      "src/shared/lib/date.ts": "export const today = '2026-12-09'\n",
      "src/infrastructure/supabase/client.ts":
        'import { today } from "../../shared/lib/date.ts"\nexport const client = { today }\n',
      "src/features/patients/api/search.ts":
        'import { client } from "../../../infrastructure/supabase/client.ts"\nexport const search = () => client\n',
      "src/features/patients/index.ts":
        'export { search } from "./api/search.ts"\n',
      "src/features/appointments/pages/CalendarPage.tsx":
        'import { search } from "@/features/patients"\nexport const CalendarPage = () => search()\n',
      "src/app/App.tsx":
        'import { search } from "@/features/patients"\nexport const loadCalendar = () => import("@/features/appointments/pages/CalendarPage")\nexport const init = search\n',
    })
    const result = runChecker(dir)
    expect(result.status, result.stderr).toBe(0)
  })

  test("rejects shared modules importing features", () => {
    const dir = makeFixture({
      "src/features/auth/index.ts": "export const marker = true\n",
      "src/shared/lib/bad.ts":
        'import { marker } from "../../features/auth/index.ts"\nexport const value = marker\n',
    })
    const result = runChecker(dir)
    expect(result.status).toBe(1)
    expect(result.stderr).toContain("shared must not import feature")
  })

  test("rejects shared UI composites importing shared/ui/shell", () => {
    const dir = makeFixture({
      "src/shared/ui/shell/shell-context.tsx": "export const ctx = null\n",
      "src/shared/ui/composites/bad-menu.tsx":
        'import { ctx } from "@/shared/ui/shell/shell-context"\nexport const Bad = ctx\n',
    })
    const result = runChecker(dir)
    expect(result.status).toBe(1)
    expect(result.stderr).toContain("shared UI primitives/composites must not import shared/ui/shell")
  })

  test("rejects infrastructure importing features", () => {
    const dir = makeFixture({
      "src/features/auth/index.ts": "export const x = 1\n",
      "src/infrastructure/supabase/bad.ts":
        'import { x } from "@/features/auth"\nexport const y = x\n',
    })
    const result = runChecker(dir)
    expect(result.status).toBe(1)
    expect(result.stderr).toContain("infrastructure must not import feature")
  })

  test("rejects cross-feature private imports via static or dynamic imports", () => {
    const dir = makeFixture({
      "src/features/patients/api/private.ts": "export const secret = 1\n",
      "src/features/appointments/api/bad.ts":
        'export const load = () => import("@/features/patients/api/private")\n',
    })
    const result = runChecker(dir)
    expect(result.status).toBe(1)
    expect(result.stderr).toContain("cross-feature imports must use the target feature's index.ts")
  })

  test("rejects pages, components, and app importing infrastructure or @supabase/supabase-js", () => {
    const dir = makeFixture({
      "src/infrastructure/supabase/client.ts": "export const supabase = null\n",
      "src/features/patients/pages/BadPage.tsx":
        'import { supabase } from "@/infrastructure/supabase/client"\nexport const Bad = supabase\n',
      "src/app/BadApp.tsx":
        'import { createClient } from "@supabase/supabase-js"\nexport const c = createClient\n',
    })
    const result = runChecker(dir)
    expect(result.status).toBe(1)
    expect(result.stderr).toContain("BadPage.tsx")
    expect(result.stderr).toContain("BadApp.tsx")
  })

  test("rejects features importing app layer", () => {
    const dir = makeFixture({
      "src/app/App.tsx": "export const App = () => null\n",
      "src/features/auth/pages/Bad.tsx":
        'import { App } from "@/app/App"\nexport const Bad = App\n',
    })
    const result = runChecker(dir)
    expect(result.status).toBe(1)
    expect(result.stderr).toContain("features must not import the app layer")
  })

  test("rejects circular dependencies", () => {
    const dir = makeFixture({
      "src/shared/lib/a.ts": 'import { b } from "./b.ts"\nexport const a = () => b\n',
      "src/shared/lib/b.ts": 'import { a } from "./a.ts"\nexport const b = () => a\n',
    })
    const result = runChecker(dir)
    expect(result.status).toBe(1)
    expect(result.stderr).toContain("circular dependency")
  })
})
