import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
} from "react"
import * as TabsPrimitive from "@radix-ui/react-tabs"
import { cn } from "@/shared/lib/utils"
import { ScopedDarkContext } from "@/shared/ui/lib/layer-surface"

function useScopedDark(
  ref: RefObject<HTMLElement | null>,
  className?: string,
) {
  const [isDark, setIsDark] = useState(false)

  useEffect(() => {
    const element = ref.current
    if (!element) return
    const update = () => setIsDark(element.closest(".dark") !== null)
    update()
    if (typeof MutationObserver === "undefined") return
    const observer = new MutationObserver(update)
    for (
      let node: HTMLElement | null = element;
      node;
      node = node.parentElement
    ) {
      observer.observe(node, { attributes: true, attributeFilter: ["class"] })
    }
    return () => observer.disconnect()
  }, [ref, className])

  return isDark
}

function useControllableState<T>(
  value: T | undefined,
  defaultValue: T,
  onChange?: (next: T) => void,
) {
  const [uncontrolledValue, setUncontrolledValue] = useState(defaultValue)
  const isControlled = value !== undefined
  const setValue = useCallback(
    (next: T) => {
      if (!isControlled) setUncontrolledValue(next)
      onChange?.(next)
    },
    [isControlled, onChange],
  )
  return [isControlled ? value : uncontrolledValue, setValue] as const
}
import {
  ShellLinkContext,
  type AppShellProps,
} from "@/shared/ui/shell/shell-context"
import { MobileDrawer } from "@/shared/ui/shell/shell-drawer"
import { ShellHeader, ShellTabs } from "@/shared/ui/shell/shell-header"
import { DesktopSidebar } from "@/shared/ui/shell/shell-sidebar"
import { TooltipProvider } from "@/shared/ui/primitives/tooltip"

const RESIZE_STEP = 10
/** Container width (in rem) at which the sidebar docks beside content (`@2xl/app-shell`). */
const DOCKED_SIDEBAR_REM = 42

export function AppShell({
  brand,
  navigation,
  secondaryNavigation,
  sidebarSearch,
  sidebarFooter,
  activeItemId,
  defaultActiveItemId,
  onActiveItemChange,
  title,
  breadcrumbs,
  headingLevel = 1,
  status,
  statusTone = "success",
  headerActions,
  headerSearch,
  onHeaderSearch,
  tabs,
  tab,
  defaultTab,
  onTabChange,
  filters,
  toolbarActions,
  children,
  contentKey,
  sidebarWidth,
  defaultSidebarWidth = 200,
  sidebarCollapsed,
  sidebarHoverExpand = false,
  onSidebarCollapsedChange,
  onSidebarWidthChange,
  minSidebarWidth = 180,
  maxSidebarWidth = 400,
  navigationLabel = "Navigation",
  linkComponent = "a",
  className,
  style,
  ...props
}: AppShellProps) {
  const uid = useId()
  const titleId = `${uid}-title`
  const sidebarId = `${uid}-sidebar`
  const drawerId = `${uid}-drawer`
  const tabPillId = `${uid}-tab-pill`
  const rootRef = useRef<HTMLDivElement>(null)
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const restoreFocusOnClose = useRef(false)
  const drag = useRef<{
    startX: number
    startWidth: number
    width: number
  } | null>(null)
  const contentRef = useRef<HTMLDivElement>(null)

  const [activeItem, setActiveItem] = useControllableState(
    activeItemId,
    defaultActiveItemId ?? navigation[0]?.items[0]?.id,
    onActiveItemChange,
  )
  const [activeTab, setActiveTab] = useControllableState(
    tab,
    defaultTab ?? tabs?.[0]?.value ?? "",
    onTabChange,
  )
  const [committedWidth, setCommittedWidth] = useControllableState(
    sidebarWidth,
    defaultSidebarWidth,
    onSidebarWidthChange,
  )
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useControllableState(
    sidebarCollapsed,
    false,
    onSidebarCollapsedChange,
  )
  const [dragWidth, setDragWidth] = useState<number | null>(null)
  const [isDrawerOpen, setIsDrawerOpen] = useState(false)
  const [isHoverExpanded, setIsHoverExpanded] = useState(false)
  const [hoverSuspended, setHoverSuspended] = useState(false)
  // Leaving hover mode (preference change) must not strand expanded
  // content inside the collapsed rail: derive the shown state instead
  // of resetting it in an effect.
  const shownHoverExpanded = sidebarHoverExpand && isHoverExpanded
  const shownTab = useRef(activeTab)
  const isDark = useScopedDark(rootRef, className)

  useEffect(() => {
    if (shownTab.current === activeTab) return
    shownTab.current = activeTab
  }, [activeTab])

  const clampWidth = (nextWidth: number) =>
    Math.round(Math.min(maxSidebarWidth, Math.max(minSidebarWidth, nextWidth)))
  const effectiveCollapsed = isSidebarCollapsed && !shownHoverExpanded
  // Collapsed rail always occupies 60px; hover expansion overlays the
  // workspace (see DesktopSidebar) instead of resizing it.
  const width = isSidebarCollapsed ? 60 : clampWidth(dragWidth ?? committedWidth)
  const expandedWidth = clampWidth(dragWidth ?? committedWidth)

  const commitWidth = (next: number) => {
    const clamped = clampWidth(next)
    if (clamped !== committedWidth) setCommittedWidth(clamped)
  }

  const closeDrawer = useCallback(() => {
    restoreFocusOnClose.current = true
    setIsDrawerOpen(false)
  }, [])

  useEffect(() => {
    if (isDrawerOpen) {
      closeButtonRef.current?.focus()
    } else if (restoreFocusOnClose.current) {
      restoreFocusOnClose.current = false
      menuButtonRef.current?.focus()
    }
  }, [isDrawerOpen])

  useEffect(() => {
    const root = rootRef.current
    if (!isDrawerOpen || !root || typeof ResizeObserver === "undefined") return
    const dockedWidth =
      DOCKED_SIDEBAR_REM *
      (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16)
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width >= dockedWidth) setIsDrawerOpen(false)
    })
    observer.observe(root)
    return () => observer.disconnect()
  }, [isDrawerOpen])

  const selectItem = setActiveItem
  const selectItemFromDrawer = useCallback(
    (id: string) => {
      setActiveItem(id)
      closeDrawer()
    },
    [closeDrawer, setActiveItem],
  )

  const handleResizeStart = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { startX: event.clientX, startWidth: width, width }
    setDragWidth(width)
  }

  const handleResizeMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return
    drag.current.width = clampWidth(
      drag.current.startWidth + event.clientX - drag.current.startX,
    )
    setDragWidth(drag.current.width)
  }

  const handleResizeEnd = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return
    const finalWidth = drag.current.width
    drag.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    setDragWidth(null)
    commitWidth(finalWidth)
  }

  const handleResizeKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const targets: Record<string, number> = {
      ArrowLeft: width - RESIZE_STEP,
      ArrowRight: width + RESIZE_STEP,
      Home: minSidebarWidth,
      End: maxSidebarWidth,
    }
    if (!(event.key in targets)) return
    event.preventDefault()
    commitWidth(targets[event.key])
  }

  const sidebarProps = {
    brand,
    navigation,
    secondaryNavigation,
    search: sidebarSearch,
    footer: sidebarFooter,
    activeItemId: activeItem,
    navigationLabel,
    collapsed: effectiveCollapsed,
    setHoverSuspended,
    onToggleCollapse: () => {
      setIsHoverExpanded(false)
      setIsSidebarCollapsed(!isSidebarCollapsed)
    },
  }

  const headerProps = {
    mobileLogo: brand.logo,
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
    onOpenDrawer: () => setIsDrawerOpen(true),
  }

  const body = (
    <>
      {(filters || toolbarActions) && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 p-4">
          {filters && (
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              {filters}
            </div>
          )}
          {toolbarActions && (
            <div className="ml-auto flex shrink-0 items-center gap-1">
              {toolbarActions}
            </div>
          )}
        </div>
      )}
      <div
        key={contentKey}
        ref={contentRef}
        id="main-content"
        tabIndex={-1}
        className="app-shell-scroll min-h-0 min-w-0 max-w-full flex-1 overflow-auto outline-none motion-safe:animate-in motion-safe:fade-in duration-[var(--motion-route)] ease-[var(--ease-out)]"
      >
        {children}
      </div>
    </>
  )

  return (
    <TooltipProvider>
    <ScopedDarkContext.Provider value={isDark}>
      <ShellLinkContext.Provider value={linkComponent}>
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-[var(--z-toast)] focus:rounded-md focus:bg-surface focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:shadow-elev-4 focus:outline-none focus:ring-2 focus:ring-primary/40"
        >
          Skip to content
        </a>
        <div
          ref={rootRef}
          {...props}
          data-resizing={dragWidth !== null ? "" : undefined}
          className={cn(
            // overflow-clip (not hidden): clip boxes are not scroll
            // containers, so anchor jumps and scrollIntoView can only
            // scroll #main-content instead of translating the whole shell
            // (sidebar included) as browsers do with overflow:hidden.
            "app-shell @container/app-shell relative flex h-full min-h-0 w-full overflow-clip bg-(--shell-background) text-(--shell-foreground)",
            className,
          )}
          style={
            {
              "--shell-sidebar-width": `${width}px`,
              ...style,
            } as CSSProperties
          }
        >
          <DesktopSidebar
            sidebarId={sidebarId}
            isSidebarCollapsed={isSidebarCollapsed}
            isHoverExpanded={shownHoverExpanded}
            setIsHoverExpanded={setIsHoverExpanded}
            hoverEnabled={sidebarHoverExpand}
            hoverSuspended={hoverSuspended}
            expandedWidth={expandedWidth}
            width={width}
            minSidebarWidth={minSidebarWidth}
            maxSidebarWidth={maxSidebarWidth}
            defaultSidebarWidth={defaultSidebarWidth}
            sidebarProps={sidebarProps}
            onSelect={selectItem}
            onResizeStart={handleResizeStart}
            onResizeMove={handleResizeMove}
            onResizeEnd={handleResizeEnd}
            onResizeKey={handleResizeKey}
            onResetWidth={() => commitWidth(defaultSidebarWidth)}
          />

          <section
            aria-labelledby={titleId}
            inert={isDrawerOpen}
            className="flex min-h-0 min-w-0 flex-1 flex-col"
          >
            {tabs?.length ? (
              <TabsPrimitive.Root
                value={activeTab}
                onValueChange={setActiveTab}
                className="flex min-h-0 flex-1 flex-col"
              >
                <ShellHeader
                  {...headerProps}
                  tabList={
                    <ShellTabs
                      tabs={tabs}
                      activeTab={activeTab}
                      titleId={titleId}
                      pillId={tabPillId}
                    />
                  }
                />
                <TabsPrimitive.Content
                  value={activeTab}
                  className="flex min-h-0 min-w-0 max-w-full flex-1 flex-col outline-none"
                >
                  {body}
                </TabsPrimitive.Content>
              </TabsPrimitive.Root>
            ) : (
              <>
                <ShellHeader {...headerProps} />
                {body}
              </>
            )}
          </section>

          <MobileDrawer
            open={isDrawerOpen}
            drawerId={drawerId}
            navigationLabel={navigationLabel}
            sidebarProps={sidebarProps}
            onSelect={selectItemFromDrawer}
            onClose={closeDrawer}
            closeButtonRef={closeButtonRef}
          />
        </div>
      </ShellLinkContext.Provider>
    </ScopedDarkContext.Provider>
    </TooltipProvider>
  )
}
