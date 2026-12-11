import * as React from "react"
import { User } from "lucide-react"
import { useNavigate } from "react-router"
import { isSupabaseConfigured } from "@/shared/config/env"
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/shared/ui/primitives/command"
import { searchPatients } from "../api/patient-search"
import { patientsKeys, patientsListPolicy } from "../api/query-keys"
import { useAuth } from "@/features/auth"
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

/**
 * Feature-owned patient search palette. The shell only controls visibility.
 * Server state is a TanStack query keyed by identity + debounced query, so
 * stale responses can never render against a different query.
 */
export function PatientCommandPalette({
  open,
  onOpenChange,
}: PatientCommandPaletteProps) {
  const navigate = useNavigate()
  const { state: authState } = useAuth()
  const identity = React.useMemo(
    () =>
      authState.status === "ready"
        ? { clinicId: authState.access.clinicId, userId: authState.userId, role: authState.access.role }
        : ANONYMOUS_IDENTITY,
    [authState],
  )
  const [query, setQuery] = React.useState("")
  const [debouncedQuery, setDebouncedQuery] = React.useState("")

  React.useEffect(() => {
    const timer = window.setTimeout(
      () => setDebouncedQuery(query),
      query ? 150 : 0,
    )
    return () => window.clearTimeout(timer)
  }, [query])

  const searchQuery = useQuery({
    queryKey: patientsKeys.search(identity, debouncedQuery, 12),
    queryFn: () =>
      searchPatients<QuickPatientResult>({
        query: debouncedQuery,
        limit: 12,
        select: "id, op_number, full_name, phone",
      }),
    enabled: open && isSupabaseConfigured,
    ...patientsListPolicy,
  })

  const rows = searchQuery.data?.rows ?? []
  const error = searchQuery.isError
    ? "Could not search patients. Check your connection."
    : null

  return (
    <CommandDialog
      mobileSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Search patients"
      description="Search patients by name, phone number, or OP number"
    >
      <CommandInput
        placeholder="Search patients by name, phone, or OP No..."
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
          {query ? "No patient found." : "No recent patients."}
        </CommandEmpty>
        <CommandGroup heading={rows.length > 0 ? "Patients" : undefined}>
          {rows.map((p) => (
            <CommandItem
              key={p.id}
              value={`${p.full_name} ${p.op_number} ${p.phone ?? ""}`}
              onSelect={() => {
                onOpenChange(false)
                navigate(`/patients/${p.id}`)
              }}
            >
              <User
                className="mr-2 size-4 text-muted-foreground"
                aria-hidden="true"
              />
              <span className="truncate font-medium">{p.full_name}</span>
              <span className="ml-auto text-xs tabular-nums text-muted-foreground">
                {p.op_number}
              </span>
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  )
}
