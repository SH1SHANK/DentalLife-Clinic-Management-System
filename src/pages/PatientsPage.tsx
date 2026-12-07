import * as React from "react"
import { AlertCircle, Plus, Search } from "lucide-react"
import { useNavigate } from "react-router"
import {
  DashboardButton,
} from "@/components/block/dashboard-shell"
import { useShellHeader } from "@/components/layout/ShellLayout"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Card, CardContent } from "@/components/ui/card"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import { Kbd } from "@/components/ui/kbd"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { stripSearchSeparators } from "@/lib/clinic"
import { formatDateIN } from "@/lib/date"
import { supabase } from "@/lib/supabase"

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

export function PatientsPage() {
  const navigate = useNavigate()
  const searchRef = React.useRef<HTMLInputElement>(null)
  const [query, setQuery] = React.useState("")
  const [debouncedQuery, setDebouncedQuery] = React.useState("")
  const [limit, setLimit] = React.useState(DEFAULT_PAGE_SIZE)
  const [patients, setPatients] = React.useState<PatientListRow[]>([])
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  const [hasMore, setHasMore] = React.useState(false)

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
      setLimit(DEFAULT_PAGE_SIZE)
    }, 200)
    return () => window.clearTimeout(timer)
  }, [query])

  const fetchPatients = React.useCallback(async () => {
    if (!supabase) {
      setError("Database client is not configured.")
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    try {
      const activeLimit = debouncedQuery ? SEARCH_LIMIT : limit + 1
      let req = supabase
        .from("patients")
        .select(
          "id, op_number, full_name, age_years, sex, phone, phone_secondary, created_at, updated_at"
        )
        .is("archived_at", null)
        .order("updated_at", { ascending: false })
        .limit(activeLimit)

      if (debouncedQuery) {
        const stripped = stripSearchSeparators(debouncedQuery)
        req = req.or(
          `full_name.ilike.%${debouncedQuery}%,op_number.ilike.%${stripped}%,phone.ilike.%${stripped}%,phone_secondary.ilike.%${stripped}%`
        )
      }

      const { data, error: dbError } = await req
      if (dbError) {
        setError(dbError.message)
        setPatients([])
      } else {
        const rows = (data ?? []) as PatientListRow[]
        if (!debouncedQuery && rows.length > limit) {
          setHasMore(true)
          setPatients(rows.slice(0, limit))
        } else {
          setHasMore(false)
          setPatients(rows)
        }
      }
    } catch {
      setError("Unable to load patients.")
    } finally {
      setLoading(false)
    }
  }, [debouncedQuery, limit])

  React.useEffect(() => {
    fetchPatients()
  }, [fetchPatients])

  const handleNewFromEmpty = () => {
    navigate("/patients/new", {
      state: { prefillQuery: query.trim() },
    })
  }

  useShellHeader({
    title: "Patients",
    headerActions: (
      <DashboardButton
        variant="primary"
        size="md"
        onClick={() => navigate("/patients/new")}
      >
        <Plus aria-hidden="true" />
        <span>New Patient</span>
      </DashboardButton>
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
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search name, phone, or OP No..."
          aria-label="Search patients by name, phone, or OP No"
          className="h-9 pl-9 pr-10 text-sm"
        />
        <Kbd className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2">
          /
        </Kbd>
      </div>
    ),
  })

  return (
    <div className="flex flex-col gap-4 p-4 sm:p-6">
      {error && (
        <Alert variant="destructive">
          <AlertCircle aria-hidden="true" />
          <AlertDescription className="flex items-center justify-between gap-3">
            <span>{error}</span>
            <DashboardButton
              variant="secondary"
              size="sm"
              onClick={fetchPatients}
            >
              Retry
            </DashboardButton>
          </AlertDescription>
        </Alert>
      )}

      {loading ? (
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
        <Card>
          <CardContent className="p-8">
            <Empty>
              <EmptyHeader>
                <EmptyTitle>No patient found</EmptyTitle>
                <EmptyDescription>
                  {debouncedQuery
                    ? `No records match "${debouncedQuery}".`
                    : "Add your first patient record to get started."}
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <DashboardButton
                  variant="primary"
                  size="md"
                  onClick={handleNewFromEmpty}
                >
                  <Plus aria-hidden="true" />
                  New Patient
                </DashboardButton>
              </EmptyContent>
            </Empty>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Desktop / Tablet Table */}
          <Card className="hidden overflow-visible py-0 md:block">
            <CardContent className="p-0">
              <div className="[&_[data-slot=table-container]]:overflow-x-clip">
                <Table>
                  <TableHeader className="sticky top-0 z-10 bg-(--obsidian-dashboard-shell-panel)">
                    <TableRow className="border-b border-border hover:bg-transparent">
                    <TableHead className="w-[140px] text-xs font-medium text-muted-foreground">
                      OP No
                    </TableHead>
                    <TableHead className="text-xs font-medium text-muted-foreground">
                      Name
                    </TableHead>
                    <TableHead className="w-[120px] text-xs font-medium text-muted-foreground">
                      Age / Sex
                    </TableHead>
                    <TableHead className="w-[180px] text-xs font-medium text-muted-foreground">
                      Phone
                    </TableHead>
                    <TableHead className="w-[140px] text-right text-xs font-medium text-muted-foreground">
                      Registered
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {patients.map((p) => {
                    const ageSex = [
                      p.age_years !== null ? `${p.age_years}y` : null,
                      p.sex,
                    ]
                      .filter(Boolean)
                      .join(" / ")
                    return (
                      <TableRow
                        key={p.id}
                        tabIndex={0}
                        role="link"
                        onClick={() => navigate(`/patients/${p.id}`)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault()
                            navigate(`/patients/${p.id}`)
                          }
                        }}
                        className="min-h-[44px] cursor-pointer focus-visible:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                      >
                        <TableCell className="font-medium tabular-nums text-foreground">
                          {p.op_number}
                        </TableCell>
                        <TableCell className="font-medium text-foreground">
                          {p.full_name}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {ageSex || "—"}
                        </TableCell>
                        <TableCell className="tabular-nums text-foreground">
                          {p.phone ?? p.phone_secondary ?? "—"}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-muted-foreground">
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
            {patients.map((p) => (
              <Card
                key={p.id}
                tabIndex={0}
                role="link"
                onClick={() => navigate(`/patients/${p.id}`)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault()
                    navigate(`/patients/${p.id}`)
                  }
                }}
                className="cursor-pointer transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <CardContent className="flex items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-foreground">
                      {p.full_name}
                    </p>
                    <p className="text-xs tabular-nums text-muted-foreground">
                      {p.op_number}
                    </p>
                  </div>
                  <p className="shrink-0 text-sm tabular-nums text-foreground">
                    {p.phone ?? p.phone_secondary ?? "—"}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>

          {hasMore && !debouncedQuery && (
            <div className="flex justify-center pt-2">
              <DashboardButton
                variant="secondary"
                size="md"
                onClick={() => setLimit((prev) => prev + DEFAULT_PAGE_SIZE)}
              >
                Load more
              </DashboardButton>
            </div>
          )}
        </>
      )}
    </div>
  )
}
