export const welcomeKey = "dentallife:welcome-logo:v1"
export const startupKey = "dentallife:startup:v1"
const memory = new Set<string>()

export function seen(key: string) {
  try {
    const storage = key === welcomeKey ? window.localStorage : window.sessionStorage
    return memory.has(key) || storage.getItem(key) === "1"
  } catch {
    return memory.has(key)
  }
}

export function mark(key: string) {
  memory.add(key)
  try {
    const storage = key === welcomeKey ? window.localStorage : window.sessionStorage
    storage.setItem(key, "1")
  } catch {
    // A restricted browser still plays once during the current page lifetime.
  }
}

export function welcomeUnseen() {
  return !seen(welcomeKey)
}
