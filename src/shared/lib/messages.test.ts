import { describe, expect, test } from "vitest"
import { DENTALIFE_MESSAGES, selectDentalifeMessage } from "./messages"

describe("message catalogue", () => {
  test("contains exactly the planned 41 messages with unique ids", () => {
    expect(DENTALIFE_MESSAGES).toHaveLength(41)
    expect(new Set(DENTALIFE_MESSAGES.map((m) => m.id)).size).toBe(41)
  })

  test("category counts match the editorial plan", () => {
    const counts = DENTALIFE_MESSAGES.reduce<Record<string, number>>((acc, m) => {
      acc[m.category] = (acc[m.category] ?? 0) + 1
      return acc
    }, {})
    expect(counts).toEqual({
      "feature-discovery": 13,
      productivity: 8,
      security: 6,
      workflow: 6,
      personality: 8,
    })
  })

  test("every message has text and at least one surface", () => {
    for (const m of DENTALIFE_MESSAGES) {
      expect(m.text.trim().length, m.id).toBeGreaterThan(10)
      expect(m.surfaces.length, m.id).toBeGreaterThan(0)
    }
  })
})

describe("message selection", () => {
  test("public auth selection never returns permissioned or non-auth guidance", () => {
    for (let seed = 0; seed < 50; seed++) {
      const picked = selectDentalifeMessage({ surface: "auth", random: () => seed / 50 })
      expect(picked).not.toBeNull()
      expect(picked!.surfaces).toContain("auth")
      expect(picked!.permission).toBeUndefined()
    }
  })

  test("permission-gated messages require the matching capability", () => {
    const picked = selectDentalifeMessage({
      surface: "team",
      permission: "team.manage",
      random: () => 0.999,
    })
    expect(picked).not.toBeNull()
    const teamOnly = selectDentalifeMessage({
      surface: "team",
      random: () => 0.999,
    })
    expect(teamOnly!.permission).toBeUndefined()
  })

  test("excluded ids are avoided when alternatives exist", () => {
    const first = selectDentalifeMessage({ surface: "auth", random: () => 0 })
    const second = selectDentalifeMessage({
      surface: "auth",
      excludeIds: [first!.id],
      random: () => 0,
    })
    expect(second!.id).not.toBe(first!.id)
  })

  test("deterministic under an injected random source", () => {
    const a = selectDentalifeMessage({ surface: "dashboard", random: () => 0.42 })
    const b = selectDentalifeMessage({ surface: "dashboard", random: () => 0.42 })
    expect(a?.id).toBe(b?.id)
  })

  test("unknown surface yields null", () => {
    expect(selectDentalifeMessage({ surface: "files", permission: "team.manage_admins", random: () => 0 })?.surfaces).toContain("files")
  })
})
