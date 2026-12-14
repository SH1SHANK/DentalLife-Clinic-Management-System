/**
 * Local password-strength estimator for auth screens (Pass II polish).
 *
 * Advisory only: the enforced policy (minimum 8 characters + match,
 * validated by form schemas and Supabase Auth) is unchanged and lives in
 * the callers. This module estimates guessing resistance from length
 * (entropy over the character pool actually used) minus penalties for
 * predictability — common passwords, dictionary words, repeated
 * characters, sequential runs and keyboard walks. A zxcvbn-class library
 * was evaluated and rejected on bundle cost (hundreds of KiB of
 * dictionaries in auth chunks); this estimator is ~120 short lists and
 * arithmetic, fully local, and never persists or logs the input.
 *
 * A password can satisfy the minimum policy yet score Weak here, and a
 * long passphrase can score Excellent — the UI surfaces the enforced
 * requirements as their own checklist so the distinction stays clear.
 */

export interface PasswordStrength {
  /** 0 = untouched, 1 Weak … 4 Excellent. */
  level: 0 | 1 | 2 | 3 | 4
  label: "Weak" | "Fair" | "Strong" | "Excellent"
  /** Single most useful improvement hint for this specific password. */
  guidance: string
}

const COMMON_PASSWORDS = new Set([
  "password", "password1", "password123", "123456", "12345678", "123456789",
  "1234567890", "12345", "123123", "111111", "000000", "qwerty", "qwerty123",
  "abc123", "letmein", "admin", "administrator", "welcome", "welcome123",
  "iloveyou", "monkey", "dragon", "football", "baseball", "sunshine",
  "master", "shadow", "superman", "trustno1", "michael", "ninja", "mustang",
  "charlie", "jordan", "taylor", "computer", "michelle", "jessica",
  "pepper", "654321", "1234567", "1234", "123", "qwertyuiop", "asdfgh",
  "zxcvbn", "1q2w3e4r", "1qaz2wsx", "password1234", "dental", "dentist",
  "clinic123", "hospital", "doctor123", "india123", "mumbai123",
])

const DICTIONARY_WORDS = [
  "password", "admin", "welcome", "secret", "master", "doctor", "hospital",
  "dental", "dentist", "tooth", "teeth", "clinic", "patient", "medical",
  "india", "mumbai", "delhi", "chennai", "kolkata", "bangalore", "hyderabad",
  "punjab", "gujarat", "summer", "winter", "spring", "autumn", "monkey",
  "dragon", "shadow", "sunshine", "football", "computer", "internet",
  "computer", "123456", "qwerty", "letmein", "iloveyou", "princess",
  "flower", "happy", "smile", "smile123", "family", "children", "forever",
  "together", "beautiful", "chocolate", "coffee", "caffeine", "morning",
  "evening", "holiday", "vacation", "birthday", "wedding", "marriage",
]

const SEQUENCE_SOURCES = [
  "abcdefghijklmnopqrstuvwxyz",
  "0123456789",
  "qwertyuiop",
  "asdfghjkl",
  "zxcvbnm",
]

function longestSequenceRun(lower: string): number {
  let best = 0
  for (const source of SEQUENCE_SOURCES) {
    for (const seq of [source, [...source].reverse().join("")]) {
      for (let i = 0; i + 4 <= seq.length; i++) {
        if (lower.includes(seq.slice(i, i + 4))) {
          let len = 4
          while (i + len < seq.length && lower.includes(seq.slice(i, i + len + 1))) len++
          if (len > best) best = len
        }
      }
    }
  }
  return best
}

function longestRepeatRun(password: string): number {
  let best = 1
  let run = 1
  for (let i = 1; i < password.length; i++) {
    run = password[i] === password[i - 1] ? run + 1 : 1
    if (run > best) best = run
  }
  return best
}

function repeatedPatternPenalty(password: string): number {
  for (let size = 1; size <= Math.floor(password.length / 2); size++) {
    const unit = password.slice(0, size)
    if (unit.repeat(Math.ceil(password.length / size)).startsWith(password)) {
      const repetitions = Math.floor(password.length / size)
      if (repetitions >= 2) return Math.min(30, 10 * (repetitions - 1))
    }
  }
  return 0
}

export function estimatePasswordStrength(password: string): PasswordStrength {
  const length = [...password].length
  if (length === 0) return { level: 0, label: "Weak", guidance: "" }

  const lower = password.toLowerCase()
  const pool =
    (/[a-z]/.test(password) ? 26 : 0) +
    (/[A-Z]/.test(password) ? 26 : 0) +
    (/\d/.test(password) ? 10 : 0) +
    (/[^A-Za-z0-9]/.test(password) ? 33 : 0)

  const isCommon = COMMON_PASSWORDS.has(lower)
  const dictionaryHit = DICTIONARY_WORDS.some((word) => word.length >= 4 && lower.includes(word))
  const sequenceRun = longestSequenceRun(lower)
  const repeatRun = longestRepeatRun(password)
  const patternPenalty = repeatedPatternPenalty(password)
  const repeatedPattern = patternPenalty > 0
  const hasYear = /(?:19|20)\d{2}/.test(password)

  let bits = pool > 1 ? length * Math.log2(pool) : 0
  if (repeatRun >= 3) bits -= (repeatRun - 2) * 3
  bits -= patternPenalty
  if (sequenceRun >= 4) bits -= (sequenceRun - 2) * 4
  if (dictionaryHit) bits -= 14
  if (hasYear) bits -= 4
  if (isCommon) bits = Math.min(bits, 8)
  // Dictionary-based passwords never reach Excellent, however long:
  // wordlists are the first thing offline crackers try.
  if (dictionaryHit) bits = Math.min(bits, 48)
  bits = Math.max(bits, 0)

  let level: PasswordStrength["level"]
  if (length < 8 || bits < 20) level = 1
  else if (bits < 35) level = 2
  else if (bits < 70) level = 3
  else level = 4

  const label = (["Weak", "Weak", "Fair", "Strong", "Excellent"] as const)[level]

  let guidance: string
  if (isCommon) {
    guidance = "This is a very common password. A less predictable one would resist guessing far better."
  } else if (length < 8) {
    guidance = "A few more characters would make this harder to guess."
  } else if (dictionaryHit) {
    guidance = "Everyday words are easier to guess. A longer passphrase with less predictable words helps."
  } else if (sequenceRun >= 4 || repeatedPattern) {
    guidance = "Sequential or repeated patterns are easy to guess. Mixed-up order is stronger."
  } else if (repeatRun >= 3) {
    guidance = "Repeated characters make passwords easier to guess. Vary them a little."
  } else if (level === 1) {
    guidance = "Try a longer passphrase instead of a predictable pattern."
  } else if (level === 2) {
    guidance = "A little more length or unpredictability would help."
  } else if (level === 3) {
    guidance = "Length and unpredictability make a good combination."
  } else {
    guidance = "Excellent strength. Keep this password unique to DentalLife."
  }

  return { level, label, guidance }
}

/** Back-compat alias for earlier callers/tests. */
export const passwordStrength = estimatePasswordStrength
