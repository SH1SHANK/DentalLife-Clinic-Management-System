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

interface SearchState {
  query: string
  rows: QuickPatientResult[]
  error: string | null
}

/**
 * Feature-owned patient search palette. The shell only controls visibility, so
 * the layout no longer reaches into the patients query layer. Results are keyed
 * by the query that produced them, which makes stale responses unrenderable.
 */
export function PatientCommandPalette({
  open,
  onOpenChange,
}: PatientCommandPaletteProps) {
  const navigate = useNavigate()
  const [query, setQuery] = React.useState("")
  const [search, setSearch] = React.useState<SearchState>({
    query: "",
    rows: [],
    error: null,
  })
  const requestRef = React.useRef(0)

  React.useEffect(() => {
    if (!open || !isSupabaseConfigured) return
    const requestId = ++requestRef.current
    let active = true
    const timer = window.setTimeout(
      async () => {
        try {
          const { rows } = await searchPatients<QuickPatientResult>({
            query,
            limit: 12,
            select: "id, op_number, full_name, phone",
          })
          if (!active || requestId !== requestRef.current) return
          setSearch({ query, rows, error: null })
        } catch {
          if (!active || requestId !== requestRef.current) return
          setSearch({
            query,
            rows: [],
            error: "Could not search patients. Check your connection.",
          })
        }
      },
      query ? 150 : 0,
    )
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [open, query])

  const current = search.query === query ? search : null
  const rows = current?.rows ?? []
  const error = current?.error ?? null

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
