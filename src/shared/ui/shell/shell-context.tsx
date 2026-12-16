import { createContext, type ComponentProps, type ElementType, type ReactNode } from "react"

export const ShellLinkContext = createContext<ElementType>("a")

export type ShellNavItem = {
  id: string
  label: string
  icon?: ElementType
  color?: string
  count?: number
  href?: string
  /** Extra top spacing when this item follows the primary group (no heading). */
  spacedBefore?: boolean
}

export type ShellNavSection = {
  id: string
  title?: string
  items: ShellNavItem[]
}

export type ShellTab = { value: string; label: string }

export type ShellStatusTone = "success" | "warning" | "neutral"

export type ShellBreadcrumb = {
  label: string
  href?: string
}

export type AppShellProps = Omit<
  ComponentProps<"div">,
  "title" | "children" | "ref"
> & {
  brand: { name: string; description?: string; logo?: ReactNode; wordmark?: ReactNode }
  navigation: ShellNavSection[]
  secondaryNavigation?: ShellNavItem[]
  sidebarSearch?: ReactNode | ((state: {
    collapsed: boolean
    setHoverSuspended?: (suspended: boolean) => void
  }) => ReactNode)
  sidebarFooter?: ReactNode | ((state: {
    collapsed: boolean
    /** Suspend hover-collapse (e.g. while the account menu is open). */
    setHoverSuspended?: (suspended: boolean) => void
  }) => ReactNode)
  /** Enable temporary hover expansion when the sidebar is collapsed. */
  sidebarHoverExpand?: boolean
  activeItemId?: string
  defaultActiveItemId?: string
  onActiveItemChange?: (id: string) => void
  title: ReactNode
  breadcrumbs?: ShellBreadcrumb[]
  headingLevel?: 1 | 2 | 3
  status?: string
  statusTone?: ShellStatusTone
  headerActions?: ReactNode
  headerSearch?: ReactNode
  onHeaderSearch?: () => void
  tabs?: ShellTab[]
  tab?: string
  defaultTab?: string
  onTabChange?: (value: string) => void
  filters?: ReactNode
  toolbarActions?: ReactNode
  children?: ReactNode
  /** Route-change key: remounts scroll content with the route fade (Phase 11.3). */
  contentKey?: string
  sidebarWidth?: number
  defaultSidebarWidth?: number
  sidebarCollapsed?: boolean
  onSidebarCollapsedChange?: (collapsed: boolean) => void
  onSidebarWidthChange?: (width: number) => void
  minSidebarWidth?: number
  maxSidebarWidth?: number
  navigationLabel?: string
  linkComponent?: ElementType
}
