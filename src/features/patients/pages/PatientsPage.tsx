import * as React from "react"
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CalendarDays,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Columns3,
  Copy,
  Ellipsis,
  Eye,
  Pencil,
  Phone,
  Plus,
  Search,
  SlidersHorizontal,
  Stethoscope,
  UserPlus,
  Users,
  X,
} from "lucide-react"
import { Link, useNavigate } from "react-router"
import { Button } from "@/shared/ui/primitives/button"
import { useShellHeader } from "@/shared/ui/shell"
import { Alert, AlertDescription } from "@/shared/ui/primitives/alert"
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuTrigger,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/shared/ui/composites"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/shared/ui/primitives/empty"
import { Input } from "@/shared/ui/primitives/input"
import { Kbd } from "@/shared/ui/primitives/kbd"
import { Skeleton } from "@/shared/ui/primitives/skeleton"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/ui/primitives/select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/ui/primitives/table"
import { formatDateIN, formatKolkataDateTime, getTodayInKolkata, isoToKolkataParts } from "@/shared/lib/date"
import { cn } from "@/shared/lib/utils"
import { notifySuccess } from "@/shared/lib/toast"
import { ageInYears, patientAgeLabel, SEX_OPTIONS } from "../model/demographics"
import {
  loadActiveTreatmentPatientIds,
  loadPatientDirectoryExtras,
  loadPatientDirectoryStats,
  loadUpcomingPatientIds,
  searchPatients,
} from "@/features/patients/api/patient-search"
import { loadPatient } from "../api/patients"
import { DateInputWithPicker } from "../components/DateInputWithPicker"
import { AppointmentDialog, type AppointmentPatientOption } from "@/features/appointments"
import { patientsKeys, patientsListPolicy, patientRecordPolicy } from "@/features/patients/api/query-keys"
import { useAuth } from "@/features/auth"
import { useQuery } from "@tanstack/react-query"
import { ANONYMOUS_IDENTITY } from "@/shared/lib/query-identity"
import { patientSearchContext, type PatientDirectoryState } from "../model/search-context"
import {
  PATIENT_DIRECTORY_COLUMNS,
  getWorkspacePreferences,
  setWorkspacePreferences,
  useWorkspacePreferences,
} from "@/shared/lib/preferences"
import { isSupabaseConfigured } from "@/shared/config/env"

export interface PatientListRow {
  id: string
  op_number: string
  full_name: string
  date_of_birth: string | null
  legacy_age_years: number | null
  legacy_age_recorded_at: string | null
  sex: string | null
  phone: string | null
  phone_secondary: string | null
  created_at: string
  updated_at: string
  last_visit_at?: string | null
  next_start_at?: string | null
  next_reason?: string | null
  past_due_start_at?: string | null
  has_active_treatment?: boolean
  active_treatment_type?: string | null
}

type QuickFilter = PatientDirectoryState["quickFilter"]
type SortColumn =
  | "updated_at"
  | "full_name"
  | "op_number"
  | "created_at"
  | "last_visit_at"
  | "next_start_at"

const AVATAR_TINTS = [
  "bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300",
  "bg-teal-100 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300",
  "bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300",
  "bg-indigo-100 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300",
  "bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300",
  "bg-slate-200 text-slate-600 dark:bg-slate-500/20 dark:text-slate-300",
]

function avatarTint(id: string): string {
  let hash = 0
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0
  return AVATAR_TINTS[hash % AVATAR_TINTS.length]
}

function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("")
}

function PatientAvatar({ id, name, className }: { id: string; name: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
        avatarTint(id),
        className,
      )}
    >
      {initials(name)}
    </span>
  )
}

function relativeDayLabel(dateKey: string, todayKey: string): string | null {
  const toMs = (key: string) => {
    const [y, m, d] = key.split("-").map(Number)
    return Date.UTC(y, m - 1, d)
  }
  const diff = Math.round((toMs(todayKey) - toMs(dateKey)) / 86_400_000)
  if (diff < 0) return null
  if (diff === 0) return "Today"
  if (diff === 1) return "Yesterday"
  if (diff < 7) return `${diff} days ago`
  if (diff < 30) {
    const weeks = Math.floor(diff / 7)
    return `${weeks} week${weeks === 1 ? "" : "s"} ago`
  }
  const months = Math.floor(diff / 30)
  return `${months} month${months === 1 ? "" : "s"} ago`
}

function ageYearsOf(row: PatientListRow, today: string): number | null {
  if (row.date_of_birth) return ageInYears(row.date_of_birth, today)
  return row.legacy_age_years
}

export function PatientsPage() {
  const navigate = useNavigate()
  const { state: authState, can } = useAuth()
  const identity = React.useMemo(
    () =>
      authState.status === "ready"
        ? { userId: authState.userId, role: authState.access.role }
        : ANONYMOUS_IDENTITY,
    [authState],
  )
  const searchRef = React.useRef<HTMLInputElement>(null)
  const initial = React.useMemo(() => patientSearchContext.getState(), [])
  const [query, setQuery] = React.useState(initial.query)
  const [debouncedQuery, setDebouncedQuery] = React.useState(initial.query)
  const [quickFilter, setQuickFilter] = React.useState<QuickFilter>(initial.quickFilter)
  const [sexFilter, setSexFilter] = React.useState(initial.sex)
  const [regFrom, setRegFrom] = React.useState(initial.regFrom)
  const [regTo, setRegTo] = React.useState(initial.regTo)
  const [ageMin, setAgeMin] = React.useState(initial.ageMin)
  const [ageMax, setAgeMax] = React.useState(initial.ageMax)
  const [sortColumn, setSortColumn] = React.useState<SortColumn>(() =>
    (getWorkspacePreferences().patientSortColumn as SortColumn) || "updated_at",
  )
  const [sortDir, setSortDir] = React.useState<"asc" | "desc">(
    () => getWorkspacePreferences().patientSortDir,
  )
  const [page, setPage] = React.useState(initial.page)
  const [pageSize, setPageSize] = React.useState(
    () => getWorkspacePreferences().patientPageSize || 25,
  )
  const workspace = useWorkspacePreferences()
  const prefs = {
    hiddenCols: workspace.patientHiddenCols,
    density: workspace.density,
  }
  const setPrefs = React.useCallback(
    (
      updater:
        | { hiddenCols: string[]; density: "comfortable" | "compact" }
        | ((
            prev: { hiddenCols: string[]; density: "comfortable" | "compact" },
          ) => { hiddenCols: string[]; density: "comfortable" | "compact" }),
    ) => {
      const currentPrefs = getWorkspacePreferences()
      const prev = {
        hiddenCols: currentPrefs.patientHiddenCols,
        density: currentPrefs.density,
      }
      const next = typeof updater === "function" ? updater(prev) : updater
      setWorkspacePreferences({
        patientHiddenCols: next.hiddenCols,
        density: next.density,
      })
    },
    [],
  )
  const [previewId, setPreviewId] = React.useState<string | null>(null)
  const [bookPatient, setBookPatient] = React.useState<AppointmentPatientOption | null>(null)
  const [bookOpen, setBookOpen] = React.useState(false)
  const [copiedOpId, setCopiedOpId] = React.useState<string | null>(null)

  const today = getTodayInKolkata()
  const monthStartIso = `${today.slice(0, 8)}01T00:00:00+05:30`

  // Directory defaults persist through the shared workspace store, so the
  // Profile workspace page and this table never diverge.
  React.useEffect(() => {
    setWorkspacePreferences({ patientSortColumn: sortColumn, patientSortDir: sortDir })
  }, [sortColumn, sortDir])
  React.useEffect(() => {
    setWorkspacePreferences({ patientPageSize: pageSize })
  }, [pageSize])

  React.useEffect(() => {
    patientSearchContext.setState({
      quickFilter,
      sex: sexFilter,
      regFrom,
      regTo,
      ageMin,
      ageMax,
      sortColumn,
      sortDir,
      page,
      pageSize,
    })
  }, [quickFilter, sexFilter, regFrom, regTo, ageMin, ageMax, sortColumn, sortDir, page, pageSize])

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === "/" &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        document.activeElement?.tagName !== "INPUT" &&
        document.activeElement?.tagName !== "TEXTAREA"
      ) {
        e.preventDefault()
        searchRef.current?.focus()
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query.trim())
      setPage(0)
      patientSearchContext.set(query.trim())
    }, 200)
    return () => window.clearTimeout(timer)
  }, [query])

  const statsQuery = useQuery({
    queryKey: ["patients-directory-stats", identity, monthStartIso] as const,
    queryFn: () => {
      if (!isSupabaseConfigured) throw new Error("Database client is not configured.")
      return loadPatientDirectoryStats(monthStartIso)
    },
    enabled: authState.status === "ready",
    ...patientsListPolicy,
  })

  const extrasSortActive = sortColumn === "last_visit_at" || sortColumn === "next_start_at"
  const ageFilterActive = ageMin.trim() !== "" || ageMax.trim() !== ""
  const clientWindow = extrasSortActive || ageFilterActive
  const fetchLimit = clientWindow ? 200 : pageSize
  const fetchOffset = clientWindow ? 0 : page * pageSize

  const patientsQuery = useQuery({
    queryKey: [
      ...patientsKeys.list(identity, debouncedQuery, fetchLimit),
      quickFilter,
      sexFilter,
      regFrom,
      regTo,
      sortColumn,
      sortDir,
      fetchOffset,
      ageMin,
      ageMax,
    ] as const,
    queryFn: async () => {
      if (!isSupabaseConfigured) throw new Error("Database client is not configured.")
      let idIn: string[] | undefined
      if (quickFilter === "upcoming") idIn = await loadUpcomingPatientIds()
      if (quickFilter === "active") idIn = await loadActiveTreatmentPatientIds()
      const createdAfterRaw = regFrom ? `${regFrom}T00:00:00+05:30` : undefined
      const recentAfter = `${today.slice(0, 8)}01T00:00:00+05:30`
      const createdAfter =
        quickFilter === "recent"
          ? [createdAfterRaw, recentAfter].filter(Boolean).sort().at(-1)
          : createdAfterRaw
      const serverSort = ["full_name", "op_number", "created_at", "updated_at"].includes(sortColumn)
        ? { column: sortColumn, ascending: sortDir === "asc" }
        : undefined
      const result = await searchPatients<PatientListRow>({
        query: debouncedQuery,
        limit: fetchLimit,
        offset: fetchOffset,
        sort: serverSort,
        createdAfter,
        createdBefore: regTo ? `${regTo}T23:59:59.999+05:30` : undefined,
        sex: sexFilter !== "any" ? sexFilter : undefined,
        idIn,
      })
      if (result.rows.length === 0) return { ...result, rows: [] as PatientListRow[] }
      const extras = await loadPatientDirectoryExtras(result.rows.map((r) => r.id))
      const merged = result.rows.map((row) => ({
        ...row,
        ...(extras.get(row.id) ?? {
          last_visit_at: null,
          next_start_at: null,
          next_reason: null,
          past_due_start_at: null,
          has_active_treatment: false,
          active_treatment_type: null,
        }),
      }))
      if (!clientWindow) return { ...result, rows: merged }
      // Client-window mode (extras sort / age filter over the fetched set).
      let processed = merged
      if (ageFilterActive) {
        const min = ageMin.trim() === "" ? null : Number(ageMin)
        const max = ageMax.trim() === "" ? null : Number(ageMax)
        processed = processed.filter((row) => {
          const age = ageYearsOf(row, today)
          if (age === null) return false
          if (min !== null && age < min) return false
          if (max !== null && age > max) return false
          return true
        })
      }
      if (extrasSortActive) {
        const key = sortColumn as "last_visit_at" | "next_start_at"
        processed = [...processed].sort((a, b) => {
          const av = a[key] ?? (sortDir === "asc" ? "9999" : "")
          const bv = b[key] ?? (sortDir === "asc" ? "9999" : "")
          return sortDir === "asc" ? av.localeCompare(bv) : bv.localeCompare(av)
        })
      }
      const totalCount = processed.length
      return {
        rows: processed.slice(page * pageSize, page * pageSize + pageSize),
        hasMore: page * pageSize + pageSize < totalCount,
        totalCount,
      }
    },
    enabled: authState.status === "ready",
    placeholderData: (previous) => previous,
    ...patientsListPolicy,
  })

  const patients = patientsQuery.data?.rows ?? []
  const totalCount = patientsQuery.data?.totalCount ?? patients.length
  const pageCount = Math.max(1, Math.ceil(totalCount / pageSize))
  const loading = patientsQuery.isPending || patientsQuery.isFetching
  const error = patientsQuery.isError
    ? "Could not load patients. Check your connection and try again."
    : null
  const fetchPatients = () => {
    void patientsQuery.refetch()
  }

  const previewQuery = useQuery({
    queryKey: patientsKeys.record(identity, previewId ?? ""),
    queryFn: () => loadPatient(previewId as string),
    enabled: Boolean(previewId) && authState.status === "ready",
    ...patientRecordPolicy,
  })
  const previewPatient = previewId
    ? (patients.find((row) => row.id === previewId) ?? null)
    : null
  const previewRecord = previewQuery.data?.patient

  React.useEffect(() => {
    if (!previewId) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPreviewId(null)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [previewId])

  const handleNewFromEmpty = () => {
    navigate("/patients/new", {
      state: { prefillQuery: query.trim() },
    })
  }

  const onListKeyDown = React.useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return
      const links = Array.from(
        e.currentTarget.querySelectorAll<HTMLAnchorElement>("[data-patient-link]"),
      )
      const index = links.indexOf(document.activeElement as HTMLAnchorElement)
      if (index < 0) return
      e.preventDefault()
      const next =
        e.key === "ArrowDown"
          ? Math.min(index + 1, links.length - 1)
          : Math.max(index - 1, 0)
      links[next]?.focus()
    },
    [],
  )

  const headerConfig = React.useMemo(
    () => ({
      title: "Patients",
      headerActions: (
        <Button
          variant="primary"
          size="md"
          onClick={() => navigate("/patients/new")}
        >
          <Plus aria-hidden="true" />
          <span>New Patient</span>
        </Button>
      ),
    }),
    [navigate],
  )
  useShellHeader(headerConfig)

  const setQuick = (value: QuickFilter) => {
    setQuickFilter(value)
    setPage(0)
  }

  const toggleSort = (column: SortColumn) => {
    if (sortColumn === column) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"))
    } else {
      setSortColumn(column)
      setSortDir(column === "full_name" || column === "op_number" ? "asc" : "desc")
    }
    setPage(0)
  }

  const isColumnVisible = (id: string) => !prefs.hiddenCols.includes(id)
  const toggleColumn = (id: string) => {
    setPrefs((prev) => ({
      ...prev,
      hiddenCols: prev.hiddenCols.includes(id)
        ? prev.hiddenCols.filter((c) => c !== id)
        : [...prev.hiddenCols, id],
    }))
  }

  const advancedFilterCount =
    (sexFilter !== "any" ? 1 : 0) +
    (regFrom ? 1 : 0) +
    (regTo ? 1 : 0) +
    (ageMin.trim() ? 1 : 0) +
    (ageMax.trim() ? 1 : 0)

  const clearAdvanced = () => {
    setSexFilter("any")
    setRegFrom("")
    setRegTo("")
    setAgeMin("")
    setAgeMax("")
    setPage(0)
  }

  const activeChips: { label: string; clear: () => void }[] = [
    ...(sexFilter !== "any"
      ? [{ label: `Sex: ${sexFilter}`, clear: () => setSexFilter("any") }]
      : []),
    ...(regFrom
      ? [{ label: `Registered from ${formatDateIN(regFrom)}`, clear: () => setRegFrom("") }]
      : []),
    ...(regTo
      ? [{ label: `Registered to ${formatDateIN(regTo)}`, clear: () => setRegTo("") }]
      : []),
    ...(ageMin.trim()
      ? [{ label: `Age ${ageMin}+`, clear: () => setAgeMin("") }]
      : []),
    ...(ageMax.trim()
      ? [{ label: `Age up to ${ageMax}`, clear: () => setAgeMax("") }]
      : []),
  ]

  const openBooking = (row: PatientListRow) => {
    setBookPatient({
      id: row.id,
      full_name: row.full_name,
      op_number: row.op_number,
      phone: row.phone,
    })
    setPreviewId(null)
    setBookOpen(true)
  }

  const copyOp = (row: PatientListRow) => {
    void navigator.clipboard?.writeText(row.op_number).then(() => {
      setCopiedOpId(row.id)
      notifySuccess("OP number copied.")
      window.setTimeout(() => setCopiedOpId(null), 1600)
    })
  }

  const statusText =
    error && patients.length === 0
      ? "Could not load patients."
      : loading && patients.length === 0
        ? "Loading patients."
        : patients.length === 0
          ? debouncedQuery || quickFilter !== "all" || advancedFilterCount > 0
            ? "No matching patients."
            : "No patients yet."
          : `${totalCount} patient${totalCount === 1 ? "" : "s"} in directory.`

  const stats = statsQuery.data
  const overviewMetrics = [
    {
      label: "Total patients",
      value: stats?.total,
      icon: Users,
      iconClass: "bg-blue-50 text-blue-600 dark:bg-blue-500/10 dark:text-blue-400",
      filter: "all" as QuickFilter,
    },
    {
      label: "New this month",
      value: stats?.newThisMonth,
      icon: UserPlus,
      iconClass: "bg-teal-50 text-teal-700 dark:bg-teal-500/10 dark:text-teal-300",
      filter: "recent" as QuickFilter,
    },
    {
      label: "Upcoming appointments",
      value: stats?.upcomingPatients,
      icon: CalendarDays,
      iconClass: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300",
      filter: "upcoming" as QuickFilter,
    },
    {
      label: "Active treatments",
      value: stats?.activeTreatmentPatients,
      icon: ClipboardList,
      iconClass: "bg-violet-50 text-violet-700 dark:bg-violet-500/10 dark:text-violet-300",
      filter: "active" as QuickFilter,
    },
  ]

  const sortHeaderLabel = (column: SortColumn) => {
    if (sortColumn !== column) return <ArrowUpDown aria-hidden="true" className="size-3.5 opacity-50" />
    return sortDir === "asc" ? (
      <ArrowUp aria-hidden="true" className="size-3.5" />
    ) : (
      <ArrowDown aria-hidden="true" className="size-3.5" />
    )
  }

  const cellPad = prefs.density === "compact" ? "py-2" : "py-3.5"

  return (
    <div className="flex min-w-0 flex-col px-4 pt-5 pb-6 sm:px-6" aria-busy={loading && patients.length === 0}>
      <p role="status" aria-live="polite" className="sr-only">
        {statusText}
      </p>

      {/* Directory heading */}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="flex items-center gap-3.5">
          <span
            aria-hidden="true"
            className="flex size-11 items-center justify-center rounded-xl bg-primary-soft text-primary-hover"
          >
            <Users className="size-5" />
          </span>
          <div>
            <h1 className="font-heading text-2xl font-semibold tracking-[-0.02em] sm:text-[26px] sm:leading-8">
              Patients
            </h1>
            <p className="text-sm text-text-muted">
              Manage patient records, appointments and clinical history.
            </p>
          </div>
        </div>
        <div className="text-right">
          <p className="font-heading text-2xl leading-6 font-semibold tabular-nums">
            {stats?.total ?? "—"}
          </p>
          <p className="text-xs text-text-muted">patients registered</p>
        </div>
      </div>

      {/* Overview strip */}
      <div className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border lg:grid-cols-4">
        {overviewMetrics.map((metric) => {
          const Icon = metric.icon
          const isActive = quickFilter === metric.filter
          return (
            <button
              key={metric.label}
              type="button"
              onClick={() => setQuick(metric.filter)}
              aria-pressed={isActive}
              className={`flex items-center gap-3 bg-surface px-4 py-3.5 text-left transition-colors hover:bg-hover-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${
                isActive ? "shadow-[inset_0_0_0_1px_var(--color-primary)]" : ""
              }`}
            >
              <span
                aria-hidden="true"
                className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${metric.iconClass}`}
              >
                <Icon className="size-[18px]" />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-xs font-medium text-text-muted">
                  {metric.label}
                </span>
                <span className="block font-heading text-xl leading-6 font-semibold tabular-nums">
                  {metric.value ?? "—"}
                </span>
              </span>
            </button>
          )
        })}
      </div>

      {/* Table surface: toolbar + table + footer */}
      <div className="mt-4 overflow-hidden rounded-xl border border-border bg-surface shadow-elev-1">
        <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2.5 sm:px-4">
          <div className="relative w-full max-w-sm flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-gray-400"
              aria-hidden="true"
            />
            <Input
              ref={searchRef}
              id="patients-search-input"
              type="search"
              defaultValue={initial.query}
              autoFocus
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by name, OP number or phone..."
              aria-label="Search patients by name, OP number or phone"
              className="h-10 pl-9 pr-16"
            />
            {query ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setQuery("")
                  searchRef.current?.focus()
                }}
                className="absolute right-1.5 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-hover-subtle hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            ) : (
              <Kbd
                aria-hidden="true"
                className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 pointer-coarse:hidden sm:block"
              >
                /
              </Kbd>
            )}
            <span className="sr-only">Press slash to focus search</span>
          </div>

          <div
            role="group"
            aria-label="Quick filters"
            className="flex h-10 items-center gap-0.5 rounded-lg border border-border bg-surface-low p-1"
          >
            {(
              [
                ["all", "All patients"],
                ["recent", "Recently registered"],
                ["upcoming", "Upcoming"],
                ["active", "Active treatments"],
              ] as [QuickFilter, string][]
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={quickFilter === value}
                onClick={() => setQuick(value)}
                className={`h-8 rounded-md px-2.5 text-[13px] font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  quickFilter === value
                    ? "bg-surface text-foreground shadow-elev-1"
                    : "text-text-muted hover:text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="ml-auto flex items-center gap-2">
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" className="h-10 gap-1.5" aria-label="Advanced filters">
                  <SlidersHorizontal aria-hidden="true" className="size-4" />
                  <span className="hidden sm:inline">Filters</span>
                  {advancedFilterCount > 0 && (
                    <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[11px] font-bold text-white">
                      {advancedFilterCount}
                    </span>
                  )}
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-72 p-3">
                <div className="flex flex-col gap-3">
                  <div>
                    <label htmlFor="filter-sex" className="text-[13px] font-medium">Sex</label>
                    <Select
                      value={sexFilter}
                      onValueChange={(v) => {
                        setSexFilter(v)
                        setPage(0)
                      }}
                    >
                      <SelectTrigger id="filter-sex" className="mt-1.5 h-9 w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="any">Any sex</SelectItem>
                        {SEX_OPTIONS.map((option) => (
                          <SelectItem key={option} value={option}>
                            {option}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <span className="text-[13px] font-medium">Registered between</span>
                    <div className="mt-1.5 grid grid-cols-2 gap-2">
                      <DateInputWithPicker
                        id="filter-reg-from"
                        value={regFrom}
                        placeholder="From"
                        onChange={(v) => {
                          setRegFrom(v)
                          setPage(0)
                        }}
                      />
                      <DateInputWithPicker
                        id="filter-reg-to"
                        value={regTo}
                        placeholder="To"
                        onChange={(v) => {
                          setRegTo(v)
                          setPage(0)
                        }}
                      />
                    </div>
                  </div>
                  <div>
                    <span className="text-[13px] font-medium">Age (years)</span>
                    <div className="mt-1.5 grid grid-cols-2 gap-2">
                      <Input
                        inputMode="numeric"
                        value={ageMin}
                        onChange={(e) => {
                          setAgeMin(e.target.value.replace(/[^\d]/g, ""))
                          setPage(0)
                        }}
                        placeholder="Min"
                        aria-label="Minimum age in years"
                        className="h-9"
                      />
                      <Input
                        inputMode="numeric"
                        value={ageMax}
                        onChange={(e) => {
                          setAgeMax(e.target.value.replace(/[^\d]/g, ""))
                          setPage(0)
                        }}
                        placeholder="Max"
                        aria-label="Maximum age in years"
                        className="h-9"
                      />
                    </div>
                  </div>
                  {advancedFilterCount > 0 && (
                    <Button variant="ghost" size="sm" className="self-start text-primary" onClick={clearAdvanced}>
                      Clear all filters
                    </Button>
                  )}
                </div>
              </PopoverContent>
            </Popover>

            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" className="h-10 gap-1.5" aria-label="Table columns and density preferences">
                  <Columns3 aria-hidden="true" className="size-4" />
                  <span className="hidden sm:inline">Columns</span>
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-64 p-3">
                <p className="text-[13px] font-semibold">Visible columns</p>
                <ul className="mt-2 space-y-1">
                  {PATIENT_DIRECTORY_COLUMNS.map((column) => {
                    const visible = isColumnVisible(column.id)
                    return (
                      <li key={column.id}>
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={visible}
                          onClick={() => toggleColumn(column.id)}
                          className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-hover-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <span
                            aria-hidden="true"
                            className={`flex size-4 items-center justify-center rounded border ${
                              visible ? "border-primary bg-primary text-white" : "border-border bg-surface"
                            }`}
                          >
                            {visible && <Check className="size-3" />}
                          </span>
                          {column.label}
                        </button>
                      </li>
                    )
                  })}
                </ul>
                <p className="mt-3 text-[13px] font-semibold">Density</p>
                <div className="mt-1.5 flex gap-1 rounded-lg border border-border bg-surface-low p-1" role="group" aria-label="Table density">
                  {(["comfortable", "compact"] as const).map((density) => (
                    <button
                      key={density}
                      type="button"
                      aria-pressed={prefs.density === density}
                      onClick={() => setPrefs((prev) => ({ ...prev, density }))}
                      className={`h-8 flex-1 rounded-md text-[13px] font-medium capitalize transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                        prefs.density === density
                          ? "bg-surface text-foreground shadow-elev-1"
                          : "text-text-muted hover:text-foreground"
                      }`}
                    >
                      {density}
                    </button>
                  ))}
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="mt-2 self-start text-primary"
                  onClick={() => setPrefs({ hiddenCols: [], density: "comfortable" })}
                >
                  Restore defaults
                </Button>
              </PopoverContent>
            </Popover>
          </div>
        </div>

        {activeChips.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-border bg-surface-low/60 px-3 py-2 sm:px-4">
            {activeChips.map((chip) => (
              <span
                key={chip.label}
                className="inline-flex items-center gap-1 rounded-full border border-border bg-surface py-0.5 pr-1.5 pl-2.5 text-xs font-medium"
              >
                {chip.label}
                <button
                  type="button"
                  aria-label={`Remove filter ${chip.label}`}
                  onClick={chip.clear}
                  className="rounded-full p-0.5 text-text-muted transition-colors hover:bg-hover-subtle hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X aria-hidden="true" className="size-3" />
                </button>
              </span>
            ))}
            <button
              type="button"
              onClick={clearAdvanced}
              className="text-xs font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Clear all
            </button>
          </div>
        )}

        {error && (
          <div className="px-4 py-3">
            <Alert variant="destructive">
              <AlertCircle aria-hidden="true" />
              <AlertDescription className="flex items-center justify-between gap-3">
                <span>{error}</span>
                <Button variant="secondary" size="sm" onClick={fetchPatients}>
                  Retry
                </Button>
              </AlertDescription>
            </Alert>
          </div>
        )}

        {loading && patients.length === 0 ? (
          <div className="flex flex-col divide-y divide-border" aria-label="Loading patients">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="flex items-center gap-4 px-4 py-3.5 sm:px-5">
                <Skeleton className="size-9 shrink-0 rounded-full" />
                <Skeleton className="h-4 w-44" />
                <Skeleton className="hidden h-4 w-28 md:block" />
                <Skeleton className="hidden h-4 w-32 lg:block" />
                <Skeleton className="ml-auto h-4 w-20" />
              </div>
            ))}
          </div>
        ) : patients.length === 0 ? (
          error ? null : (
            <div className="px-4 py-14">
              <Empty>
                <EmptyHeader>
                  <EmptyTitle>
                    {debouncedQuery || quickFilter !== "all" || advancedFilterCount > 0
                      ? "No matching patients"
                      : "No patients yet"}
                  </EmptyTitle>
                  <EmptyDescription>
                    {debouncedQuery || quickFilter !== "all" || advancedFilterCount > 0
                      ? "No patients match your search and filters. Try clearing them."
                      : "Add your first patient record to get started."}
                  </EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  {debouncedQuery || quickFilter !== "all" || advancedFilterCount > 0 ? (
                    <Button
                      variant="secondary"
                      size="md"
                      onClick={() => {
                        setQuery("")
                        setDebouncedQuery("")
                        setQuick("all")
                        clearAdvanced()
                      }}
                    >
                      Clear search and filters
                    </Button>
                  ) : (
                    <Button variant="primary" size="md" onClick={handleNewFromEmpty}>
                      <Plus aria-hidden="true" />
                      New Patient
                    </Button>
                  )}
                </EmptyContent>
              </Empty>
            </div>
          )
        ) : (
          <>
            <div onKeyDown={onListKeyDown}>
              {/* Desktop / tablet table */}
              <div className="hidden overflow-x-auto md:block">
                <Table>
                  <caption className="sr-only">Patients list</caption>
                  <TableHeader className="sticky top-14 z-10 bg-surface-low">
                    <TableRow className="hover:bg-transparent">
                      <TableHead scope="col" className="w-[280px] pl-4 text-[13px] font-medium text-text-muted sm:pl-5" aria-sort={sortColumn === "full_name" ? (sortDir === "asc" ? "ascending" : "descending") : undefined}>
                        <button type="button" onClick={() => toggleSort("full_name")} className="inline-flex items-center gap-1.5 rounded px-1 py-1 font-medium hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                          Patient {sortHeaderLabel("full_name")}
                        </button>
                      </TableHead>
                      {isColumnVisible("demographics") && (
                        <TableHead scope="col" className="w-[120px] text-[13px] font-medium text-text-muted">
                          Age &amp; sex
                        </TableHead>
                      )}
                      {isColumnVisible("contact") && (
                        <TableHead scope="col" className="w-[170px] text-[13px] font-medium text-text-muted">
                          Contact
                        </TableHead>
                      )}
                      {isColumnVisible("last_visit") && (
                        <TableHead scope="col" className="w-[130px] text-[13px] font-medium text-text-muted" aria-sort={sortColumn === "last_visit_at" ? (sortDir === "asc" ? "ascending" : "descending") : undefined}>
                          <button type="button" onClick={() => toggleSort("last_visit_at")} className="inline-flex items-center gap-1.5 rounded px-1 py-1 font-medium hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                            Last visit {sortHeaderLabel("last_visit_at")}
                          </button>
                        </TableHead>
                      )}
                      {isColumnVisible("next_appointment") && (
                        <TableHead scope="col" className="w-[200px] text-[13px] font-medium text-text-muted" aria-sort={sortColumn === "next_start_at" ? (sortDir === "asc" ? "ascending" : "descending") : undefined}>
                          <button type="button" onClick={() => toggleSort("next_start_at")} className="inline-flex items-center gap-1.5 rounded px-1 py-1 font-medium hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                            Next appointment {sortHeaderLabel("next_start_at")}
                          </button>
                        </TableHead>
                      )}
                      {isColumnVisible("registered") && (
                        <TableHead scope="col" className="w-[130px] text-[13px] font-medium text-text-muted" aria-sort={sortColumn === "created_at" ? (sortDir === "asc" ? "ascending" : "descending") : undefined}>
                          <button type="button" onClick={() => toggleSort("created_at")} className="inline-flex items-center gap-1.5 rounded px-1 py-1 font-medium hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                            Registered {sortHeaderLabel("created_at")}
                          </button>
                        </TableHead>
                      )}
                      <TableHead scope="col" className="w-[180px] pr-4 text-right text-[13px] font-medium text-text-muted sm:pr-5">
                        Actions
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {patients.map((row) => {
                      const phone = row.phone ?? row.phone_secondary
                      const age = ageYearsOf(row, today)
                      const recordedAge = !row.date_of_birth && row.legacy_age_years != null
                      const nextParts = row.next_start_at ? isoToKolkataParts(row.next_start_at) : null
                      const pastDueParts = row.past_due_start_at ? isoToKolkataParts(row.past_due_start_at) : null
                      const debugLast = row.last_visit_at ? isoToKolkataParts(row.last_visit_at).date : null
                      return (
                        <TableRow
                          key={row.id}
                          onClick={(e) => {
                            // Menu/dialog clicks bubble through the React tree
                            // via portals — never treat them as row navigation.
                            if (
                              (e.target as HTMLElement).closest(
                                "a, button, [role='menuitem'], [role='dialog']",
                              )
                            ) {
                              return
                            }
                            navigate(`/patients/${row.id}`)
                          }}
                          className="cursor-pointer transition-colors hover:bg-hover-subtle focus-within:bg-hover-subtle"
                        >
                          <TableCell className={cn("pl-4 sm:pl-5", cellPad)}>
                            <div className="flex items-center gap-3">
                              <PatientAvatar id={row.id} name={row.full_name} />
                              <div className="min-w-0">
                                <Link
                                  to={`/patients/${row.id}`}
                                  data-patient-link=""
                                  title={row.full_name}
                                  className="block truncate text-sm font-medium text-text underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 hover:underline"
                                >
                                  {row.full_name}
                                </Link>
                                <span className="flex items-center gap-1 text-xs leading-4 text-text-muted">
                                  <span className="tabular-nums">{row.op_number}</span>
                                  <button
                                    type="button"
                                    aria-label={`Copy OP number ${row.op_number}`}
                                    title="Copy OP number"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      copyOp(row)
                                    }}
                                    className="rounded p-0.5 text-text-muted transition-colors hover:bg-hover-subtle hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                  >
                                    {copiedOpId === row.id ? (
                                      <Check aria-hidden="true" className="size-3 text-success" />
                                    ) : (
                                      <Copy aria-hidden="true" className="size-3" />
                                    )}
                                  </button>
                                </span>
                              </div>
                            </div>
                          </TableCell>
                          {isColumnVisible("demographics") && (
                            <TableCell className={cellPad}>
                              {age !== null || row.sex ? (
                                <>
                                  <span className="block text-sm tabular-nums">
                                    {age !== null ? `${age} yrs` : "—"}
                                    {recordedAge && (
                                      <span className="ml-1 text-xs text-text-muted">(recorded)</span>
                                    )}
                                  </span>
                                  <span className="sr-only">
                                    {patientAgeLabel(row, today)}
                                  </span>
                                  {row.sex && (
                                    <span className="block text-xs text-text-muted">{row.sex}</span>
                                  )}
                                </>
                              ) : (
                                <span className="text-text-muted">—</span>
                              )}
                            </TableCell>
                          )}
                          {isColumnVisible("contact") && (
                            <TableCell className={cellPad}>
                              {phone ? (
                                <span className="flex items-center gap-1">
                                  <span className="truncate text-sm tabular-nums" title={phone}>
                                    {phone}
                                  </span>
                                  <button
                                    type="button"
                                    aria-label={`Copy phone number ${phone}`}
                                    title="Copy phone number"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      void navigator.clipboard?.writeText(phone).then(() =>
                                        notifySuccess("Phone number copied."),
                                      )
                                    }}
                                    className="shrink-0 rounded p-1 text-text-muted transition-colors hover:bg-hover-subtle hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                  >
                                    <Copy aria-hidden="true" className="size-3.5" />
                                  </button>
                                </span>
                              ) : (
                                <span className="text-text-muted">No phone</span>
                              )}
                            </TableCell>
                          )}
                          {isColumnVisible("last_visit") && (
                            <TableCell className={cn(cellPad, "tabular-nums")}>
                              {row.last_visit_at && debugLast ? (
                                <>
                                  <span className="block text-sm">{formatDateIN(row.last_visit_at)}</span>
                                  {relativeDayLabel(debugLast, today) && (
                                    <span className="block text-xs text-text-muted">
                                      {relativeDayLabel(debugLast, today)}
                                    </span>
                                  )}
                                </>
                              ) : (
                                <span className="text-text-muted">No visits</span>
                              )}
                            </TableCell>
                          )}
                          {isColumnVisible("next_appointment") && (
                            <TableCell className={cellPad}>
                              {nextParts ? (
                                <span className="flex items-start gap-2">
                                  <CalendarDays
                                    aria-hidden="true"
                                    className="mt-0.5 size-4 shrink-0 text-blue-600 dark:text-blue-400"
                                  />
                                  <span className="min-w-0">
                                    <span className="block truncate text-sm font-medium tabular-nums">
                                      {formatDateIN(nextParts.date)} · {nextParts.timeLabel}
                                    </span>
                                    <span className="block truncate text-xs text-text-muted">
                                      {nextParts.date === today ? "Today · " : ""}
                                      {row.next_reason || "Appointment"}
                                    </span>
                                  </span>
                                </span>
                              ) : pastDueParts ? (
                                <span className="flex items-start gap-2">
                                  <CalendarDays
                                    aria-hidden="true"
                                    className="mt-0.5 size-4 shrink-0 text-amber-500"
                                  />
                                  <span className="min-w-0">
                                    <span className="block truncate text-sm font-medium text-amber-700 tabular-nums dark:text-amber-300">
                                      Past due · {formatDateIN(pastDueParts.date)}
                                    </span>
                                    <Link
                                      to={`/patients/${row.id}`}
                                      className="text-xs font-semibold text-amber-700 underline-offset-4 hover:underline dark:text-amber-300"
                                    >
                                      Resolve in record
                                    </Link>
                                  </span>
                                </span>
                              ) : (
                                <span className="text-text-muted">Not scheduled</span>
                              )}
                            </TableCell>
                          )}
                          {isColumnVisible("registered") && (
                            <TableCell className={cn(cellPad, "tabular-nums text-text-muted")}>
                              {formatDateIN(row.created_at)}
                            </TableCell>
                          )}
                          <TableCell className={cn("pr-4 sm:pr-5", cellPad)}>
                            <div className="flex items-center justify-end gap-1.5">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-9 gap-1.5"
                                aria-label={`Book appointment for ${row.full_name}`}
                                onClick={(e) => {
                                  e.stopPropagation()
                                  openBooking(row)
                                }}
                              >
                                <CalendarPlus aria-hidden="true" className="size-4" />
                                Book
                              </Button>
                              <Menu>
                                <MenuTrigger asChild>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    className="size-9 text-text-muted"
                                    aria-label={`Actions for ${row.full_name}`}
                                    title="More actions"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <Ellipsis aria-hidden="true" />
                                  </Button>
                                </MenuTrigger>
                                <MenuContent align="end" className="w-52">
                                  <MenuItem className="min-h-10" onSelect={() => setPreviewId(row.id)}>
                                    <Eye aria-hidden="true" /> Preview patient
                                  </MenuItem>
                                  <MenuItem className="min-h-10" onSelect={() => navigate(`/patients/${row.id}`)}>
                                    <UserPlus aria-hidden="true" /> View record
                                  </MenuItem>
                                  {can("patients.manage") && (
                                    <>
                                      <MenuItem className="min-h-10" onSelect={() => navigate(`/patients/${row.id}/edit`)}>
                                        <Pencil aria-hidden="true" /> Edit patient
                                      </MenuItem>
                                      <MenuItem
                                        className="min-h-10"
                                        onSelect={() =>
                                          navigate(`/patients/${row.id}?startVisit=1`)
                                        }
                                      >
                                        <Stethoscope aria-hidden="true" /> New visit
                                      </MenuItem>
                                    </>
                                  )}
                                  {phone && (
                                    <MenuItem
                                      className="min-h-10"
                                      onSelect={() => {
                                        window.location.href = `tel:${phone.replace(/[^+\d]/g, "")}`
                                      }}
                                    >
                                      <Phone aria-hidden="true" /> Call patient
                                    </MenuItem>
                                  )}
                                  <MenuItem className="min-h-10" onSelect={() => copyOp(row)}>
                                    <Copy aria-hidden="true" /> Copy OP number
                                  </MenuItem>
                                </MenuContent>
                              </Menu>
                            </div>
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>

              {/* Mobile stacked list (< md) */}
              <div className="flex flex-col divide-y divide-border md:hidden">
                {patients.map((row) => {
                  const age = ageYearsOf(row, today)
                  return (
                    <Link
                      key={row.id}
                      to={`/patients/${row.id}`}
                      data-patient-link=""
                      className="group block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    >
                      <div className="flex items-center gap-3 px-4 py-3 transition-colors group-hover:bg-hover-subtle">
                        <PatientAvatar id={row.id} name={row.full_name} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-text" title={row.full_name}>
                            {row.full_name}
                          </p>
                          <p className="truncate text-xs text-text-muted tabular-nums">
                            {row.op_number}
                            {age !== null ? ` · ${age} yrs` : ""}
                            {row.sex ? ` · ${row.sex}` : ""}
                          </p>
                          <p className="truncate text-xs text-text-muted tabular-nums">
                            {row.next_start_at
                              ? `Next ${formatDateIN(isoToKolkataParts(row.next_start_at).date)} · ${isoToKolkataParts(row.next_start_at).timeLabel}`
                              : row.past_due_start_at
                                ? "Past due appointment"
                                : (row.phone ?? "No phone")}
                          </p>
                        </div>
                        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-gray-400" />
                      </div>
                    </Link>
                  )
                })}
              </div>
            </div>

            {/* Integrated footer */}
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border px-4 py-2.5 sm:px-5">
              <p className="text-[13px] text-text-muted tabular-nums" aria-live="polite">
                Showing{" "}
                {totalCount === 0
                  ? "0"
                  : `${(clientWindow ? page : page) * pageSize + 1}–${Math.min(totalCount, (clientWindow ? page : page) * pageSize + patients.length)}`}{" "}
                of {totalCount} patients
              </p>
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-1.5 text-[13px] text-text-muted">
                  Rows
                  <Select
                    value={String(pageSize)}
                    onValueChange={(value) => {
                      setPageSize(Number(value))
                      setPage(0)
                    }}
                  >
                    <SelectTrigger aria-label="Rows per page" className="h-8 w-[70px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="25">25</SelectItem>
                      <SelectItem value="50">50</SelectItem>
                      <SelectItem value="100">100</SelectItem>
                    </SelectContent>
                  </Select>
                </label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 gap-1"
                  disabled={page <= 0 || loading}
                  aria-label="Previous page"
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                >
                  <ChevronLeft aria-hidden="true" className="size-4" /> Prev
                </Button>
                <span className="text-[13px] text-text-muted tabular-nums">
                  Page {page + 1} of {pageCount}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 gap-1"
                  disabled={page + 1 >= pageCount || loading}
                  aria-label="Next page"
                  onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
                >
                  Next <ChevronRight aria-hidden="true" className="size-4" />
                </Button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Patient preview drawer */}
      {previewPatient && (
        <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={`Preview ${previewPatient.full_name}`}>
          <button
            type="button"
            aria-label="Close patient preview"
            className="absolute inset-0 bg-black/40 motion-safe:animate-in motion-safe:fade-in-0"
            onClick={() => setPreviewId(null)}
          />
          <aside className="absolute inset-y-0 right-0 flex w-full max-w-[400px] flex-col bg-surface shadow-elev-4 motion-safe:animate-in motion-safe:slide-in-from-right-4 motion-safe:fade-in-0 motion-safe:duration-200">
            <div className="flex items-start gap-3 border-b border-border px-5 py-4">
              <PatientAvatar id={previewPatient.id} name={previewPatient.full_name} className="size-11 text-sm" />
              <div className="min-w-0 flex-1">
                <h2 className="truncate font-heading text-lg font-semibold">
                  {previewPatient.full_name}
                </h2>
                <p className="text-[13px] text-text-muted tabular-nums">
                  OP {previewPatient.op_number}
                  {ageYearsOf(previewPatient, today) !== null
                    ? ` · ${ageYearsOf(previewPatient, today)} yrs`
                    : ""}
                  {previewPatient.sex ? ` · ${previewPatient.sex}` : ""}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Close preview"
                onClick={() => setPreviewId(null)}
              >
                <X aria-hidden="true" className="size-4" />
              </Button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
              {previewQuery.isPending ? (
                <div className="space-y-3" aria-label="Loading preview">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-4 w-1/2" />
                  <Skeleton className="h-20 w-full" />
                </div>
              ) : previewRecord ? (
                <dl className="space-y-3 text-sm">
                  <div>
                    <dt className="text-xs font-medium text-text-muted">Contact</dt>
                    <dd className="mt-0.5 tabular-nums">
                      {previewRecord.phone ?? "No phone"}
                      {previewRecord.email ? (
                        <span className="block truncate text-text-muted">{previewRecord.email}</span>
                      ) : null}
                    </dd>
                  </div>
                  {previewRecord.medical_alerts && (
                    <div className="rounded-lg border border-warning/50 bg-warning-soft px-3 py-2">
                      <dt className="text-xs font-semibold text-warning-text">Medical alerts</dt>
                      <dd className="mt-0.5 whitespace-pre-wrap">{previewRecord.medical_alerts}</dd>
                    </div>
                  )}
                  <div>
                    <dt className="text-xs font-medium text-text-muted">Last visit</dt>
                    <dd className="mt-0.5 tabular-nums">
                      {previewPatient.last_visit_at
                        ? formatDateIN(previewPatient.last_visit_at)
                        : "No visits recorded"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-text-muted">Next appointment</dt>
                    <dd className="mt-0.5 tabular-nums">
                      {previewPatient.next_start_at
                        ? `${formatKolkataDateTime(previewPatient.next_start_at)}${previewPatient.next_reason ? ` · ${previewPatient.next_reason}` : ""}`
                        : previewPatient.past_due_start_at
                          ? `Past due · ${formatDateIN(isoToKolkataParts(previewPatient.past_due_start_at).date)}`
                          : "Not scheduled"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-text-muted">Active treatment</dt>
                    <dd className="mt-0.5 capitalize">
                      {previewPatient.active_treatment_type
                        ? previewPatient.active_treatment_type.replaceAll("_", " ")
                        : "None active"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-text-muted">Registered</dt>
                    <dd className="mt-0.5 tabular-nums">{formatDateIN(previewRecord.created_at)}</dd>
                  </div>
                </dl>
              ) : (
                <p className="text-sm text-text-muted">Could not load this patient preview.</p>
              )}
            </div>
            <div className="flex flex-wrap gap-2 border-t border-border px-5 py-3">
              <Button asChild size="sm" className="flex-1">
                <Link to={`/patients/${previewPatient.id}`}>Open profile</Link>
              </Button>
              {can("appointments.view") && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="flex-1"
                  onClick={() => openBooking(previewPatient)}
                >
                  <CalendarPlus data-icon="inline-start" aria-hidden="true" /> Book
                </Button>
              )}
              {can("patients.manage") && (
                <>
                  <Button asChild variant="outline" size="sm" className="flex-1">
                    <Link to={`/patients/${previewPatient.id}/edit`}>Edit</Link>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="flex-1"
                    onClick={() => navigate(`/patients/${previewPatient.id}?startVisit=1`)}
                  >
                    <Stethoscope data-icon="inline-start" aria-hidden="true" /> New visit
                  </Button>
                </>
              )}
            </div>
          </aside>
        </div>
      )}

      <AppointmentDialog
        open={bookOpen}
        onOpenChange={setBookOpen}
        prefillPatient={bookPatient}
        onSaved={() => {
          void patientsQuery.refetch()
          void statsQuery.refetch()
        }}
      />
    </div>
  )
}
