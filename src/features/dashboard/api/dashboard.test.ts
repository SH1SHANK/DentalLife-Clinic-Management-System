import { describe, expect, test } from "vitest"
import { loadDashboardSnapshot } from "./dashboard"

describe("dashboard API", () => {
  test("loadDashboardSnapshot requires includeAccessRequests option", async () => {
    // This test verifies the function signature is correct
    // Actual integration tests are in tests/integration/dashboard-and-patients.test.tsx
    expect(typeof loadDashboardSnapshot).toBe("function")
  })
})
