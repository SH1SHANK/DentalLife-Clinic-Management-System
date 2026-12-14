import { describe, expect, test } from "vitest"
import { createSpring, SPRING_PRESETS } from "./spring.ts"

function runToSettle(spring: ReturnType<typeof createSpring>, maxSteps = 2000): number[] {
  const trajectory: number[] = []
  for (let i = 0; i < maxSteps && !spring.isSettled(); i++) {
    trajectory.push(spring.step(1 / 60))
  }
  return trajectory
}

describe("createSpring", () => {
  test("settles exactly on target with zero velocity", () => {
    const spring = createSpring(0, "settle")
    spring.setTarget(10)
    runToSettle(spring)
    expect(spring.isSettled()).toBe(true)
    expect(spring.value).toBeCloseTo(10, 3)
    expect(Math.abs(spring.velocity)).toBeLessThan(0.001)
  })

  test("pop preset overshoots slightly, follow does not", () => {
    const pop = createSpring(0, "pop")
    pop.setTarget(1)
    const popMax = Math.max(...runToSettle(pop))
    expect(popMax).toBeGreaterThan(1.02)

    const follow = createSpring(0, "follow")
    follow.setTarget(1)
    const followMax = Math.max(...runToSettle(follow))
    expect(followMax).toBeLessThanOrEqual(1.001)
  })

  test("per-instance preset overrides never mutate shared presets or other springs (Pass II regression)", () => {
    const before = { ...SPRING_PRESETS.settle }
    const a = createSpring(0, "settle")
    const b = createSpring(0, "settle")
    const fresh = createSpring(0, "settle")

    a.setTarget(1, { stiffness: 5, damping: 1 })
    b.setTarget(1)
    fresh.setTarget(1)

    a.step(1 / 60)
    b.step(1 / 60)
    fresh.step(1 / 60)

    expect(SPRING_PRESETS.settle).toEqual(before)
    // b still behaves exactly like a fresh settle spring.
    expect(b.velocity).toBe(fresh.velocity)
    expect(b.value).toBe(fresh.value)
  })

  test("huge frame deltas are clamped (background-tab suspension safety)", () => {
    const spring = createSpring(0, "settle")
    spring.setTarget(1)
    const afterHuge = spring.step(5)
    expect(Number.isFinite(afterHuge)).toBe(true)
    expect(Math.abs(afterHuge)).toBeLessThan(10)
    runToSettle(spring)
    expect(spring.value).toBeCloseTo(1, 3)
  })

  test("snap zeroes velocity and value", () => {
    const spring = createSpring(0, "settle")
    spring.setTarget(100)
    spring.step(1 / 60)
    spring.snap(42)
    expect(spring.value).toBe(42)
    expect(spring.velocity).toBe(0)
    expect(spring.isSettled()).toBe(true)
  })

  test("unknown preset name falls back to settle", () => {
    const fallback = createSpring(0, "settle")
    const unknown = createSpring(0, "nope" as never)
    fallback.setTarget(1)
    unknown.setTarget(1)
    fallback.step(1 / 60)
    unknown.step(1 / 60)
    expect(unknown.velocity).toBe(fallback.velocity)
  })
})
