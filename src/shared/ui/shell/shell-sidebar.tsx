import {
  createElement,
  memo,
  useContext,
  useId,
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
  search?: ReactNode | ((state: { collapsed: boolean }) => ReactNode)
  footer?: ReactNode | ((state: { collapsed: boolean }) => ReactNode)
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
  onToggleCollapse,
  onSelect,
  onClose,
  closeButtonRef,
}: SidebarContentProps) {
  const pillId = useId()
  const navigationId = useId()

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div
        className={cn(
          "flex shrink-0 items-center gap-3 px-3 py-4",
          collapsed && "flex-col gap-2 px-2 py-3",
        )}
      >
        {brand.logo && (
          <span
            title={collapsed ? brand.name : undefined}
            className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-md bg-surface p-1.5 shadow-elev-1 ring-1 ring-border-subtle"
          >
            {brand.logo}
          </span>
        )}
        <div
          className={cn(
            "flex min-w-0 flex-1 flex-col gap-0.5",
            collapsed && "sr-only",
          )}
        >
          <span className="block truncate text-sm font-semibold leading-tight text-text">
            {brand.name}
          </span>
          {brand.description && (
            <span className="block truncate text-xs leading-tight text-text-muted">
              {brand.description}
            </span>
          )}
        </div>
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
          {typeof search === "function" ? search({ collapsed }) : search}
        </div>
      )}

      <nav
        id={navigationId}
        aria-label={navigationLabel}
        className="app-shell-scroll min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain"
      >
        <HoverHighlightList>
          {navigation.map((section, index) => (
            <NavSection
              key={section.id}
              title={section.title}
              items={section.items}
              activeItemId={activeItemId}
              pillId={pillId}
              onSelect={onSelect}
              collapsed={collapsed}
              className={
                index < navigation.length - 1
                  ? "border-b border-(--shell-border)"
                  : undefined
              }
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
          {typeof footer === "function" ? footer({ collapsed }) : footer}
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
          className="block py-1 text-kicker font-medium leading-none text-(--shell-text-subtle)"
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
    title: collapsed ? item.label : undefined,
    className: cn(
      "group relative flex h-10 w-full cursor-pointer select-none items-center gap-2.5 rounded-md px-2.5 text-sm font-medium leading-none outline-none",
      "transition-[color,background-color,box-shadow] duration-150 hover:bg-surface-high/70 hover:text-text active:scale-[0.98] active:duration-75 focus-visible:ring-2 focus-visible:ring-primary/30",
      isActive && "font-semibold text-primary",
      collapsed && "mx-auto w-10 justify-center px-0",
      "text-(--shell-text-muted)",
    ),
  }

  const content = (
    <>
      {isActive && (
        <motion.span
          layoutId={`shell-nav-${pillId}`}
          transition={springs.layout}
          aria-hidden="true"
          className="absolute inset-0 rounded-md bg-surface shadow-elev-1 ring-1 ring-border-subtle"
        />
      )}
      {Icon ? (
        <Icon
          aria-hidden
          className={cn(
            "relative size-[18px] shrink-0 transition-colors",
            isActive
              ? "text-primary"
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
      {item.count !== undefined && (
        <span className="relative inline-flex h-4 min-w-6 shrink-0 items-center justify-center rounded-[5px] border-[0.5px] border-(--shell-border-strong) bg-(--shell-muted) px-1 text-kicker font-normal leading-none tabular-nums text-(--shell-text-muted)">
          {item.count}
        </span>
      )}
    </>
  )

  return (
    <li>
      {item.href ? (
        createElement(linkComponent, { href: item.href, ...shared }, content)
      ) : (
        <button type="button" {...shared}>
          {content}
        </button>
      )}
    </li>
  )
}

export type DesktopSidebarProps = {
  sidebarId: string
  isSidebarCollapsed: boolean
  isHoverExpanded: boolean
  setIsHoverExpanded: (expanded: boolean) => void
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
  return (
    <aside
      id={sidebarId}
      onPointerEnter={(event) => {
        if (event.pointerType !== "touch" && isSidebarCollapsed) {
          setIsHoverExpanded(true)
        }
      }}
      onPointerLeave={(event) => {
        if (event.pointerType !== "touch") setIsHoverExpanded(false)
      }}
      onFocusCapture={() => {
        if (isSidebarCollapsed) setIsHoverExpanded(true)
      }}
      onBlurCapture={(event) => {
        if (
          isSidebarCollapsed &&
          !event.currentTarget.contains(event.relatedTarget as Node | null)
        ) {
          setIsHoverExpanded(false)
        }
      }}
      className={cn(
        "shell-sidebar-elev relative hidden w-(--shell-sidebar-width) shrink-0 flex-col border-r border-(--shell-border) bg-(--shell-sidebar) transition-[width] duration-[var(--motion-dialog)] ease-[var(--ease-out)] motion-reduce:transition-none @2xl/app-shell:flex",
        isSidebarCollapsed &&
          isHoverExpanded &&
          "z-20 shadow-(--shell-menu-shadow)",
      )}
    >
      <SidebarContent {...sidebarProps} onSelect={onSelect} />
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
