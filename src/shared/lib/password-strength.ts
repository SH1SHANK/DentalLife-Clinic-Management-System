/**
 * Advisory password-strength model for auth screens (Pass II).
 *
 * The enforced policy is unchanged (minimum 8 characters + confirmation
 * match, validated by the form schemas and Supabase Auth). This module
 * only drives the segmented indicator + rule checklist UI; it never
 * accepts or rejects a password by itself.
 */

export interface PasswordRule {
  id: "length" | "case" | "number" | "symbol"
  label: string
  satisfied: boolean
  enforced: boolean
}

export interface PasswordStrength {
  /** 0–4 segmented meter level. */
  level: 0 | 1 | 2 | 3 | 4
  label: "Too short" | "Weak" | "Fair" | "Good" | "Strong"
  rules: PasswordRule[]
}

export function passwordStrength(password: string): PasswordStrength {
  const rules: PasswordRule[] = [
    {
      id: "length",
      label: "At least 8 characters",
      satisfied: password.length >= 8,
      enforced: true,
    },
    {
      id: "case",
      label: "Uppercase and lowercase letters",
      satisfied: /[a-z]/.test(password) && /[A-Z]/.test(password),
      enforced: false,
    },
    {
      id: "number",
      label: "A number",
      satisfied: /\d/.test(password),
      enforced: false,
    },
    {
      id: "symbol",
      label: "A symbol",
      satisfied: /[^A-Za-z0-9\s]/.test(password),
      enforced: false,
    },
  ]

  if (password.length === 0) return { level: 0, label: "Too short", rules }
  if (password.length < 8) return { level: 1, label: "Too short", rules }

  const variety = rules.slice(1).filter((rule) => rule.satisfied).length
  const long = password.length >= 12
  const passphrase = password.length >= 20
  const score = 1 + variety + (long ? 1 : 0) + (passphrase ? 1 : 0)
  const level = Math.min(4, Math.max(2, score)) as PasswordStrength["level"]
  const label = level >= 4 ? "Strong" : level === 3 ? "Good" : "Fair"
  return { level, label, rules }
}
