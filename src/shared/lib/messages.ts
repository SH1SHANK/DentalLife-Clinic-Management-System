/**
 * DentalLife contextual message catalogue (Experience Polish).
 *
 * A typed, version-controlled, purely local catalogue — no network fetch,
 * no tracking, no backend table. Every feature claim below was validated
 * against the implemented application (command palette, Google Calendar
 * fixed connection, R2 clinical files, passkeys, PWA install, visit
 * amendments, manual invitations, activity audit, preferences).
 *
 * Selection is permission-aware: public surfaces (auth) pass no
 * permission and therefore only ever receive messages with no
 * `permission` requirement and an `auth` surface — never clinical,
 * account-specific, or administrator-only guidance.
 */

export type MessageCategory =
  | "feature-discovery"
  | "productivity"
  | "security"
  | "workflow"
  | "personality"

export type MessageSurface =
  | "auth"
  | "dashboard"
  | "patients"
  | "calendar"
  | "team"
  | "files"
  | "settings"
  | "profile"
  | "shell"

export interface DentalifeMessage {
  id: string
  category: MessageCategory
  /** Short editorial label shown above the text ("Did you know?" etc.). */
  label: string
  text: string
  surfaces: readonly MessageSurface[]
  /** Capability string (owned by features/auth) required to show this. */
  permission?: string
  action?: { label: string; route: string }
}

const discovery = (m: DentalifeMessage) => m
const productivity = (m: DentalifeMessage) => m
const security = (m: DentalifeMessage) => m
const workflow = (m: DentalifeMessage) => m
const personality = (m: DentalifeMessage) => m

export const DENTALIFE_MESSAGES: readonly DentalifeMessage[] = [
  // ---- Feature discovery (12) ----
  discovery({ id: "disc-palette", category: "feature-discovery", label: "Did you know?", text: "Less searching, more caring — the command palette jumps to any patient or page.", surfaces: ["shell", "dashboard", "patients"] }),
  discovery({ id: "disc-today", category: "feature-discovery", label: "Good to know", text: "Your next appointment is never more than a glance away on the Today screen.", surfaces: ["dashboard", "auth"] }),
  discovery({ id: "disc-files", category: "feature-discovery", label: "Did you know?", text: "Scans and documents live with the patient record, not in a Downloads folder.", surfaces: ["files", "patients"] }),
  discovery({ id: "disc-google", category: "feature-discovery", label: "Good to know", text: "Connect the clinic calendar once, and appointment invitations go out with your bookings.", surfaces: ["settings", "calendar"], permission: "settings.manage" }),
  discovery({ id: "disc-shortcuts", category: "feature-discovery", label: "Did you know?", text: "Every keyboard shortcut lives in one place — View shortcuts, whenever you need it.", surfaces: ["shell", "profile"] }),
  discovery({ id: "disc-history", category: "feature-discovery", label: "Good to know", text: "Every visit stays connected to the treatment plan it belongs to.", surfaces: ["patients"] }),
  discovery({ id: "disc-search", category: "feature-discovery", label: "Did you know?", text: "Search finds patients by name, OP number or phone — no perfect spelling required.", surfaces: ["patients", "shell"] }),
  discovery({ id: "disc-invite", category: "feature-discovery", label: "Good to know", text: "One invitation link is all your next team member needs to join.", surfaces: ["team"], permission: "team.manage" }),
  discovery({ id: "disc-activity", category: "feature-discovery", label: "Did you know?", text: "Team changes are recorded in Activity, so nothing becomes a mystery later.", surfaces: ["team"], permission: "team.view" }),
  discovery({ id: "disc-calendar", category: "feature-discovery", label: "Good to know", text: "Day, week, month or agenda — the calendar adapts to how you plan.", surfaces: ["calendar"] }),
  discovery({ id: "disc-calendar-drag", category: "feature-discovery", label: "Good to know", text: "In day or week view, drag an appointment to a new time to reschedule it.", surfaces: ["calendar"], permission: "appointments.view" }),
  discovery({ id: "disc-treatments", category: "feature-discovery", label: "Did you know?", text: "Treatment plans and their sessions sit alongside the visits they produced.", surfaces: ["patients"] }),
  discovery({ id: "disc-request", category: "feature-discovery", label: "Good to know", text: "No account yet? Requesting access takes a minute — no password needed.", surfaces: ["auth"] }),

  // ---- Productivity (8) ----
  productivity({ id: "prod-shortcuts", category: "productivity", label: "A little tip", text: "Keyboard shortcuts: small habits, surprisingly big time savings.", surfaces: ["shell", "profile"] }),
  productivity({ id: "prod-search", category: "productivity", label: "A little tip", text: "A quick search beats five clicks through a sidebar.", surfaces: ["shell", "patients", "auth"] }),
  productivity({ id: "prod-tomorrow", category: "productivity", label: "Good to know", text: "A glance at tomorrow's schedule makes today's ending calmer.", surfaces: ["calendar", "dashboard"] }),
  productivity({ id: "prod-install", category: "productivity", label: "A little tip", text: "Install DentalLife as an app on this device, where supported — it opens like any other app.", surfaces: ["shell", "auth", "profile"] }),
  productivity({ id: "prod-op-copy", category: "productivity", label: "Did you know?", text: "Copy any OP number straight from the patient directory with one click.", surfaces: ["patients"] }),
  productivity({ id: "prod-start-visit", category: "productivity", label: "Good to know", text: "Start the visit right from Next up — the record is already attached.", surfaces: ["dashboard"] }),
  productivity({ id: "prod-landing", category: "productivity", label: "A little tip", text: "Choose Today, Patients or Calendar as your landing page in preferences.", surfaces: ["profile", "settings"] }),
  productivity({ id: "prod-themes", category: "productivity", label: "Good to know", text: "Light, dark or system — with an accent that feels like your clinic.", surfaces: ["profile", "auth"] }),

  // ---- Security & privacy (6) ----
  security({ id: "sec-passkey", category: "security", label: "Good to know", text: "A passkey means one less password to remember — and nothing to phish.", surfaces: ["auth", "profile"] }),
  security({ id: "sec-unique", category: "security", label: "A little tip", text: "Strong passwords are good. Unique passwords are even better.", surfaces: ["auth", "profile"] }),
  security({ id: "sec-invite-link", category: "security", label: "Good to know", text: "Invitation links are personal, temporary, and made for one recipient.", surfaces: ["auth", "team"] }),
  security({ id: "sec-identity", category: "security", label: "Good to know", text: "An account is an identity. Clinic access is a separate permission.", surfaces: ["auth", "team"] }),
  security({ id: "sec-share-links", category: "security", label: "A little tip", text: "Share invitation links freely. Never share account credentials.", surfaces: ["auth", "team"], permission: "team.manage" }),
  security({ id: "sec-deactivate", category: "security", label: "Good to know", text: "Deactivated accounts lose access immediately — no waiting period.", surfaces: ["team"], permission: "team.manage_roles" }),

  // ---- Workflow guidance (6) ----
  workflow({ id: "wf-approval", category: "workflow", label: "Good to know", text: "Approving a request sends an invitation — membership starts when they accept it.", surfaces: ["team"], permission: "team.manage" }),
  workflow({ id: "wf-request", category: "workflow", label: "Did you know?", text: "Access requests never ask for a password. Access itself always starts with an invitation.", surfaces: ["auth"] }),
  workflow({ id: "wf-op-numbers", category: "workflow", label: "Good to know", text: "OP numbers can't repeat, so patient records stay unambiguous.", surfaces: ["patients"] }),
  workflow({ id: "wf-clinic-hours", category: "workflow", label: "A little tip", text: "Appointments respect clinic hours and slot times automatically.", surfaces: ["calendar", "settings"] }),
  workflow({ id: "wf-previews", category: "workflow", label: "Did you know?", text: "Open scans and PDFs right from the patient record — no downloads needed.", surfaces: ["files", "patients"] }),
  workflow({ id: "wf-amendments", category: "workflow", label: "Good to know", text: "Corrected a visit note? The original stays on record, with who changed it and why.", surfaces: ["patients"] }),

  // ---- Subtle personality (8) ----
  personality({ id: "per-paperwork", category: "personality", label: "Good to know", text: "Less paperwork. More patient care.", surfaces: ["auth", "dashboard", "shell"] }),
  personality({ id: "per-organised", category: "personality", label: "A little tip", text: "A well-organised clinic is a beautiful thing.", surfaces: ["dashboard", "auth"] }),
  personality({ id: "per-polish", category: "personality", label: "Did you know?", text: "Even your software deserves a little polish.", surfaces: ["auth", "profile"] }),
  personality({ id: "per-fewer-clicks", category: "personality", label: "Good to know", text: "Fewer clicks. More time for the things that matter.", surfaces: ["shell", "auth"] }),
  personality({ id: "per-dark-mode", category: "personality", label: "A little tip", text: "Your browser called. It appreciates the dark mode.", surfaces: ["profile", "auth"] }),
  personality({ id: "per-smile", category: "personality", label: "Good to know", text: "A little order behind every healthy smile.", surfaces: ["dashboard", "auth"] }),
  personality({ id: "per-invisible", category: "personality", label: "Did you know?", text: "Good workflows should feel almost invisible.", surfaces: ["shell"] }),
  personality({ id: "per-less-dental", category: "personality", label: "Good to know", text: "Making the administrative side of dentistry a little less dental.", surfaces: ["auth", "dashboard"] }),
]

export const MESSAGE_CATEGORY_LABELS: Record<MessageCategory, string> = {
  "feature-discovery": "Did you know?",
  productivity: "A little tip",
  security: "Good to know",
  workflow: "Good to know",
  personality: "Good to know",
}

export interface MessageSelectionContext {
  surface: MessageSurface
  /** Caller's capability; omit on public surfaces (permissioned messages excluded). */
  permission?: string
  /** Recently shown ids to avoid immediate repetition. */
  excludeIds?: readonly string[]
  /** Injectable random for deterministic tests. Defaults to Math.random. */
  random?: () => number
}

export function selectDentalifeMessage(ctx: MessageSelectionContext): DentalifeMessage | null {
  const eligible = DENTALIFE_MESSAGES.filter((message) => {
    if (!message.surfaces.includes(ctx.surface)) return false
    if (message.permission && message.permission !== ctx.permission) return false
    return true
  })
  if (eligible.length === 0) return null
  const excl = new Set(ctx.excludeIds ?? [])
  const fresh = eligible.filter((message) => !excl.has(message.id))
  const pool = fresh.length > 0 ? fresh : eligible
  const random = ctx.random ?? Math.random
  const index = Math.min(pool.length - 1, Math.floor(random() * pool.length))
  return pool[index]
}
