import { describe, expect, test } from "vitest"
import { hasTamilScript } from "./text.ts"

describe("hasTamilScript", () => {
  test("detects Tamil script in mixed clinical text", () => {
    expect(hasTamilScript("Patient reports fever since yesterday")).toBe(false)
    expect(hasTamilScript("வலி இருக்கிறது (pain present)")).toBe(true)
    expect(hasTamilScript("")).toBe(false)
  })
})
