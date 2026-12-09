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

function runChecker(root: string) {
  return spawnSync(process.execPath, [checker, "--root", root], {
    encoding: "utf8",
  })
}

afterAll(() => {
  for (const dir of fixtures) fs.rmSync(dir, { recursive: true, force: true })
})

describe("architecture boundary enforcement", () => {
  test("the repository satisfies all dependency rules with zero cycles", () => {
    const result = runChecker(repoRoot)
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain("Architecture boundaries OK")
    expect(result.stdout).toContain("0 cycles")
  })

  test("the checker rejects shared modules importing features", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "arch-fixture-"))
    fixtures.push(dir)
    fs.mkdirSync(path.join(dir, "src/shared/lib"), { recursive: true })
    fs.mkdirSync(path.join(dir, "src/features/auth"), { recursive: true })
    fs.writeFileSync(
      path.join(dir, "src/features/auth/index.ts"),
      "export const marker = true\n"
    )
    fs.writeFileSync(
      path.join(dir, "src/shared/lib/bad.ts"),
      'import { marker } from "../../features/auth/index.ts"\nexport const value = marker\n'
    )
    const result = runChecker(dir)
    expect(result.status).toBe(1)
    expect(result.stderr).toContain("shared must not import feature")
  })
})
