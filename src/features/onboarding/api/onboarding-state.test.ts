import { beforeEach, describe, expect, test } from "vitest"
import {
  ONBOARDING_CUTOFF,
  completeOnboarding,
  consumeOnboardingJustAccepted,
  peekOnboardingJustAccepted,
  getJoinedAt,
  getOnboardingState,
  isAutoEligibleForOnboarding,
  markOnboardingJustAccepted,
  onboardingStorageKey,
  resetOnboarding,
  sanitizeOnboardingState,
  setOnboardingState,
} from "./onboarding-state.ts"

const USER_A = "user-a"
const USER_B = "user-b"

beforeEach(() => {
  window.localStorage.clear()
  window.sessionStorage.clear()
})

describe("onboarding marker storage", () => {
  test("keys are scoped per user and store no role/email", () => {
    expect(onboardingStorageKey(USER_A)).toBe("dentallife:onboarding:v1:user-a")

    setOnboardingState(USER_A, { status: "in_progress", step: 2 })
    expect(getOnboardingState(USER_A)).toEqual({ status: "in_progress", step: 2 })
    expect(getOnboardingState(USER_B)).toBeNull()

    const raw = window.localStorage.getItem(onboardingStorageKey(USER_A)) ?? ""
    expect(JSON.parse(raw)).toEqual({ status: "in_progress", step: 2 })
    expect(Object.keys(JSON.parse(raw) as object)).toEqual(["status", "step"])
  })

  test("set merges with the current marker and complete preserves step", () => {
    setOnboardingState(USER_A, { step: 3 })
    expect(getOnboardingState(USER_A)).toEqual({ status: "in_progress", step: 3 })

    completeOnboarding(USER_A)
    expect(getOnboardingState(USER_A)).toEqual({ status: "done", step: 3 })
  })

  test("reset re-arms at in_progress step 0 without touching other users", () => {
    completeOnboarding(USER_A)
    setOnboardingState(USER_B, { status: "done", step: 4 })

    resetOnboarding(USER_A)
    expect(getOnboardingState(USER_A)).toEqual({ status: "in_progress", step: 0 })
    expect(getOnboardingState(USER_B)).toEqual({ status: "done", step: 4 })
  })

  test("empty user ids are no-ops", () => {
    expect(setOnboardingState("", { status: "done" })).toBeNull()
    expect(getOnboardingState("")).toBeNull()
    expect(getOnboardingState(null)).toBeNull()
    expect(window.localStorage.length).toBe(0)
  })
})

describe("onboarding marker sanitization", () => {
  test("clamps step into 0..6 and floors fractions", () => {
    expect(sanitizeOnboardingState({ status: "done", step: 99 })?.step).toBe(6)
    expect(sanitizeOnboardingState({ status: "done", step: -3 })?.step).toBe(0)
    expect(sanitizeOnboardingState({ status: "done", step: 2.9 })?.step).toBe(2)
    expect(sanitizeOnboardingState({ status: "done", step: Number.NaN })?.step).toBe(0)
    expect(sanitizeOnboardingState({ status: "done", step: "2" })?.step).toBe(0)
  })

  test("rejects unknown statuses and non-objects, drops extra fields", () => {
    expect(sanitizeOnboardingState({ status: "archived", step: 1 })).toBeNull()
    expect(sanitizeOnboardingState("done")).toBeNull()
    expect(sanitizeOnboardingState(null)).toBeNull()
    expect(
      sanitizeOnboardingState({ status: "done", step: 1, role: "admin", email: "a@b.c" }),
    ).toEqual({ status: "done", step: 1 })
  })

  test("tampered storage reads back sanitized or null", () => {
    window.localStorage.setItem(
      onboardingStorageKey(USER_A),
      JSON.stringify({ status: "done", step: 42, role: "super_admin" }),
    )
    expect(getOnboardingState(USER_A)).toEqual({ status: "done", step: 6 })

    window.localStorage.setItem(onboardingStorageKey(USER_A), "{not json")
    expect(getOnboardingState(USER_A)).toBeNull()
  })
})

describe("just-accepted session flag", () => {
  test("mismatched read returns false WITHOUT clearing the flagged user", () => {
    markOnboardingJustAccepted(USER_A)
    expect(consumeOnboardingJustAccepted(USER_B)).toBe(false)
    // User B's gate evaluation must not destroy user A's pending flag
    // on a shared tab; A's own read still consumes it exactly once.
    expect(consumeOnboardingJustAccepted(USER_A)).toBe(true)
    expect(consumeOnboardingJustAccepted(USER_A)).toBe(false)

    // Peek is non-destructive: match/mismatch/expired mirror consume
    // reads without clearing, so a cancelled gate evaluation cannot
    // eat the flag before the surviving run consumes it.
    markOnboardingJustAccepted(USER_A)
    expect(peekOnboardingJustAccepted(USER_A)).toBe(true)
    expect(peekOnboardingJustAccepted(USER_A)).toBe(true)
    expect(peekOnboardingJustAccepted(USER_B)).toBe(false)
    expect(consumeOnboardingJustAccepted(USER_A)).toBe(true)
    expect(peekOnboardingJustAccepted(USER_A)).toBe(false)
  })

  test("expired just-accepted flags are cleared and fail closed", () => {
    window.sessionStorage.setItem(
      "dentallife:onboarding-just-accepted",
      JSON.stringify({ userId: USER_A, at: Date.now() - 11 * 60 * 1000 }),
    )
    expect(consumeOnboardingJustAccepted(USER_A)).toBe(false)
    expect(window.sessionStorage.getItem("dentallife:onboarding-just-accepted")).toBeNull()
  })

  test("legacy plain userId values still consume for their owner only", () => {
    window.sessionStorage.setItem("dentallife:onboarding-just-accepted", USER_A)
    expect(consumeOnboardingJustAccepted(USER_B)).toBe(false)
    expect(consumeOnboardingJustAccepted(USER_A)).toBe(true)
  })
})

describe("isAutoEligibleForOnboarding", () => {
  const postCutoff = "2026-12-15T00:00:00Z"
  const preCutoff = "2026-12-14T23:59:59Z"

  test("post-cutoff joiners with no marker or in_progress are eligible", () => {
    expect(
      isAutoEligibleForOnboarding({ state: null, justAccepted: false, joinedAt: postCutoff }),
    ).toBe(true)
    expect(
      isAutoEligibleForOnboarding({
        state: { status: "in_progress", step: 2 },
        justAccepted: false,
        joinedAt: postCutoff,
      }),
    ).toBe(true)
  })

  test("pre-cutoff existing users are never auto-shown", () => {
    expect(
      isAutoEligibleForOnboarding({ state: null, justAccepted: false, joinedAt: preCutoff }),
    ).toBe(false)
    expect(
      isAutoEligibleForOnboarding({
        state: { status: "in_progress", step: 1 },
        justAccepted: false,
        joinedAt: preCutoff,
      }),
    ).toBe(false)
  })

  test("just-accepted overrides the cutoff, done never does", () => {
    expect(
      isAutoEligibleForOnboarding({ state: null, justAccepted: true, joinedAt: preCutoff }),
    ).toBe(true)
    expect(
      isAutoEligibleForOnboarding({
        state: { status: "in_progress", step: 0 },
        justAccepted: true,
        joinedAt: null,
      }),
    ).toBe(true)
    expect(
      isAutoEligibleForOnboarding({
        state: { status: "done", step: 5 },
        justAccepted: true,
        joinedAt: postCutoff,
      }),
    ).toBe(false)
  })

  test("unknown or invalid joined_at fails closed; cutoff is injectable", () => {
    expect(
      isAutoEligibleForOnboarding({ state: null, justAccepted: false, joinedAt: null }),
    ).toBe(false)
    expect(
      isAutoEligibleForOnboarding({ state: null, justAccepted: false, joinedAt: "garbage" }),
    ).toBe(false)
    expect(
      isAutoEligibleForOnboarding({
        state: null,
        justAccepted: false,
        joinedAt: "2027-01-01T00:00:00Z",
        cutoff: "2027-06-01T00:00:00Z",
      }),
    ).toBe(false)
  })

  test("cutoff constant is the agreed rollout date", () => {
    expect(ONBOARDING_CUTOFF).toBe("2026-12-15T00:00:00Z")
  })
})

describe("getJoinedAt guards", () => {
  test("returns null without querying for empty user ids", async () => {
    await expect(getJoinedAt("")).resolves.toBeNull()
    await expect(getJoinedAt(null)).resolves.toBeNull()
  })
})
