import * as React from "react"
import { AlertCircle, ChevronRight, Plus, Search } from "lucide-react"
import { Link, useNavigate, useSearchParams } from "react-router"
import { Button } from "@/shared/ui/primitives/button"
import { useShellHeader } from "@/shared/ui/shell"
import { Alert, AlertDescription } from "@/shared/ui/primitives/alert"
import { Card, CardContent } from "@/shared/ui/primitives/card"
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
import { formatDateIN } from "@/shared/lib/date"
import { searchPatients } from "@/features/patients/api/patient-search"
import { patientsKeys, patientsListPolicy } from "@/features/patients/api/query-keys"
import { useAuth } from "@/features/auth"
import { useQuery } from "@tanstack/react-query"
import { ANONYMOUS_IDENTITY } from "@/shared/lib/query-identity"
import { isSupabaseConfigured } from "@/shared/config/env"

export interface PatientListRow {
  id: string
  op_number: string
  full_name: string
  age_years: number | null
  sex: string | null
  phone: string | null
  phone_secondary: string | null
  created_at: string
  updated_at: string
}

const DEFAULT_PAGE_SIZE = 20
const SEARCH_LIMIT = 50

function formatAgeSex(patient: PatientListRow): string {
  return [
    patient.age_years !== null ? `${patient.age_years}y` : null,
    patient.sex,
  ]
    .filter(Boolean)
    .join(" / ")
}

export function PatientsPage() {
  const navigate = useNavigate()
  const { state: authState } = useAuth()
  const identity = React.useMemo(
    () =>
      authState.status === "ready"
        ? { clinicId: authState.access.clinicId, userId: authState.userId, role: authState.access.role }
        : ANONYMOUS_IDENTITY,
    [authState],
  )
  const searchRef = React.useRef<HTMLInputElement>(null)
  // Search context lives in the URL (?q=) so navigating into a record and
  // back restores the exact list the user was looking at (Phase 11.9 §3).
  const [searchParams, setSearchParams] = useSearchParams()
  const initialQuery = searchParams.get("q") ?? ""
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
      setSearchParams(
        (prev) => {
          const params = new URLSearchParams(prev)
          if ((params.get("q") ?? "") === next) return prev
          if (next) params.set("q", next)
          else params.delete("q")
          return params
        },
        { replace: true },
      )
    }, 200)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
      filters: (
        <div className="relative w-full sm:w-80">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            ref={searchRef}
            type="search"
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
      ),
    }),
    [handleQueryChange, navigate],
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
    <div className="flex flex-col gap-4 p-4 sm:p-6" aria-busy={loading}>
      <p role="status" aria-live="polite" className="sr-only">
        {statusText}
      </p>

      {error && (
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
      )}

      {loading && patients.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col gap-3 p-4">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="flex items-center gap-4 py-1">
                <Skeleton className="h-5 w-24" />
                <Skeleton className="h-5 flex-1" />
                <Skeleton className="hidden h-5 w-16 sm:block" />
                <Skeleton className="hidden h-5 w-28 sm:block" />
              </div>
            ))}
          </CardContent>
        </Card>
      ) : patients.length === 0 ? (
        error ? null : (
          <Card className="py-0">
            <CardContent className="p-0">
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
            </CardContent>
          </Card>
        )
      ) : (
        <>
          <div className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-3 px-1">
              <h2 className="font-heading text-[15px] font-semibold tracking-[-0.01em]">
                {debouncedQuery ? "Search results" : "Patient records"}
              </h2>
              <span className="text-xs tabular-nums text-muted-foreground">
                {patients.length}
                {hasMore ? "+" : ""} shown
              </span>
            </div>
            {/* Desktop / Tablet Table */}
            <Card className="hidden overflow-visible py-0 md:block">
              <CardContent className="p-0">
                <div className="lg:[&_[data-slot=table-container]]:overflow-x-clip" onKeyDown={onListKeyDown}>
                  <Table className="lg:table-fixed">
                    <caption className="sr-only">Patients list</caption>
                    <TableHeader className="lg:sticky lg:top-0 lg:z-10 lg:bg-(--shell-panel)">
                      <TableRow className="border-b border-border hover:bg-transparent">
                        <TableHead
                          scope="col"
                          className="w-[110px] text-xs font-medium text-muted-foreground"
                        >
                          OP No
                        </TableHead>
                        <TableHead
                          scope="col"
                          className="text-xs font-medium text-muted-foreground"
                        >
                          Name
                        </TableHead>
                        <TableHead
                          scope="col"
                          className="w-[100px] text-xs font-medium text-muted-foreground"
                        >
                          Age / Sex
                        </TableHead>
                        <TableHead
                          scope="col"
                          className="w-[150px] text-xs font-medium text-muted-foreground"
                        >
                          Phone
                        </TableHead>
                        <TableHead
                          scope="col"
                          className="hidden w-[130px] text-right text-xs font-medium text-muted-foreground lg:table-cell"
                        >
                          Registered
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {patients.map((p) => {
                        const ageSex = formatAgeSex(p)
                        return (
                          <TableRow
                            key={p.id}
                            onClick={(e) => {
                              // Pointer convenience; the name link carries semantics.
                              if ((e.target as HTMLElement).closest("a")) return
                              navigate(`/patients/${p.id}`)
                            }}
                            className="cursor-pointer"
                          >
                            <TableCell className="py-3 tabular-nums text-muted-foreground">
                              <span className="block truncate">
                                {p.op_number}
                              </span>
                            </TableCell>
                            <TableCell className="py-3 font-semibold text-foreground">
                              <Link
                                to={`/patients/${p.id}`}
                                data-patient-link=""
                                title={p.full_name}
                                className="block truncate text-[15px] rounded-sm underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                              >
                                {p.full_name}
                              </Link>
                            </TableCell>
                            <TableCell className="py-3 text-muted-foreground">
                              <span className="block truncate">
                                {ageSex || "—"}
                              </span>
                            </TableCell>
                            <TableCell className="py-3 tabular-nums text-foreground">
                              <span className="block truncate">
                                {p.phone ?? p.phone_secondary ?? "—"}
                              </span>
                            </TableCell>
                            <TableCell className="hidden py-3 text-right tabular-nums text-muted-foreground lg:table-cell">
                              {formatDateIN(p.created_at)}
                            </TableCell>
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>

            {/* Mobile Stacked Cards (< md) */}
            <div className="flex flex-col gap-2 md:hidden">
              {patients.map((p) => {
                const ageSex = formatAgeSex(p)
                return (
                  <Link
                    key={p.id}
                    to={`/patients/${p.id}`}
                    data-patient-link=""
                    className="group block border-b border-border last:border-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  >
                    <div className="flex items-center justify-between gap-3 py-3 transition-colors group-hover:bg-muted/30">
                      <div className="min-w-0">
                        <p
                          className="truncate text-[15px] font-semibold text-foreground"
                          title={p.full_name}
                        >
                          {p.full_name}
                        </p>
                        <p className="truncate text-xs tabular-nums text-muted-foreground">
                          {ageSex ? `${p.op_number} · ${ageSex}` : p.op_number}
                        </p>
                      </div>
                      <span className="flex shrink-0 items-center gap-1">
                        <span className="hidden text-sm tabular-nums min-[400px]:block text-foreground">
                          {p.phone ?? p.phone_secondary ?? "—"}
                        </span>
                        <ChevronRight
                          aria-hidden="true"
                          className="size-4 shrink-0 text-muted-foreground"
                        />
                      </span>
                    </div>
                  </Link>
                )
              })}
            </div>
          </div>

          {hasMore && !debouncedQuery && (
            <div className="flex justify-center">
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
            <p className="text-center text-xs text-muted-foreground">
              Showing the first {SEARCH_LIMIT} matches — refine your search to
              narrow the results.
            </p>
          )}
        </>
      )}
    </div>
  )
}
