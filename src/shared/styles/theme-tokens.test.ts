import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, test } from "vitest"

/**
 * Theme regression guard (Pass II WS7.4).
 *
 * Root cause of the critical dark-mode patient-form failure: the form
 * scope reassigns its --pf-* variables from --color-pf-* tokens, but only
 * light values existed, so dark mode inherited light foregrounds. These
 * tests pin the token contract so light-only values can never silently
 * override semantic dark values again, and keep raw palette utilities out
 * of shared primitives (PR-11).
 */
const css = readFileSync(join(process.cwd(), "src/shared/styles/index.css"), "utf8")

function blockAfter(selector: string): string {
  const idx = css.indexOf(selector)
  if (idx < 0) return ""
  const open = css.indexOf("{", idx)
  let depth = 0
  for (let i = open; i < css.length; i++) {
    if (css[i] === "{") depth++
    if (css[i] === "}" && --depth === 0) return css.slice(open, i + 1)
  }
  return ""
}

describe("theme token contract", () => {
  test("dark block defines the patient-form tokens the scope consumes", () => {
    const dark = blockAfter(".dark {")
    for (const token of ["--color-pf-fg", "--color-pf-fg-muted", "--color-pf-border", "--color-pf-disabled-bg"]) {
      expect(dark, token).toContain(token)
    }
    // Dark patient-form foreground must be a light value, not the light-theme hex.
    expect(dark).toContain("--color-pf-fg: #f1f3f5")
    expect(dark).not.toContain("--color-pf-fg: #161b22")
  })

  test("patient form scope derives from semantic tokens, never light hexes", () => {
    const scope = blockAfter(".patient-form-scope {")
    expect(scope).toContain("--pf-fg: var(--color-pf-fg)")
    expect(scope).toContain("--pf-fg-muted: var(--color-pf-fg-muted)")
    expect(scope).not.toMatch(/--pf-fg:\s*#[0-9a-fA-F]{3,8}/)
    expect(scope).not.toMatch(/--pf-border:\s*#[0-9a-fA-F]{3,8}/)
  })

  test("dark form scope restores dark accent-soft tints (no white selected pill)", () => {
    const darkScope = blockAfter(".dark .patient-form-scope {")
    expect(darkScope).toContain("color-mix")
    expect(darkScope).toContain("--color-primary-soft")
    expect(darkScope).not.toContain("#eff6ff")
  })

  test("category tint tokens exist in both themes", () => {
    expect(css).toContain("--color-cat-teal-soft:")
    expect(css).toContain("--color-cat-teal:")
    expect(css).toContain("--color-cat-violet-soft:")
    expect(css).toContain("--color-cat-violet:")
    const dark = blockAfter(".dark {")
    expect(dark).toContain("--color-cat-teal:")
    expect(dark).toContain("--color-cat-violet:")
  })

  test("shared primitives contain no raw palette utilities", () => {
    const palette = /(bg|text|border|ring|fill|stroke|from|via|to|divide)-(gray|slate|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}/
    const root = join(process.cwd(), "src/shared/ui")
    const files: string[] = []
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name)
        if (entry.isDirectory()) walk(full)
        else if (entry.name.endsWith(".tsx") && !entry.name.includes(".test.")) files.push(full)
      }
    }
    walk(root)
    const offenders = files
      .map((f) => ({ f, hits: readFileSync(f, "utf8").match(new RegExp(palette.source, "g")) ?? [] }))
      .filter((x) => x.hits.length > 0)
    expect(offenders).toEqual([])
  })
})
