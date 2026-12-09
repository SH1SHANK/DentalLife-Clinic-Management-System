import { useContext, type ReactNode, type Ref } from "react"
import * as TabsPrimitive from "@radix-ui/react-tabs"
import { Menu } from "lucide-react"
import { motion, useReducedMotion } from "motion/react"
import { cn } from "@/shared/lib/utils"
import { HoverHighlightList } from "@/shared/ui/composites/hover-highlight"
import { Button } from "@/shared/ui/primitives/button"
import { HoverHighlightContext, PILL_SPRING } from "@/shared/ui/lib/layer-surface"
import {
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
  titleId: string
  headingLevel: 1 | 2 | 3
  status?: string
  statusTone: ShellStatusTone
  headerActions?: ReactNode
  isDrawerOpen: boolean
  drawerId: string
  menuButtonRef: Ref<HTMLButtonElement>
  onOpenDrawer: () => void
  tabList?: ReactNode
}

export function ShellHeader({
  title,
  titleId,
  headingLevel,
  status,
  statusTone,
  headerActions,
  isDrawerOpen,
  drawerId,
  menuButtonRef,
  onOpenDrawer,
  tabList,
}: ShellHeaderProps) {
  const Heading = `h${headingLevel}` as "h1" | "h2" | "h3"

  return (
    <header className="shrink-0">
      <div className="flex items-center justify-between gap-2 px-4 py-3.5">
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
          <Heading
            id={titleId}
            className="truncate text-base font-medium leading-none tracking-normal"
          >
            {title}
          </Heading>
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
        {headerActions && (
          <div className="flex shrink-0 items-center gap-2">
            {headerActions}
          </div>
        )}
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
  pillId,
}: {
  item: ShellTab
  isActive: boolean
  pillId: string
}) {
  const highlight = useContext(HoverHighlightContext)
  const reduceMotion = useReducedMotion()

  return (
    <TabsPrimitive.Trigger
      value={item.value}
      onPointerEnter={(event) => {
        if (event.pointerType !== "touch") highlight?.show(event.currentTarget)
      }}
      className="group relative grid h-7 cursor-pointer select-none place-items-center rounded-md px-2.5 text-xs leading-none text-(--shell-text-subtle) outline-none transition-[color,scale] duration-200 ease-[cubic-bezier(0.25,1,0.5,1)] hover:text-(--shell-foreground) focus-visible:ring-2 focus-visible:ring-(--shell-ring) active:scale-[0.97] active:duration-75 data-[state=active]:text-(--shell-foreground)"
    >
      {isActive && (
        <motion.span
          layoutId={pillId}
          aria-hidden
          className="absolute inset-0 rounded-md bg-(--shell-muted) shadow-(--shell-control-shadow)"
          transition={reduceMotion ? { duration: 0 } : PILL_SPRING}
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
