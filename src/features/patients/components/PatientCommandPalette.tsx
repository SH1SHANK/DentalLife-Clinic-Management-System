import * as React from "react"
import { DicebearAvatar } from "@/shared/ui/primitives/dicebear-avatar"
import {
  CalendarDays,
  CalendarPlus,
  LayoutDashboard,
  Pencil,
  Phone,
  Mail,
  PanelLeft,
  Search,
  ShieldCheck,
  Stethoscope,
  User,
  UserPlus,
  Users,
} from "lucide-react"
import { useLocation, useNavigate } from "react-router"
import { isSupabaseConfigured } from "@/shared/config/env"
import {
  CommandDialog,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/shared/ui/primitives/command"
import { Kbd } from "@/shared/ui/primitives/kbd"
import { Spinner } from "@/shared/ui/primitives/spinner"
import { loadPatient } from "../api/patients"
import {
  getRecentPatients,
  recordRecentPatient,
  searchAppointmentsForPalette,
  searchPatients,
} from "../api/patient-search"
import { patientsKeys, patientsListPolicy, patientRecordPolicy } from "../api/query-keys"
import { useAuth, type Capability } from "@/features/auth"
import { useQuery } from "@tanstack/react-query"
import { ANONYMOUS_IDENTITY } from "@/shared/lib/query-identity"
import { formatKolkataDateTime } from "@/shared/lib/date"

interface QuickPatientResult {
  id: string
  op_number: string
  full_name: string
  phone: string | null
}

interface PatientCommandPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

type PaletteAction = "toggle-sidebar" | "focus-directory-search"

interface PaletteCommand {
  id: string
  label: string
  keywords: string
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>
  capability?: Capability
  group: "actions" | "navigation"
  shortcut?: string
  href?: string
  action?: PaletteAction
}

const PALETTE_COMMANDS: PaletteCommand[] = [
  {
    id: "new-patient",
    label: "New patient",
    keywords: "add create register patient signup",
    href: "/patients/new",
    icon: UserPlus,
    capability: "patients.manage",
    group: "actions",
  },
  {
    id: "book-appointment",
    label: "Open appointment calendar",
    keywords: "book schedule appointment slot calendar",
    href: "/calendar",
    icon: CalendarPlus,
    capability: "appointments.view",
    group: "actions",
  },
  {
    id: "toggle-sidebar",
    label: "Toggle sidebar",
    keywords: "collapse expand sidebar rail navigation",
    icon: PanelLeft,
    group: "actions",
    action: "toggle-sidebar",
    shortcut: "\\",
  },
  {
    id: "nav-today",
    label: "Today",
    keywords: "dashboard home overview summary today schedule",
    href: "/today",
    icon: LayoutDashboard,
    capability: "dashboard.view",
    group: "navigation",
  },
  {
    id: "nav-patients",
    label: "Patients",
    keywords: "directory records search patients list",
    href: "/patients",
    icon: Users,
    capability: "patients.view",
    group: "navigation",
  },
  {
    id: "nav-calendar",
    label: "Calendar",
    keywords: "appointments schedule visits diary",
    href: "/calendar",
    icon: CalendarDays,
    capability: "appointments.view",
    group: "navigation",
  },
  {
    id: "nav-profile",
    label: "My Profile",
    keywords: "account password avatar profile personal",
    href: "/profile",
    icon: User,
    capability: "profile.view",
    group: "navigation",
  },
  {
    id: "nav-team",
    label: "Team & Access",
    keywords: "staff users roles access requests members",
    href: "/team",
    icon: ShieldCheck,
    capability: "team.view",
    group: "navigation",
  },
  {
    id: "nav-administration",
    label: "Clinic administration",
    keywords: "admin clinic google calendar configuration settings",
    href: "/profile?tab=administration",
    icon: ShieldCheck,
    capability: "settings.manage",
    group: "navigation",
  },
]

function queryTokens(raw: string): string[] {
  return raw.trim().toLowerCase().split(/\s+/).filter(Boolean)
}

/** Local command filtering with small deterministic ranking tiers. */
function filterCommands(commands: PaletteCommand[], rawQuery: string): PaletteCommand[] {
  const tokens = queryTokens(rawQuery)
  if (tokens.length === 0) return commands
  const lowered = rawQuery.trim().toLowerCase()
  return commands
    .map((cmd, index) => {
      const label = cmd.label.toLowerCase()
      const haystack = `${cmd.label} ${cmd.keywords}`.toLowerCase()
      if (!tokens.every((t) => haystack.includes(t))) return null
      const tier = label.startsWith(tokens[0]) ? 0 : label.includes(lowered) ? 1 : 2
      return { cmd, index, tier }
    })
    .filter((entry): entry is { cmd: PaletteCommand; index: number; tier: number } => entry !== null)
    .sort((a, b) => a.tier - b.tier || a.index - b.index)
    .map((entry) => entry.cmd)
}

/** Exact-identifier-first ranking over the bounded remote result set. */
function rankPatients(rows: QuickPatientResult[], rawQuery: string): QuickPatientResult[] {
  const q = rawQuery.trim().toLowerCase()
  if (!q) return rows
  const qCode = q.replace(/[\s-]/g, "")
  const qDigits = q.replace(/\D/g, "")
  const tokens = queryTokens(rawQuery)
  const tier = (p: QuickPatientResult): number => {
    if (p.op_number.toLowerCase() === qCode) return 0
    const phoneDigits = p.phone?.replace(/\D/g, "") ?? ""
    if (qDigits.length >= 4 && phoneDigits.endsWith(qDigits)) return 1
    const name = p.full_name.toLowerCase()
    if (name.startsWith(q)) return 2
    if (tokens.every((t) => name.includes(t))) return 3
    if (name.includes(q)) return 4
    return 5
  }
  return rows
    .map((p, index) => ({ p, index, tier: tier(p) }))
    .sort((a, b) => a.tier - b.tier || a.index - b.index)
    .map((entry) => entry.p)
}

/** Safe React-composed match highlighting (exact substring only). */
function Highlighted({ text, query }: { text: string; query: string }) {
  const tokens = queryTokens(query)
  if (tokens.length === 0) return <>{text}</>
  const lower = text.toLowerCase()
  let best: { start: number; end: number } | null = null
  for (const token of tokens) {
    const start = lower.indexOf(token)
    if (start >= 0 && (!best || start < best.start || (start === best.start && token.length > best.end - best.start))) {
      best = { start, end: start + token.length }
    }
  }
  if (!best) return <>{text}</>
  return (
    <>
      {text.slice(0, best.start)}
      <mark className="rounded-[3px] bg-primary-soft px-0.5 text-primary-hover">
        {text.slice(best.start, best.end)}
      </mark>
      {text.slice(best.end)}
    </>
  )
}

// Recent patients live in patient-search.ts (session-scoped, in memory
// only, single signed-in user) so the record page can register visits
// without importing this component.

/**
 * Application-wide Command Palette (⌘K / Ctrl+K):
 * capability-gated navigation + quick actions (local fuzzy filtering),
 * debounced server-side patient search with exact-identifier ranking,
 * bounded upcoming-appointment search, contextual current-patient
 * commands, and session-only recent records. cmdk filtering is disabled
 * (`shouldFilter={false}`) so valid remote results are never removed by
 * a second local filter — local commands are ranked here instead.
 */
export function PatientCommandPalette({
  open,
  onOpenChange,
}: PatientCommandPaletteProps) {
  const navigate = useNavigate()
  const location = useLocation()
  const { state: authState, can } = useAuth()
  const canViewPatients = can("patients.view")
  const canViewAppointments = can("appointments.view")
  const identity = React.useMemo(
    () =>
      authState.status === "ready"
        ? {
            userId: authState.userId,
            role: authState.access.role,
          }
        : ANONYMOUS_IDENTITY,
    [authState],
  )
  const userId = authState.status === "ready" ? authState.userId : "anonymous"
  const [query, setQuery] = React.useState("")
  const [debouncedQuery, setDebouncedQuery] = React.useState("")

  React.useEffect(() => {
    if (!open) {
      setQuery("")
      setDebouncedQuery("")
    }
  }, [open])

  React.useEffect(() => {
    const trimmed = query.trim()
    const timer = window.setTimeout(
      () => setDebouncedQuery(trimmed),
      trimmed ? 180 : 0,
    )
    return () => window.clearTimeout(timer)
  }, [query])

  const searchQuery = useQuery({
    queryKey: patientsKeys.search(identity, debouncedQuery, 10),
    queryFn: () =>
      searchPatients<QuickPatientResult>({
        query: debouncedQuery,
        limit: 10,
        select: "id, op_number, full_name, phone",
      }),
    enabled: open && canViewPatients && isSupabaseConfigured && debouncedQuery.length > 0,
    ...patientsListPolicy,
  })

  const appointmentsQuery = useQuery({
    queryKey: ["command-palette", "appointments", identity, debouncedQuery] as const,
    queryFn: () => searchAppointmentsForPalette(debouncedQuery),
    enabled: open && canViewAppointments && isSupabaseConfigured && debouncedQuery.trim().length >= 2,
    ...patientsListPolicy,
  })

  const currentPatientMatch = location.pathname.match(/^\/patients\/([^/]+)(?:\/edit)?$/)
  const currentPatientId =
    currentPatientMatch && currentPatientMatch[1] !== "new" ? currentPatientMatch[1] : null
  const currentPatientQuery = useQuery({
    queryKey: patientsKeys.record(identity, currentPatientId ?? ""),
    queryFn: () => loadPatient(currentPatientId as string),
    enabled: open && canViewPatients && isSupabaseConfigured && !!currentPatientId,
    ...patientRecordPolicy,
  })
  const currentPatient = currentPatientQuery.data?.patient

  // Results belong to the debounced query; while the user is still typing
  // (debounce pending) the previous query's rows are already obsolete.
  const querySettled = debouncedQuery === query.trim()
  const rows = React.useMemo(
    () => (querySettled ? rankPatients(searchQuery.data?.rows ?? [], debouncedQuery) : []),
    [searchQuery.data, debouncedQuery, querySettled],
  )
  const appointmentRows = querySettled ? (appointmentsQuery.data ?? []) : []
  const recentPatients =
    authState.status === "ready" && !debouncedQuery
      ? getRecentPatients(authState.userId)
      : []

  const error = searchQuery.isError || appointmentsQuery.isError
    ? "Could not search. Check your connection — commands below still work."
    : null

  const coarsePointer = React.useMemo(
    () =>
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(pointer: coarse)").matches,
    [],
  )

  const authorizedActions = React.useMemo(
    () =>
      filterCommands(
        PALETTE_COMMANDS.filter(
          (cmd) =>
            cmd.group === "actions" &&
            (!cmd.capability || can(cmd.capability)) &&
            // Sidebar toggling is a desktop affordance; hide it on touch.
            !(cmd.id === "toggle-sidebar" && coarsePointer),
        ),
        query,
      ),
    [can, coarsePointer, query],
  )

  const authorizedNav = React.useMemo(
    () =>
      filterCommands(
        PALETTE_COMMANDS.filter(
          (cmd) =>
            cmd.group === "navigation" && (!cmd.capability || can(cmd.capability)),
        ),
        query,
      ),
    [can, query],
  )

  const isMac = React.useMemo(
    () =>
      typeof navigator !== "undefined" &&
      /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent),
    [],
  )

  const selectDestination = (href: string) => {
    onOpenChange(false)
    navigate(href)
  }

  const selectPatient = (patient: QuickPatientResult) => {
    if (authState.status === "ready") {
      recordRecentPatient(authState.userId, patient)
    }
    onOpenChange(false)
    navigate(`/patients/${patient.id}`)
  }

  const selectAppointment = (appointmentId: string, date: string) => {
    try {
      window.sessionStorage.setItem(`dentallife:calendar-date:${userId}`, date)
    } catch {
      // Ignore storage access errors; calendar still opens at today.
    }
    onOpenChange(false)
    navigate("/calendar")
    void appointmentId
  }

  const onActionCommand = (action: PaletteAction) => {
    onOpenChange(false)
    if (action === "toggle-sidebar") {
      window.dispatchEvent(new CustomEvent("dentallife:toggle-sidebar"))
    } else if (action === "focus-directory-search") {
      window.setTimeout(() => {
        document.getElementById("patients-search-input")?.focus()
      }, 50)
    }
  }

  const onCommandSelect = (cmd: PaletteCommand) => {
    if (cmd.action) onActionCommand(cmd.action)
    else if (cmd.href) selectDestination(cmd.href)
  }

  const showContextual = Boolean(currentPatientId && currentPatient)
  const firstName = currentPatient?.full_name.split(" ")[0]
  const hasAnyResults =
    rows.length > 0 ||
    appointmentRows.length > 0 ||
    authorizedActions.length > 0 ||
    authorizedNav.length > 0 ||
    recentPatients.length > 0 ||
    showContextual
  const remoteSearching = !querySettled || searchQuery.isFetching || appointmentsQuery.isFetching

  return (
    <CommandDialog
      mobileSheet
      shouldFilter={false}
      open={open}
      onOpenChange={onOpenChange}
      title="Command palette"
      description="Jump to pages, run quick actions, or search patients by name, phone, or OP number"
      className="sm:max-w-xl"
    >
      <CommandInput
        placeholder="Search patients, appointments, or commands…"
        value={query}
        onValueChange={setQuery}
        aria-label="Search patients, appointments, or commands"
      />
      <CommandList>
        {error && (
          <p role="alert" className="px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}

        {showContextual && currentPatient && (
          <CommandGroup heading={`Current patient · ${currentPatient.full_name}`}>
            <CommandItem
              value={`current-view-${currentPatient.id}`}
              onSelect={() => selectDestination(`/patients/${currentPatient.id}`)}
            >
              <DicebearAvatar id={currentPatient.id} name={currentPatient.full_name} className="mr-2 size-6 shrink-0" />
              <span>View record</span>
              <span className="ml-auto text-xs tabular-nums text-text-muted">
                {currentPatient.op_number}
              </span>
            </CommandItem>
            {can("patients.manage") && (
              <CommandItem
                value={`current-start-visit-${currentPatient.id}`}
                onSelect={() => {
                  onOpenChange(false)
                  window.dispatchEvent(
                    new CustomEvent("dentallife:start-visit", {
                      detail: { patientId: currentPatient.id },
                    }),
                  )
                }}
              >
                <Stethoscope className="mr-2 size-4 text-text-muted" aria-hidden={true} />
                <span>New visit</span>
                <span className="ml-auto text-xs text-text-muted">Independent consultation</span>
              </CommandItem>
            )}
            {can("patients.manage") && (
              <CommandItem
                value={`current-edit-${currentPatient.id}`}
                onSelect={() => selectDestination(`/patients/${currentPatient.id}/edit`)}
              >
                <Pencil className="mr-2 size-4 text-text-muted" aria-hidden={true} />
                <span>Edit details</span>
              </CommandItem>
            )}
            {currentPatient.phone && (
              <CommandItem
                value={`current-call-${currentPatient.id}`}
                onSelect={() => {
                  onOpenChange(false)
                  window.location.href = `tel:${currentPatient.phone?.replace(/[^+\d]/g, "")}`
                }}
              >
                <Phone className="mr-2 size-4 text-text-muted" aria-hidden={true} />
                <span>Call {firstName}</span>
              </CommandItem>
            )}
            {currentPatient.email && (
              <CommandItem
                value={`current-email-${currentPatient.id}`}
                onSelect={() => {
                  onOpenChange(false)
                  window.location.href = `mailto:${currentPatient.email}`
                }}
              >
                <Mail className="mr-2 size-4 text-text-muted" aria-hidden={true} />
                <span>Email {firstName}</span>
              </CommandItem>
            )}
          </CommandGroup>
        )}

        {recentPatients.length > 0 && (
          <CommandGroup heading="Recent patients">
            {recentPatients.map((p) => (
              <CommandItem
                key={`recent-${p.id}`}
                value={`recent-${p.id}`}
                onSelect={() => selectPatient(p)}
              >
                <DicebearAvatar id={p.id} name={p.full_name} className="mr-2 size-6 shrink-0" />
                <span className="truncate font-medium">{p.full_name}</span>
                <span className="ml-auto text-xs tabular-nums text-text-muted">
                  {p.op_number}
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}

        {rows.length > 0 && (
          <CommandGroup heading={debouncedQuery ? "Matching patients" : "Patients"}>
            {rows.map((p) => (
              <CommandItem
                key={p.id}
                value={`patient-${p.id}`}
                onSelect={() => selectPatient(p)}
              >
                <DicebearAvatar id={p.id} name={p.full_name} className="mr-2 size-6 shrink-0" />
                <span className="truncate font-medium">
                  <Highlighted text={p.full_name} query={debouncedQuery} />
                </span>
                {p.phone && (
                  <span className="ml-2 hidden text-xs tabular-nums text-text-muted sm:inline">
                    <Highlighted text={p.phone} query={debouncedQuery} />
                  </span>
                )}
                <span className="ml-auto text-xs tabular-nums text-text-muted">
                  <Highlighted text={p.op_number} query={debouncedQuery} />
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}

        {appointmentRows.length > 0 && (
          <CommandGroup heading="Appointments">
            {appointmentRows.map((appt) => (
              <CommandItem
                key={`appt-${appt.id}`}
                value={`appointment-${appt.id}`}
                onSelect={() => selectAppointment(appt.id, appt.date)}
              >
                <CalendarDays className="mr-2 size-4 text-text-muted" aria-hidden={true} />
                <span className="truncate font-medium">
                  <Highlighted text={appt.patient_name} query={debouncedQuery} />
                </span>
                <span className="ml-2 hidden text-xs text-text-muted sm:inline">
                  {appt.reason}
                </span>
                <span className="ml-auto text-xs whitespace-nowrap tabular-nums text-text-muted">
                  {formatKolkataDateTime(appt.start_at)}
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}

        {location.pathname === "/patients" && canViewPatients && (
          <CommandGroup heading="This workspace">
            <CommandItem
              value="focus-directory-search"
              onSelect={() => onActionCommand("focus-directory-search")}
            >
              <Search className="mr-2 size-4 text-text-muted" aria-hidden={true} />
              <span>Focus patient search</span>
              <span className="ml-auto">
                <Kbd>/</Kbd>
              </span>
            </CommandItem>
          </CommandGroup>
        )}

        {authorizedActions.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Quick actions">
              {authorizedActions.map((cmd) => (
                <CommandItem
                  key={cmd.id}
                  value={`command-${cmd.id}`}
                  onSelect={() => onCommandSelect(cmd)}
                >
                  <cmd.icon className="mr-2 size-4 text-text-muted" aria-hidden={true} />
                  <span>
                    <Highlighted text={cmd.label} query={query} />
                  </span>
                  {cmd.shortcut && (
                    <span className="ml-auto">
                      <Kbd>{isMac ? `⌘${cmd.shortcut}` : `Ctrl+${cmd.shortcut}`}</Kbd>
                    </span>
                  )}
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}

        {authorizedNav.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Navigation">
              {authorizedNav.map((cmd) => (
                <CommandItem
                  key={cmd.id}
                  value={`nav-${cmd.id}`}
                  onSelect={() => onCommandSelect(cmd)}
                >
                  <cmd.icon className="mr-2 size-4 text-text-muted" aria-hidden={true} />
                  <span>
                    <Highlighted text={cmd.label} query={query} />
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}

        {query.trim() && !hasAnyResults && (
          <div className="px-3 py-6 text-center">
            {remoteSearching ? (
              <span className="inline-flex items-center gap-2 text-sm text-text-muted">
                <Spinner className="size-3.5" aria-hidden="true" />
                Searching…
              </span>
            ) : (
              <p className="text-sm text-text-muted">No matches for “{query.trim()}”</p>
            )}
          </div>
        )}
        {remoteSearching && hasAnyResults && (
          <p className="flex items-center gap-2 px-3 py-1.5 text-xs text-text-muted">
            <Spinner className="size-3" aria-hidden="true" />
            Searching…
          </p>
        )}
      </CommandList>
      <div className="hidden items-center gap-4 border-t border-border px-3 py-2 text-xs text-text-muted sm:flex">
        <span className="inline-flex items-center gap-1.5">
          <Kbd>↑↓</Kbd> Navigate
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Kbd>↵</Kbd> Open
        </span>
        <span className="ml-auto inline-flex items-center gap-1.5">
          <Kbd>{isMac ? "⌘K" : "Ctrl+K"}</Kbd> Toggle
        </span>
      </div>
    </CommandDialog>
  )
}
