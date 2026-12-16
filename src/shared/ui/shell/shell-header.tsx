import { createElement, Fragment, useContext, type ReactNode, type Ref } from "react"
import * as TabsPrimitive from "@radix-ui/react-tabs"
import { ArrowLeft, ChevronRight, Menu } from "lucide-react"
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
  mobileLogo?: ReactNode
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
  tabList?: ReactNode
}

export function ShellHeader({
  mobileLogo,
  title,
  breadcrumbs,
  titleId,
  headingLevel,
  status,
  statusTone,
  headerActions,
  headerSearch,
  isDrawerOpen,
  drawerId,
  menuButtonRef,
  onOpenDrawer,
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
          {mobileLogo && !breadcrumbs?.length && !status && !headerActions && (
            <span aria-hidden="true" className="hidden size-7 shrink-0 @min-[23rem]/app-shell:block @2xl/app-shell:hidden">
              {mobileLogo}
            </span>
          )}
          {breadcrumbs && breadcrumbs.length > 0 ? (
            <nav aria-label="Breadcrumb" className="relative min-w-0 flex-1">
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
                              "flex size-11 items-center justify-center rounded-full text-(--shell-foreground) transition-colors hover:bg-hover-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:size-auto md:rounded-none md:p-0 md:hover:bg-transparent",
                          },
                          <span key="label" className="sr-only md:not-sr-only">
                            {crumb.label}
                          </span>,
                          <ArrowLeft key="back" aria-hidden="true" className="size-5 md:hidden" />,
                        )
                      ) : (
                        <span className="truncate text-(--shell-text-muted)">{crumb.label}</span>
                      )}
                    </li>
                    <ChevronRight
                      className="size-3.5 shrink-0 text-text-muted max-md:hidden"
                      aria-hidden="true"
                    />
                  </Fragment>
                ))}
                <li className="flex min-w-0 flex-1 items-center justify-center md:justify-start">
                  <Heading
                    id={titleId}
                    aria-current="page"
                    className="truncate text-[17px] font-semibold text-(--shell-foreground) sm:text-base sm:font-medium"
                  >
                    {title}
                  </Heading>
                </li>
              </ol>
            </nav>
          ) : (
            <Heading
              id={titleId}
              className="truncate text-[17px] font-semibold text-text sm:text-base sm:font-medium"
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
          {/* Mobile global search lives in the bottom command bar
              (ShellLayout), so no duplicate header search button. */}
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
