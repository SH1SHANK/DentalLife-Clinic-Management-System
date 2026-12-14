import * as React from "react"
import type { ShellBreadcrumb } from "@/shared/ui/shell/shell-context"

export interface ShellHeaderConfig {
  title: React.ReactNode
  breadcrumbs?: ShellBreadcrumb[]
  headerActions?: React.ReactNode
  /** Page-owned centred header search (e.g. the patient directory). */
  headerSearch?: React.ReactNode
  filters?: React.ReactNode
  toolbarActions?: React.ReactNode
}

export interface ShellHeaderContextValue {
  setConfig: React.Dispatch<React.SetStateAction<ShellHeaderConfig>>
  openPatientSearch: () => void
}

const ShellHeaderContext = React.createContext<ShellHeaderContextValue | null>(
  null
)

export function ShellHeaderProvider({
  value,
  children,
}: {
  value: ShellHeaderContextValue
  children: React.ReactNode
}) {
  return (
    <ShellHeaderContext.Provider value={value}>
      {children}
    </ShellHeaderContext.Provider>
  )
}

export function useShellHeader(config: ShellHeaderConfig) {
  const setConfig = React.useContext(ShellHeaderContext)?.setConfig

  React.useLayoutEffect(() => {
    if (!setConfig) return
    setConfig(config)
    // Clear on unmount so a page's title/actions can never leak into the
    // next workspace (stale contextual actions, §13.4).
    return () => setConfig({ title: "DentalLife" })
  }, [config, setConfig])
}

export function usePatientSearch() {
  return React.useContext(ShellHeaderContext)?.openPatientSearch
}
