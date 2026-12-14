/**
 * Local password-strength estimation via zxcvbn-ts (fully client-side:
 * no network, no telemetry, passwords are never persisted or logged).
 *
 * The dictionaries are heavy, so core + language packs load through a
 * dynamic import() into async chunks that the sign-in entry never
 * touches; password screens may call preloadPasswordStrength() on mount
 * to warm them. Advisory only — the enforced policy (minimum 8 chars +
 * match, in form schemas and Supabase Auth) is unchanged, and this
 * estimate never blocks submission by itself.
 *
 * zxcvbn scores by minimum-cost decomposition (dictionary incl. leet
 * and Levenshtein variants, keyboard walks, dates, repeats, sequences,
 * bruteforce) bucketed as log10(guesses): 0:<1e3 1:<1e6 2:<1e8 3:<1e10
 * 4:>=1e10. Levels 0 and 1 both display as Weak.
 */

export interface PasswordStrength {
  /** 0 = untouched, 1 Weak … 4 Excellent. */
  level: 0 | 1 | 2 | 3 | 4
  label: "Weak" | "Fair" | "Strong" | "Excellent"
  /** Single most useful improvement hint from the estimator feedback. */
  guidance: string
}

const APP_WORDS = ["dentallife", "dental", "dentist", "clinic", "patient", "doctor"]
const MAX_ANALYZED = 100 // zxcvbn cost grows with input length; advisory meter only
const LABELS = ["Weak", "Weak", "Fair", "Strong", "Excellent"] as const

type Factory = InstanceType<(typeof import("@zxcvbn-ts/core"))["ZxcvbnFactory"]>
let factoryPromise: Promise<Factory> | null = null

function loadFactory(): Promise<Factory> {
  if (!factoryPromise) {
    factoryPromise = (async () => {
      const [core, common, en] = await Promise.all([
        import("@zxcvbn-ts/core"),
        import("@zxcvbn-ts/language-common"),
        import("@zxcvbn-ts/language-en"),
      ])
      return new core.ZxcvbnFactory({
        translations: en.translations,
        graphs: common.adjacencyGraphs,
        dictionary: { ...common.dictionary, ...en.dictionary, app: APP_WORDS },
        useLevenshteinDistance: true,
      })
    })()
    // Allow retry if the chunk fetch fails (offline, deploy skew).
    factoryPromise.catch(() => {
      factoryPromise = null
    })
  }
  return factoryPromise
}

/** Optional: call on mount of set-password screens to warm the chunk. */
export const preloadPasswordStrength = () => void loadFactory().catch(() => {})

export async function estimatePasswordStrength(
  password: string,
  userInputs: string[] = [], // email, display name: penalized as guessable context
): Promise<PasswordStrength> {
  if (password.length === 0) return { level: 0, label: "Weak", guidance: "" }

  const factory = await loadFactory()
  // zxcvbn-ts uses user inputs as whole dictionary words; expand emails /
  // names into their alphanumeric parts so "name1" derived from
  // "name@clinic.example" is penalized as intended.
  const expandedInputs = [
    ...new Set(
      userInputs.flatMap((input) => [
        input,
        ...input
          .toLowerCase()
          .split(/[^a-z0-9]+/)
          .filter((part) => part.length >= 3),
      ]),
    ),
  ]
  const result = factory.check(password.slice(0, MAX_ANALYZED), expandedInputs.filter(Boolean))
  const level = Math.max(1, result.score) as PasswordStrength["level"]

  return {
    level,
    label: LABELS[level],
    guidance: result.feedback.warning || result.feedback.suggestions[0] || "",
  }
}
