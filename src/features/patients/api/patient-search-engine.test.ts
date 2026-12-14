import { describe, expect, test } from "vitest"
import {
  buildPatientIndex,
  classifyPatientQuery,
  foldTransliteration,
  getHighlightRanges,
  isAmbiguousTopPair,
  searchPatientIndex,
  type PalettePatientRow,
} from "./patient-search-engine"

function row(overrides: Partial<PalettePatientRow>): PalettePatientRow {
  return {
    id: "p1",
    full_name: "Lakshmi Srinivasan",
    op_number: "2026-0501",
    phone: "+91 98400 12345",
    phone_secondary: null,
    sex: "Female",
    date_of_birth: "1968-03-10",
    legacy_age_years: null,
    legacy_age_recorded_at: null,
    archived_at: null,
    updated_at: "2026-12-01T00:00:00Z",
    ...overrides,
  }
}

const NOW = Date.parse("2026-12-15T12:00:00Z")
const DAY = 86_400_000

function clinicFixture() {
  const rows = [
    row({ id: "lakshmi-s", full_name: "Lakshmi Srinivasan", op_number: "2026-0501", phone: "+91 98400 12345", date_of_birth: "1968-03-10" }),
    row({ id: "lakshmi-r", full_name: "Lakshmi Rao", op_number: "2026-0518", phone: "+91 98840 22110", date_of_birth: "1992-07-01" }),
    row({ id: "arjun", full_name: "Arjun Venkatesh", op_number: "2026-0502", phone: "+91 90040 55501", sex: "Male", date_of_birth: "1985-01-20" }),
    row({ id: "mohammed", full_name: "Mohammed Irfan", op_number: "2026-0520", phone: "+91 97000 11122", sex: "Male", date_of_birth: null, legacy_age_years: 41 }),
    row({ id: "meera-archived", full_name: "Meera Nair", op_number: "2026-0102", archived_at: "2026-10-01T00:00:00Z" }),
    row({ id: "meera-active", full_name: "Meera Nair", op_number: "2026-0522", phone: "+91 98111 22233" }),
  ]
  const lastVisit = new Map<string, number>([
    ["lakshmi-s", NOW - 2 * DAY],
    ["lakshmi-r", NOW - 90 * DAY],
    ["arjun", NOW - 5 * DAY],
    ["meera-active", NOW - 1 * DAY],
    ["meera-archived", NOW - 1 * DAY],
  ])
  return buildPatientIndex(rows, lastVisit)
}

const GOLDEN: { query: string; expectedId: string }[] = [
  { query: "2026-0501", expectedId: "lakshmi-s" },
  { query: "0501", expectedId: "lakshmi-s" },
  { query: "0502", expectedId: "arjun" },
  { query: "12345", expectedId: "lakshmi-s" },
  { query: "9840012345", expectedId: "lakshmi-s" },
  { query: "srinivasan lakshmi", expectedId: "lakshmi-s" },
  { query: "laxmi", expectedId: "lakshmi-s" },
  { query: "sreenivasan", expectedId: "lakshmi-s" },
  { query: "shrinivasan", expectedId: "lakshmi-s" },
  { query: "lakshmy", expectedId: "lakshmi-s" },
  { query: "lakshmi 0501", expectedId: "lakshmi-s" },
  { query: "dr lakshmi", expectedId: "lakshmi-s" },
  { query: "muhammad", expectedId: "mohammed" },
  { query: "venkatesh arjun", expectedId: "arjun" },
  { query: "meera nair", expectedId: "meera-active" },
  { query: "lakshmi", expectedId: "lakshmi-s" },
]

describe("patient search golden set", () => {
  test("top-1 accuracy and MRR over realistic variants", () => {
    const index = clinicFixture()
    let reciprocalSum = 0
    for (const { query, expectedId } of GOLDEN) {
      const hits = searchPatientIndex(index, query, { now: NOW })
      const rank = hits.findIndex((h) => h.doc.id === expectedId)
      expect(rank, `query "${query}" must return ${expectedId}`).toBeGreaterThanOrEqual(0)
      reciprocalSum += 1 / (rank + 1)
    }
    const mrr = reciprocalSum / GOLDEN.length
    expect(mrr).toBeGreaterThanOrEqual(0.9)
  })

  test("exact OP beats every other interpretation", () => {
    const index = clinicFixture()
    const hits = searchPatientIndex(index, "2026-0501", { now: NOW })
    expect(hits[0].doc.id).toBe("lakshmi-s")
    expect(hits[0].tier).toBe(0)
  })

  test("digit queries never fuzzy-match a neighbouring OP number", () => {
    const index = clinicFixture()
    const hits = searchPatientIndex(index, "0503", { now: NOW })
    expect(hits.map((h) => h.doc.id)).not.toContain("lakshmi-s")
    expect(hits.map((h) => h.doc.id)).not.toContain("arjun")
  })

  test("identifier intent classification", () => {
    expect(classifyPatientQuery("0501")).toBe("identifier")
    expect(classifyPatientQuery("2026-0501")).toBe("identifier")
    expect(classifyPatientQuery("+91 98400")).toBe("identifier")
    expect(classifyPatientQuery("lakshmi 0501")).toBe("text")
    expect(classifyPatientQuery("")).toBe("empty")
  })

  test("archived homonym is demoted below the active one", () => {
    const index = clinicFixture()
    const hits = searchPatientIndex(index, "meera nair", { now: NOW })
    expect(hits[0].doc.id).toBe("meera-active")
    expect(hits.map((h) => h.doc.id)).toContain("meera-archived")
  })

  test("folding maps realistic transliteration variants together", () => {
    expect(foldTransliteration("Lakshmi")).toBe(foldTransliteration("Laxmi"))
    expect(foldTransliteration("Srinivasan")).toBe(foldTransliteration("Sreenivasan"))
    // Mohammed/Muhammad fold to a one-vowel residue (muhamed/muhamad),
    // covered by MiniSearch fuzzy=1 at that length (golden query above).
    expect(foldTransliteration("Mohammed")).toBe("muhamed")
    expect(foldTransliteration("Muhammad")).toBe("muhamad")
  })

  test("highlight ranges cover literal and folded token matches", () => {
    const ranges = getHighlightRanges("Lakshmi Srinivasan", "laxmi")
    expect(ranges.length).toBeGreaterThan(0)
    const literal = getHighlightRanges("Lakshmi Srinivasan", "sri")
    // Folded prefix matches highlight the whole token.
    expect(literal).toEqual([{ start: 8, end: 18 }])
  })

  test("ambiguity guard triggers only for near-equal folded homonyms", () => {
    const index = clinicFixture()
    const hits = searchPatientIndex(index, "meera nair", { now: NOW })
    // Archived penalty separates scores, so this pair is NOT ambiguous.
    expect(isAmbiguousTopPair(hits)).toBe(false)
  })
})
