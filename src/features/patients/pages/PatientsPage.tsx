import * as React from "react"
import { AlertCircle, ChevronRight, Plus, Search } from "lucide-react"
import { Link, useNavigate } from "react-router"
import { Button } from "@/shared/ui/primitives/button"
import { useShellHeader } from "@/shared/ui/shell"
import { Alert, AlertDescription } from "@/shared/ui/primitives/alert"
import { CollectionToolbar } from "@/shared/ui/composites"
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/ui/primitives/table"
import { formatDateIN, getTodayInKolkata } from "@/shared/lib/date"
import { patientAgeLabel } from "../model/demographics"
import { searchPatients } from "@/features/patients/api/patient-search"
import { patientsKeys, patientsListPolicy } from "@/features/patients/api/query-keys"
import { useAuth } from "@/features/auth"
import { useQuery } from "@tanstack/react-query"
import { ANONYMOUS_IDENTITY } from "@/shared/lib/query-identity"
import { patientSearchContext } from "../model/search-context"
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
}

const DEFAULT_PAGE_SIZE = 20
const SEARCH_LIMIT = 50

function formatAgeSex(patient: PatientListRow, today: string): string {
  return [patientAgeLabel(patient, today), patient.sex].filter(Boolean).join(" / ")
}

export function PatientsPage() {
  const navigate = useNavigate()
  const { state: authState } = useAuth()
  const identity = React.useMemo(
    () =>
      authState.status === "ready"
        ? { userId: authState.userId, role: authState.access.role }
        : ANONYMOUS_IDENTITY,
    [authState],
  )
  const searchRef = React.useRef<HTMLInputElement>(null)
  // Search context lives in ephemeral in-memory state (Phase 11.10 §16):
  // navigating into a record and back restores the list, but search terms
  // never enter the URL, history, or persistent storage.
  const initialQuery = patientSearchContext.get()
  const [query, setQuery] = React.useState(initialQuery)
  const [debouncedQuery, setDebouncedQuery] = React.useState(initialQuery)
  const [limit, setLimit] = React.useState(DEFAULT_PAGE_SIZE)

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
      const next = query.trim()
      setDebouncedQuery(next)
      setLimit(DEFAULT_PAGE_SIZE)
      patientSearchContext.set(next)
    }, 200)
    return () => window.clearTimeout(timer)
  }, [query])

  const effectiveLimit = debouncedQuery ? SEARCH_LIMIT : limit
  const patientsQuery = useQuery({
    queryKey: patientsKeys.list(identity, debouncedQuery, effectiveLimit),
    queryFn: () => {
      if (!isSupabaseConfigured) throw new Error("Database client is not configured.")
      return searchPatients<PatientListRow>({
        query: debouncedQuery,
        limit: effectiveLimit,
        paginate: true,
      })
    },
    enabled: isSupabaseConfigured,
    placeholderData: (previous) => previous,
    ...patientsListPolicy,
  })
  const patients = patientsQuery.data?.rows ?? []
  const today = getTodayInKolkata()
  const hasMore = patientsQuery.data?.hasMore ?? false
  const loading = patientsQuery.isPending || patientsQuery.isFetching
  const error = patientsQuery.isError
    ? "Could not load patients. Check your connection and try again."
    : null
  const fetchPatients = () => {
    void patientsQuery.refetch()
  }

  const handleNewFromEmpty = () => {
    navigate("/patients/new", {
      state: { prefillQuery: query.trim() },
    })
  }

  const handleQueryChange = React.useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => setQuery(e.target.value),
    [],
  )

  // Arrow-key movement between patient rows (desktop productivity, 11.4).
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

  // Memoized so keystrokes re-render only this page, not the whole shell.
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

  const statusText =
    error && patients.length === 0
      ? "Could not load patients."
      : loading && patients.length === 0
        ? "Loading patients."
        : patients.length === 0
          ? debouncedQuery
            ? "No matching patients."
            : "No patients yet."
          : `${patients.length}${debouncedQuery ? " matching" : ""} patient${patients.length === 1 ? "" : "s"} shown.`

  return (
    <div className="flex min-w-0 flex-col bg-white" aria-busy={loading}>
      <p role="status" aria-live="polite" className="sr-only">
        {statusText}
      </p>

      <div className="px-4 py-4 sm:px-6">
        <CollectionToolbar
          search={
            <div className="relative w-full sm:w-80">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-gray-400"
                aria-hidden="true"
              />
              <Input
                ref={searchRef}
                type="search"
                defaultValue={initialQuery}
                autoFocus
                onChange={handleQueryChange}
                placeholder="Search name, phone, or OP No..."
                aria-label="Search patients by name, phone, or OP No"
                className="pl-9 pr-10"
              />
              <Kbd
                aria-hidden="true"
                className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 pointer-coarse:hidden"
              >
                /
              </Kbd>
              <span className="sr-only">Press slash to focus search</span>
            </div>
          }
          actions={
            patients.length > 0 ? (
              <span className="text-xs font-medium tabular-nums text-gray-500">
                {patients.length}
                {hasMore ? "+" : ""} {debouncedQuery ? "matches" : "patients"}
              </span>
            ) : undefined
          }
        />
      </div>

      {error && (
        <div className="px-4 pb-4 sm:px-6">
          <Alert variant="destructive">
            <AlertCircle aria-hidden="true" />
            <AlertDescription className="flex items-center justify-between gap-3">
              <span>{error}</span>
              <Button
                variant="secondary"
                size="sm"
                onClick={fetchPatients}
              >
                Retry
              </Button>
            </AlertDescription>
          </Alert>
        </div>
      )}

      {loading && patients.length === 0 ? (
        <div className="flex flex-col gap-3 border-t border-gray-200 p-4 sm:px-6">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="flex items-center gap-4 py-1">
              <Skeleton className="h-5 w-24" />
              <Skeleton className="h-5 flex-1" />
              <Skeleton className="hidden h-5 w-16 sm:block" />
              <Skeleton className="hidden h-5 w-28 sm:block" />
            </div>
          ))}
        </div>
      ) : patients.length === 0 ? (
        error ? null : (
          <div className="border-t border-gray-200 px-4 py-12 sm:px-6">
            <Empty>
              <EmptyHeader>
                <EmptyTitle>
                  {debouncedQuery
                    ? "No matching patients"
                    : "No patients yet"}
                </EmptyTitle>
                <EmptyDescription>
                  {debouncedQuery
                    ? `Nothing matches "${debouncedQuery}". Check the spelling or search by phone or OP No.`
                    : "Add your first patient record to get started."}
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button
                  variant="primary"
                  size="md"
                  onClick={handleNewFromEmpty}
                >
                  <Plus aria-hidden="true" />
                  New Patient
                </Button>
              </EmptyContent>
            </Empty>
          </div>
        )
      ) : (
        <>
          {/* Desktop / Tablet Table */}
          <div
            className="hidden border-t border-gray-200 md:block lg:[&_[data-slot=table-container]]:overflow-x-clip"
            onKeyDown={onListKeyDown}
          >
            <Table className="lg:table-fixed">
              <caption className="sr-only">Patients list</caption>
              <TableHeader className="bg-gray-50 lg:sticky lg:top-0 lg:z-10">
                <TableRow className="border-b border-gray-200 hover:bg-transparent">
                  <TableHead
                    scope="col"
                    className="w-[120px] pl-4 text-xs font-medium text-gray-500 sm:pl-6"
                  >
                    OP No
                  </TableHead>
                  <TableHead
                    scope="col"
                    className="text-xs font-medium text-gray-500"
                  >
                    Name
                  </TableHead>
                  <TableHead
                    scope="col"
                    className="w-[110px] text-xs font-medium text-gray-500"
                  >
                    Age / Sex
                  </TableHead>
                  <TableHead
                    scope="col"
                    className="w-[160px] text-xs font-medium text-gray-500"
                  >
                    Phone
                  </TableHead>
                  <TableHead
                    scope="col"
                    className="hidden w-[140px] pr-4 text-right text-xs font-medium text-gray-500 sm:pr-6 lg:table-cell"
                  >
                    Registered
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {patients.map((p) => {
                  const ageSex = formatAgeSex(p, today)
                  return (
                    <TableRow
                      key={p.id}
                      onClick={(e) => {
                        // Pointer convenience; the name link carries semantics.
                        if ((e.target as HTMLElement).closest("a")) return
                        navigate(`/patients/${p.id}`)
                      }}
                      className="cursor-pointer hover:bg-gray-50/80"
                    >
                      <TableCell className="py-3 pl-4 tabular-nums text-gray-500 sm:pl-6">
                        <span className="block truncate">
                          {p.op_number}
                        </span>
                      </TableCell>
                      <TableCell className="py-3 font-medium text-gray-900">
                        <Link
                          to={`/patients/${p.id}`}
                          data-patient-link=""
                          title={p.full_name}
                          className="block truncate text-sm font-semibold text-gray-900 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {p.full_name}
                        </Link>
                      </TableCell>
                      <TableCell className="py-3 text-gray-500">
                        <span className="block whitespace-normal">
                          {ageSex || "—"}
                        </span>
                      </TableCell>
                      <TableCell className="py-3 tabular-nums text-gray-700">
                        <span className="block truncate">
                          {p.phone ?? p.phone_secondary ?? "—"}
                        </span>
                      </TableCell>
                      <TableCell className="hidden py-3 pr-4 text-right tabular-nums text-gray-500 sm:pr-6 lg:table-cell">
                        {formatDateIN(p.created_at)}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>

          {/* Mobile stacked list (< md) */}
          <div className="flex flex-col divide-y divide-gray-200 border-t border-gray-200 px-4 md:hidden">
            {patients.map((p) => {
              const ageSex = formatAgeSex(p, today)
              return (
                <Link
                  key={p.id}
                  to={`/patients/${p.id}`}
                  data-patient-link=""
                  className="group block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <div className="flex items-center justify-between gap-3 py-3 transition-colors group-hover:bg-gray-50">
                    <div className="min-w-0">
                      <p
                        className="truncate text-sm font-semibold text-gray-900"
                        title={p.full_name}
                      >
                        {p.full_name}
                      </p>
                      <p className="truncate text-xs tabular-nums text-gray-500">
                        {ageSex ? `${p.op_number} · ${ageSex}` : p.op_number}
                      </p>
                    </div>
                    <span className="flex shrink-0 items-center gap-1">
                      <span className="hidden text-sm tabular-nums text-gray-700 min-[400px]:block">
                        {p.phone ?? p.phone_secondary ?? "—"}
                      </span>
                      <ChevronRight
                        aria-hidden="true"
                        className="size-4 shrink-0 text-gray-400"
                      />
                    </span>
                  </div>
                </Link>
              )
            })}
          </div>

          {hasMore && !debouncedQuery && (
            <div className="flex justify-center border-t border-gray-200 py-4">
              <Button
                variant="secondary"
                size="md"
                onClick={() => setLimit((prev) => prev + DEFAULT_PAGE_SIZE)}
              >
                Load more
              </Button>
            </div>
          )}

          {debouncedQuery && patients.length >= SEARCH_LIMIT && (
            <p className="border-t border-gray-200 py-3 text-center text-xs text-gray-500">
              Showing the first {SEARCH_LIMIT} matches — refine your search to
              narrow the results.
            </p>
          )}
        </>
      )}
    </div>
  )
}
