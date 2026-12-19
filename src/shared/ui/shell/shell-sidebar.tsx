import {
  createElement,
  memo,
  useContext,
  useEffect,
  useId,
  useRef,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type Ref,
} from "react"
import { PanelLeftClose, PanelLeftOpen, X } from "lucide-react"
import { motion } from "motion/react"
import { cn } from "@/shared/lib/utils"
import { springs } from "@/shared/lib/motion"
import {
  HoverHighlightContext,
  HoverHighlightList,
} from "@/shared/ui/composites/hover-highlight"
import { Button } from "@/shared/ui/primitives/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/primitives/tooltip"
import {
  ShellLinkContext,
  type AppShellProps,
  type ShellNavItem,
  type ShellNavSection,
} from "@/shared/ui/shell/shell-context"

export type SidebarContentProps = {
  brand: AppShellProps["brand"]
  navigation: ShellNavSection[]
  secondaryNavigation?: ShellNavItem[]
  search?: ReactNode | ((state: {
    collapsed: boolean
    setHoverSuspended?: (suspended: boolean) => void
  }) => ReactNode)
  footer?: ReactNode | ((state: {
    collapsed: boolean
    setHoverSuspended?: (suspended: boolean) => void
  }) => ReactNode)
  /** Suspends hover-collapse while true (e.g. account menu open). */
  setHoverSuspended?: (suspended: boolean) => void
  activeItemId?: string
  navigationLabel: string
  collapsed?: boolean
  onToggleCollapse?: () => void
  onSelect: (id: string) => void
  onClose?: () => void
  closeButtonRef?: Ref<HTMLButtonElement>
}

export const SidebarContent = memo(function SidebarContent({
  brand,
  navigation,
  secondaryNavigation,
  search,
  footer,
  activeItemId,
  navigationLabel,
  collapsed = false,
  setHoverSuspended,
  onToggleCollapse,
  onSelect,
  onClose,
  closeButtonRef,
}: SidebarContentProps) {
  const pillId = useId()
  const navigationId = useId()
  const linkComponent = useContext(ShellLinkContext)

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div
        className={cn(
          "flex shrink-0 items-center gap-3 px-3 py-4",
          collapsed && "flex-col gap-2 px-2 py-3",
        )}
      >
        {createElement(
          linkComponent,
          {
            href: "/today",
            "aria-label": collapsed ? `${brand.name} — go to Today` : undefined,
            title: collapsed ? brand.name : undefined,
            className:
              "flex min-w-0 flex-1 items-center gap-3 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring",
            onClick: () => onSelect("today"),
          },
          <>
            {brand.logo && (
              <span
                aria-hidden="true"
                className="flex size-9 shrink-0 items-center justify-center"
              >
                {brand.logo}
              </span>
            )}
            <span
              className={cn(
                "flex min-w-0 flex-1 flex-col gap-0.5 transition-opacity duration-200",
                collapsed && "sr-only",
              )}
            >
              <span className="block truncate font-heading text-[15px] font-semibold leading-tight tracking-[-0.01em] text-foreground">
                {brand.name}
              </span>
              {brand.description && (
                <span className="block truncate text-[11px] font-medium leading-tight tracking-[0.02em] text-text-muted">
                  {brand.description}
                </span>
              )}
            </span>
          </>,
        )}
        {onToggleCollapse && (
          <Button
            variant="ghost"
            size="compact-icon"
            className={cn(
              "size-8 shrink-0 text-text-muted hover:bg-surface-high/70 hover:text-text",
              collapsed && "mx-auto",
            )}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
            aria-controls={navigationId}
            onClick={onToggleCollapse}
          >
            {collapsed ? (
              <PanelLeftOpen aria-hidden />
            ) : (
              <PanelLeftClose aria-hidden />
            )}
          </Button>
        )}
        {onClose && (
          <Button
            ref={closeButtonRef}
            variant="ghost"
            size="compact-icon"
            className="size-8 text-text-muted hover:bg-surface-high/70 hover:text-text"
            aria-label="Close navigation"
            onClick={onClose}
          >
            <X aria-hidden />
          </Button>
        )}
      </div>

      {search && (
        <div className={cn("shrink-0 px-3 pb-3", collapsed && "px-2 pb-2")}>
          {typeof search === "function" ? search({ collapsed, setHoverSuspended }) : search}
        </div>
      )}

      <nav
        id={navigationId}
        aria-label={navigationLabel}
        className="app-shell-scroll min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain"
      >
        <HoverHighlightList>
          {navigation.map((section) => (
            <NavSection
              key={section.id}
              title={section.title}
              items={section.items}
              activeItemId={activeItemId}
              pillId={pillId}
              onSelect={onSelect}
              collapsed={collapsed}

            />
          ))}
        </HoverHighlightList>
      </nav>

      {secondaryNavigation && secondaryNavigation.length > 0 && (
        <HoverHighlightList className="shrink-0 border-t border-(--shell-border)">
          <NavSection
            items={secondaryNavigation}
            activeItemId={activeItemId}
            pillId={pillId}
            onSelect={onSelect}
            isQuiet
            collapsed={collapsed}
          />
        </HoverHighlightList>
      )}

      {footer && (
        <div
          className={cn(
            "shrink-0 border-t border-(--shell-border)",
            collapsed ? "p-2" : "p-3",
          )}
        >
          {typeof footer === "function" ? footer({ collapsed, setHoverSuspended }) : footer}
        </div>
      )}
    </div>
  )
})

type NavSectionProps = {
  title?: string
  items: ShellNavItem[]
  activeItemId?: string
  pillId: string
  onSelect: (id: string) => void
  isQuiet?: boolean
  collapsed?: boolean
  className?: string
}

function NavSection({
  title,
  items,
  activeItemId,
  pillId,
  onSelect,
  isQuiet = false,
  collapsed = false,
  className,
}: NavSectionProps) {
  const titleId = useId()

  return (
    <div className={cn("flex flex-col gap-1 p-3", className)}>
      {title && (
        <span
          id={titleId}
          className="block px-1 py-1.5 text-[11px] font-semibold uppercase leading-none tracking-[0.1em] text-(--shell-text-muted)"
        >
          <span className={collapsed ? "sr-only" : undefined}>{title}</span>
        </span>
      )}
      <ul
        aria-labelledby={title ? titleId : undefined}
        className="flex flex-col gap-px"
      >
        {items.map((item) => (
          <NavItem
            key={item.id}
            item={item}
            isActive={item.id === activeItemId}
            isQuiet={isQuiet}
            collapsed={collapsed}
            pillId={pillId}
            onSelect={onSelect}
          />
        ))}
      </ul>
    </div>
  )
}

type NavItemProps = {
  item: ShellNavItem
  isActive: boolean
  isQuiet: boolean
  collapsed: boolean
  pillId: string
  onSelect: (id: string) => void
}

function NavItem({
  item,
  isActive,
  collapsed,
  pillId,
  onSelect,
}: NavItemProps) {
  const highlight = useContext(HoverHighlightContext)
  const linkComponent = useContext(ShellLinkContext)
  const Icon = item.icon

  const shared = {
    "data-active": isActive,
    "data-nav-id": item.id,
    "data-slot": "shell-nav-item",
    "aria-current": isActive ? ("page" as const) : undefined,
    onClick: () => onSelect(item.id),
    onPointerEnter: (event: PointerEvent<HTMLElement>) => {
      if (event.pointerType !== "touch") highlight?.show(event.currentTarget)
    },
    className: cn(
      "group relative flex h-10 w-full cursor-pointer select-none items-center gap-3 rounded-md px-3 text-sm font-medium leading-none tracking-[-0.005em] outline-none",
      "transition-[color,background-color] duration-150 hover:bg-(--shell-hover) hover:text-(--shell-foreground) active:scale-[0.98] active:duration-100 focus-visible:ring-2 focus-visible:ring-ring",
      collapsed && "mx-auto w-10 justify-center px-0",
      isActive ? "font-semibold text-(--shell-accent)" : "text-(--shell-text-muted)",
    ),
  }

  const content = (
    <>
      {isActive && (
        <motion.span
          layoutId={`shell-nav-${pillId}`}
          transition={springs.layout}
          aria-hidden="true"
          className="absolute inset-0 rounded-md bg-(--shell-accent-soft)"
        >
          <span
            aria-hidden="true"
            className="absolute inset-y-1.5 left-0 w-[3px] rounded-full bg-(--shell-accent)"
          />
        </motion.span>
      )}
      {Icon ? (
        <Icon
          aria-hidden
          strokeWidth={isActive ? 2.3 : 1.9}
          className={cn(
            "relative size-[18px] shrink-0 transition-[color,transform] duration-150 ease-[var(--ease-out)] motion-safe:group-hover:scale-105 motion-reduce:group-hover:scale-100",
            isActive
              ? "text-(--shell-accent)"
              : "text-(--shell-text-muted) group-hover:text-(--shell-foreground)",
          )}
        />
      ) : item.color ? (
        <span
          aria-hidden
          className="relative flex size-4 shrink-0 items-center justify-center"
        >
          <span
            className="size-2 rounded-full"
            style={{ backgroundColor: item.color }}
          />
        </span>
      ) : null}
      <span
        className={cn(
          "relative min-w-0 flex-1 truncate text-left",
          collapsed && "sr-only",
        )}
      >
        {item.label}
      </span>
      {item.count !== undefined && item.count > 0 && !collapsed && (
        <span className="relative inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-semibold leading-none tabular-nums text-on-primary">
          {item.count}
        </span>
      )}
      {collapsed && item.count !== undefined && item.count > 0 && (
        <span
          aria-hidden="true"
          className="absolute top-1.5 right-1.5 size-2 rounded-full bg-primary ring-2 ring-(--shell-sidebar)"
        />
      )}
    </>
  )

  const element = item.href ? (
    createElement(linkComponent, { href: item.href, ...shared }, content)
  ) : (
    <button type="button" {...shared}>
      {content}
    </button>
  )

  if (!collapsed) return <li>{element}</li>

  return (
    <li className={item.spacedBefore ? "mt-3" : undefined}>
      <Tooltip>
        <TooltipTrigger asChild>{element}</TooltipTrigger>
        <TooltipContent side="right">
          {item.label}
          {item.count !== undefined && item.count > 0 ? ` · ${item.count} pending` : ""}
        </TooltipContent>
      </Tooltip>
    </li>
  )
}

export type DesktopSidebarProps = {
  sidebarId: string
  isSidebarCollapsed: boolean
  isHoverExpanded: boolean
  setIsHoverExpanded: (expanded: boolean) => void
  hoverEnabled?: boolean
  hoverSuspended?: boolean
  expandedWidth: number
  width: number
  minSidebarWidth: number
  maxSidebarWidth: number
  defaultSidebarWidth: number
  sidebarProps: Omit<SidebarContentProps, "onSelect">
  onSelect: (id: string) => void
  onResizeStart: (event: PointerEvent<HTMLDivElement>) => void
  onResizeMove: (event: PointerEvent<HTMLDivElement>) => void
  onResizeEnd: (event: PointerEvent<HTMLDivElement>) => void
  onResizeKey: (event: KeyboardEvent<HTMLDivElement>) => void
  onResetWidth: () => void
}

export function DesktopSidebar({
  sidebarId,
  isSidebarCollapsed,
  isHoverExpanded,
  setIsHoverExpanded,
  hoverEnabled = false,
  hoverSuspended = false,
  expandedWidth,
  width,
  minSidebarWidth,
  maxSidebarWidth,
  sidebarProps,
  onSelect,
  onResizeStart,
  onResizeMove,
  onResizeEnd,
  onResizeKey,
  onResetWidth,
}: DesktopSidebarProps) {
  const expandTimer = useRef<number | null>(null)
  const collapseTimer = useRef<number | null>(null)
  const suspendedRef = useRef(hoverSuspended)
  useEffect(() => {
    suspendedRef.current = hoverSuspended
  }, [hoverSuspended])

  const clearTimers = () => {
    if (expandTimer.current !== null) window.clearTimeout(expandTimer.current)
    if (collapseTimer.current !== null) window.clearTimeout(collapseTimer.current)
    expandTimer.current = null
    collapseTimer.current = null
  }

  useEffect(() => clearTimers, [])

  useEffect(() => {
    if (hoverSuspended) {
      clearTimers()
      if (isSidebarCollapsed) setIsHoverExpanded(true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hoverSuspended])

  const hoverOverlay = hoverEnabled && isSidebarCollapsed && isHoverExpanded

  return (
    <aside
      id={sidebarId}
      onPointerEnter={(event) => {
        if (event.pointerType === "touch" || !hoverEnabled || !isSidebarCollapsed) return
        if (typeof window.matchMedia === "function" && !window.matchMedia("(hover: hover)").matches) return
        if (collapseTimer.current !== null) window.clearTimeout(collapseTimer.current)
        collapseTimer.current = null
        if (!isHoverExpanded && expandTimer.current === null) {
          expandTimer.current = window.setTimeout(() => {
            expandTimer.current = null
            setIsHoverExpanded(true)
          }, 200)
        }
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === "touch") return
        if (expandTimer.current !== null) {
          window.clearTimeout(expandTimer.current)
          expandTimer.current = null
        }
        if (!hoverEnabled || !isSidebarCollapsed || suspendedRef.current) return
        if (collapseTimer.current !== null) window.clearTimeout(collapseTimer.current)
        collapseTimer.current = window.setTimeout(() => {
          collapseTimer.current = null
          setIsHoverExpanded(false)
        }, 300)
      }}
      onFocusCapture={() => {
        if (!hoverEnabled || !isSidebarCollapsed) return
        clearTimers()
        setIsHoverExpanded(true)
      }}
      onBlurCapture={(event) => {
        if (
          !hoverEnabled ||
          !isSidebarCollapsed ||
          suspendedRef.current ||
          event.currentTarget.contains(event.relatedTarget as Node | null)
        ) {
          return
        }
        if (collapseTimer.current !== null) window.clearTimeout(collapseTimer.current)
        collapseTimer.current = window.setTimeout(() => {
          collapseTimer.current = null
          setIsHoverExpanded(false)
        }, 300)
      }}
      className={cn(
        "relative hidden w-(--shell-sidebar-width) shrink-0 flex-col border-r border-(--shell-border) bg-(--shell-sidebar) transition-[width] duration-[var(--motion-dialog)] ease-[var(--ease-out)] motion-reduce:transition-none @2xl/app-shell:flex",
      )}
    >
      <div
        className={cn(
          "h-full",
          hoverOverlay &&
            "absolute inset-y-0 left-0 z-30 rounded-r-xl border-r border-(--shell-border) bg-(--shell-sidebar) shadow-(--shell-menu-shadow) transition-[width] duration-[240ms] ease-[var(--ease-out)] motion-reduce:transition-none",
        )}
        style={hoverOverlay ? { width: expandedWidth } : undefined}
      >
        <SidebarContent {...sidebarProps} onSelect={onSelect} />
      </div>
      {!isSidebarCollapsed && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize sidebar"
          aria-controls={sidebarId}
          aria-valuemin={minSidebarWidth}
          aria-valuemax={maxSidebarWidth}
          aria-valuenow={width}
          tabIndex={0}
          onPointerDown={onResizeStart}
          onPointerMove={onResizeMove}
          onPointerUp={onResizeEnd}
          onPointerCancel={onResizeEnd}
          onDoubleClick={onResetWidth}
          onKeyDown={onResizeKey}
          className="group absolute inset-y-0 -right-1 z-10 w-2 cursor-col-resize touch-none outline-none select-none"
        >
          <span
            aria-hidden
            className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 transition-colors duration-150 group-hover:bg-(--shell-border-strong) group-focus-visible:w-0.5 group-focus-visible:bg-(--shell-ring) group-active:bg-(--shell-ring)"
          />
        </div>
      )}
    </aside>
  )
}
