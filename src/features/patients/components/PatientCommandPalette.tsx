import * as React from "react"
import {
  CalendarDays,
  CalendarPlus,
  LayoutDashboard,
  Settings,
  ShieldCheck,
  User,
  UserPlus,
  Users,
} from "lucide-react"
import { useNavigate } from "react-router"
import { isSupabaseConfigured } from "@/shared/config/env"
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/shared/ui/primitives/command"
import { Spinner } from "@/shared/ui/primitives/spinner"
import { searchPatients } from "../api/patient-search"
import { patientsKeys, patientsListPolicy } from "../api/query-keys"
import { useAuth, type Capability } from "@/features/auth"
import { useQuery } from "@tanstack/react-query"
import { ANONYMOUS_IDENTITY } from "@/shared/lib/query-identity"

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

interface PaletteCommand {
  id: string
  label: string
  keywords: string
  href: string
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>
  capability?: Capability
  group: "actions" | "navigation"
  shortcut?: string
}

const PALETTE_COMMANDS: PaletteCommand[] = [
  {
    id: "new-patient",
    label: "New patient",
    keywords: "add create register patient",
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
    id: "nav-overview",
    label: "Overview",
    keywords: "dashboard home summary",
    href: "/overview",
    icon: LayoutDashboard,
    capability: "dashboard.view",
    group: "navigation",
  },
  {
    id: "nav-patients",
    label: "Patients",
    keywords: "directory records search patients",
    href: "/patients",
    icon: Users,
    capability: "patients.view",
    group: "navigation",
  },
  {
    id: "nav-calendar",
    label: "Calendar",
    keywords: "appointments schedule visits",
    href: "/calendar",
    icon: CalendarDays,
    capability: "appointments.view",
    group: "navigation",
  },
  {
    id: "nav-profile",
    label: "My Profile",
    keywords: "account password avatar profile",
    href: "/profile",
    icon: User,
    capability: "profile.view",
    group: "navigation",
  },
  {
    id: "nav-team",
    label: "Team & Access",
    keywords: "staff users roles access requests",
    href: "/team",
    icon: ShieldCheck,
    capability: "team.view",
    group: "navigation",
  },
  {
    id: "nav-settings",
    label: "Settings",
    keywords: "google calendar sync integrations settings",
    href: "/settings",
    icon: Settings,
    capability: "settings.manage",
    group: "navigation",
  },
]

// In-memory only: never persisted to browser storage to protect patient privacy.
const recentPatientsByUser = new Map<string, QuickPatientResult[]>()

function recordRecentPatient(userId: string, patient: QuickPatientResult) {
  const existing = recentPatientsByUser.get(userId) ?? []
  const next = [patient, ...existing.filter((p) => p.id !== patient.id)].slice(0, 4)
  recentPatientsByUser.set(userId, next)
}

/**
 * Application-wide Command Palette (⌘K / Ctrl+K):
 * combines capability-gated navigation and quick actions with debounced
 * server-side patient search and session-only recent records.
 */
export function PatientCommandPalette({
  open,
  onOpenChange,
}: PatientCommandPaletteProps) {
  const navigate = useNavigate()
  const { state: authState, can } = useAuth()
  const canViewPatients = can("patients.view")
  const identity = React.useMemo(
    () =>
      authState.status === "ready"
        ? {
            clinicId: authState.access.clinicId,
            userId: authState.userId,
            role: authState.access.role,
          }
        : ANONYMOUS_IDENTITY,
    [authState],
  )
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
      trimmed ? 160 : 0,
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
    enabled: open && canViewPatients && isSupabaseConfigured,
    ...patientsListPolicy,
  })

  const rows = searchQuery.data?.rows ?? []
  const recentPatients =
    authState.status === "ready" && !debouncedQuery
      ? recentPatientsByUser.get(authState.userId) ?? []
      : []

  const error = searchQuery.isError
    ? "Could not search patients. Check your connection."
    : null

  const authorizedActions = React.useMemo(
    () =>
      PALETTE_COMMANDS.filter(
        (cmd) =>
          cmd.group === "actions" && (!cmd.capability || can(cmd.capability)),
      ),
    [can],
  )

  const authorizedNav = React.useMemo(
    () =>
      PALETTE_COMMANDS.filter(
        (cmd) =>
          cmd.group === "navigation" && (!cmd.capability || can(cmd.capability)),
      ),
    [can],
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

  return (
    <CommandDialog
      mobileSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Command palette"
      description="Jump to pages, run quick actions, or search patients by name, phone, or OP number"
    >
      <CommandInput
        placeholder="Search patients, pages, or actions..."
        value={query}
        onValueChange={setQuery}
      />
      <CommandList>
        {error && (
          <p role="alert" className="px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
        <CommandEmpty>
          {searchQuery.isFetching ? (
            <span className="inline-flex items-center gap-2 text-gray-500">
              <Spinner className="size-3.5" aria-hidden="true" />
              Searching…
            </span>
          ) : (
            "No matching patients or commands."
          )}
        </CommandEmpty>

        {recentPatients.length > 0 && (
          <CommandGroup heading="Recent patients">
            {recentPatients.map((p) => (
              <CommandItem
                key={`recent-${p.id}`}
                value={`recent ${p.full_name} ${p.op_number} ${p.phone ?? ""}`}
                onSelect={() => selectPatient(p)}
              >
                <User
                  className="mr-2 size-4 text-gray-400"
                  aria-hidden={true}
                />
                <span className="truncate font-medium">{p.full_name}</span>
                <span className="ml-auto text-xs tabular-nums text-gray-500">
                  {p.op_number}
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}

        {canViewPatients && rows.length > 0 && (
          <CommandGroup
            heading={debouncedQuery ? "Matching patients" : "Patients"}
          >
            {rows.map((p) => (
              <CommandItem
                key={p.id}
                value={`${p.full_name} ${p.op_number} ${p.phone ?? ""}`}
                onSelect={() => selectPatient(p)}
              >
                <User
                  className="mr-2 size-4 text-gray-400"
                  aria-hidden={true}
                />
                <span className="truncate font-medium">{p.full_name}</span>
                {p.phone && (
                  <span className="ml-2 hidden text-xs tabular-nums text-gray-400 sm:inline">
                    {p.phone}
                  </span>
                )}
                <span className="ml-auto text-xs tabular-nums text-gray-500">
                  {p.op_number}
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}

        {authorizedActions.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Quick actions">
              {authorizedActions.map((cmd) => (
                <CommandItem
                  key={cmd.id}
                  value={`${cmd.label} ${cmd.keywords}`}
                  onSelect={() => selectDestination(cmd.href)}
                >
                  <cmd.icon
                    className="mr-2 size-4 text-gray-500"
                    aria-hidden={true}
                  />
                  <span>{cmd.label}</span>
                  {cmd.shortcut && (
                    <CommandShortcut>{cmd.shortcut}</CommandShortcut>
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
                  value={`${cmd.label} ${cmd.keywords}`}
                  onSelect={() => selectDestination(cmd.href)}
                >
                  <cmd.icon
                    className="mr-2 size-4 text-gray-500"
                    aria-hidden={true}
                  />
                  <span>{cmd.label}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}
      </CommandList>
    </CommandDialog>
  )
}
