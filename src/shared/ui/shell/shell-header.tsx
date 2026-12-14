import { createElement, Fragment, useContext, type ReactNode, type Ref } from "react"
import * as TabsPrimitive from "@radix-ui/react-tabs"
import { ChevronRight, Menu, PanelLeft, Search } from "lucide-react"
import { cn } from "@/shared/lib/utils"
import {
  HoverHighlightContext,
  HoverHighlightList,
} from "@/shared/ui/composites/hover-highlight"
import { Button } from "@/shared/ui/primitives/button"
import {
  ShellLinkContext,
  type ShellBreadcrumb,
  type ShellStatusTone,
  type ShellTab,
} from "@/shared/ui/shell/shell-context"

const statusToneClasses: Record<ShellStatusTone, string> = {
  success: "text-(--shell-success)",
  warning: "text-(--shell-warning)",
  neutral: "text-(--shell-text-subtle)",
}

export type ShellHeaderProps = {
  title: ReactNode
  breadcrumbs?: ShellBreadcrumb[]
  titleId: string
  headingLevel: 1 | 2 | 3
  status?: string
  statusTone: ShellStatusTone
  headerActions?: ReactNode
  /** Center flexible search slot (global patient search trigger). */
  headerSearch?: ReactNode
  /** Opens global search (mobile icon button). */
  onHeaderSearch?: () => void
  isDrawerOpen: boolean
  drawerId: string
  menuButtonRef: Ref<HTMLButtonElement>
  onOpenDrawer: () => void
  sidebarCollapsed?: boolean
  onToggleSidebar?: () => void
  sidebarId?: string
  tabList?: ReactNode
}

export function ShellHeader({
  title,
  breadcrumbs,
  titleId,
  headingLevel,
  status,
  statusTone,
  headerActions,
  headerSearch,
  onHeaderSearch,
  isDrawerOpen,
  drawerId,
  menuButtonRef,
  onOpenDrawer,
  sidebarCollapsed,
  onToggleSidebar,
  sidebarId,
  tabList,
}: ShellHeaderProps) {
  const Heading = `h${headingLevel}` as "h1" | "h2" | "h3"
  const linkComponent = useContext(ShellLinkContext)

  return (
    <header className="sticky top-0 z-10 shrink-0 border-b border-border-subtle bg-surface">
      <div className="flex h-14 items-center justify-between gap-2 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-2">
          <Button
            ref={menuButtonRef}
            variant="secondary"
            size="compact-icon"
            className="@2xl/app-shell:hidden"
            aria-label="Open navigation"
            aria-expanded={isDrawerOpen}
            aria-controls={isDrawerOpen ? drawerId : undefined}
            onClick={onOpenDrawer}
          >
            <Menu aria-hidden />
          </Button>
          {onToggleSidebar && (
            <>
              <button
                type="button"
                onClick={onToggleSidebar}
                aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
                aria-expanded={!sidebarCollapsed}
                aria-controls={sidebarId}
                className="hidden size-8 shrink-0 items-center justify-center rounded-md text-(--shell-text-muted) transition-colors hover:bg-hover-subtle hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 @2xl/app-shell:inline-flex"
              >
                <PanelLeft className="size-[18px] shrink-0" aria-hidden="true" />
              </button>
              <div
                aria-hidden="true"
                className="mr-1 hidden h-4 w-px shrink-0 bg-(--shell-border) @2xl/app-shell:block"
              />
            </>
          )}
          {breadcrumbs && breadcrumbs.length > 0 ? (
            <nav aria-label="Breadcrumb" className="min-w-0">
              <ol className="flex min-w-0 items-center gap-1.5 text-sm">
                {breadcrumbs.map((crumb, index) => (
                  <Fragment key={`${crumb.label}-${index}`}>
                    <li className="flex min-w-0 items-center">
                      {crumb.href ? (
                        createElement(
                          linkComponent,
                          {
                            href: crumb.href,
                            className:
                              "truncate text-(--shell-text-muted) transition-colors hover:text-(--shell-foreground)",
                          },
                          crumb.label,
                        )
                      ) : (
                        <span className="truncate text-(--shell-text-muted)">{crumb.label}</span>
                      )}
                    </li>
                    <ChevronRight
                      className="size-3.5 shrink-0 text-text-muted"
                      aria-hidden="true"
                    />
                  </Fragment>
                ))}
                <li className="flex min-w-0 items-center">
                  <Heading
                    id={titleId}
                    aria-current="page"
                    className="truncate text-sm font-medium text-(--shell-foreground)"
                  >
                    {title}
                  </Heading>
                </li>
              </ol>
            </nav>
          ) : (
            <Heading
              id={titleId}
              className="truncate text-sm font-medium text-text sm:text-base"
            >
              {title}
            </Heading>
          )}
          {status && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-(--shell-border-strong) bg-(--shell-muted) py-[3px] pl-[3px] pr-[6px] text-xs leading-none">
              <span
                aria-hidden
                className={cn(
                  "relative flex size-3 items-center justify-center",
                  statusToneClasses[statusTone],
                )}
              >
                <span className="absolute inset-0 rounded-full bg-current opacity-25" />
                <span className="size-1.5 rounded-full bg-current" />
              </span>
              {status}
            </span>
          )}
        </div>
        {headerSearch && (
          <div className="hidden min-w-0 flex-1 justify-center px-3 md:flex">
            {headerSearch}
          </div>
        )}
        <div className="flex shrink-0 items-center gap-2">
          {onHeaderSearch && (
            <Button
              type="button"
              variant="secondary"
              size="icon"
              className="size-9 md:hidden"
              aria-label="Search patients"
              title="Search patients"
              onClick={onHeaderSearch}
            >
              <Search aria-hidden="true" className="size-4" />
            </Button>
          )}
          {headerActions}
        </div>
      </div>
      {tabList}
    </header>
  )
}

export type ShellTabsProps = {
  tabs: ShellTab[]
  activeTab: string
  titleId: string
  pillId: string
}

export function ShellTabs({
  tabs,
  activeTab,
  titleId,
  pillId,
}: ShellTabsProps) {
  return (
    <TabsPrimitive.List
      aria-labelledby={titleId}
      className="border-b border-(--shell-border) px-3 pb-2.5"
    >
      <HoverHighlightList
        className="flex flex-wrap items-center gap-1"
        highlightClassName="rounded-md bg-(--shell-hover)"
      >
        {tabs.map((item) => (
          <ShellTabItem
            key={item.value}
            item={item}
            isActive={item.value === activeTab}
            pillId={pillId}
          />
        ))}
      </HoverHighlightList>
    </TabsPrimitive.List>
  )
}

function ShellTabItem({
  item,
  isActive,
}: {
  item: ShellTab
  isActive: boolean
  pillId: string
}) {
  const highlight = useContext(HoverHighlightContext)

  return (
    <TabsPrimitive.Trigger
      value={item.value}
      onPointerEnter={(event) => {
        if (event.pointerType !== "touch") highlight?.show(event.currentTarget)
      }}
      className="group relative grid h-7 cursor-pointer select-none place-items-center rounded-md px-2.5 text-xs leading-none text-(--shell-text-subtle) outline-none transition-[color,scale] duration-200 ease-[cubic-bezier(0.25,1,0.5,1)] hover:text-(--shell-foreground) focus-visible:ring-2 focus-visible:ring-(--shell-ring) active:scale-[0.97] active:duration-75 data-[state=active]:text-(--shell-foreground)"
    >
      {isActive && (
        <span
          aria-hidden
          className="absolute inset-0 rounded-md bg-(--shell-muted) shadow-(--shell-control-shadow)"
        />
      )}
      <span
        aria-hidden
        className="invisible relative col-start-1 row-start-1 font-medium"
      >
        {item.label}
      </span>
      <span className="relative col-start-1 row-start-1 group-data-[state=active]:font-medium">
        {item.label}
      </span>
    </TabsPrimitive.Trigger>
  )
}
