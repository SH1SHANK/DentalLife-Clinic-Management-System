export const authNotConfigured =
  "Authentication is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to your environment."

export function mapAuthError(message: string, status?: number): string {
  const normalized = message.toLowerCase()
  if (
    status === 429 ||
    normalized.includes("too many requests") ||
    normalized.includes("rate limit")
  ) {
    return "Too many sign-in attempts. Wait a moment and try again."
  }
  if (
    normalized.includes("invalid login credentials") ||
    normalized.includes("invalid_credentials")
  ) {
    return "The email or password is incorrect."
  }
  if (normalized.includes("banned")) {
    return "This account has been deactivated. Contact the clinic administrator."
  }
  if (
    normalized.includes("from the future") ||
    normalized.includes("clock") ||
    normalized.includes("device time")
  ) {
    return "Your device date or time looks wrong. Check the clock, then try again."
  }
  if (normalized.includes("network") || normalized.includes("fetch")) {
    return "Unable to reach the authentication service. Check your connection and try again."
  }
  return "Unable to sign in right now. Please try again."
}
