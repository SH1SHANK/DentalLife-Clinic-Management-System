import type { KeyboardEvent, Ref } from "react"
import { SidebarContent, type SidebarContentProps } from "@/shared/ui/shell/shell-sidebar"

/** Wraps Tab and Shift+Tab inside the drawer while main content is inert. */
function keepFocusInside(event: KeyboardEvent<HTMLElement>) {
  const focusable = [
    ...event.currentTarget.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ),
  ]
  const first = focusable[0]
  const last = focusable.at(-1)
  if (!first || !last) return
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}

export type MobileDrawerProps = {
  open: boolean
  drawerId: string
  navigationLabel: string
  sidebarProps: Omit<
    SidebarContentProps,
    "onSelect" | "collapsed" | "onToggleCollapse"
  >
  onSelect: (id: string) => void
  onClose: () => void
  closeButtonRef: Ref<HTMLButtonElement>
}

export function MobileDrawer({
  open,
  drawerId,
  navigationLabel,
  sidebarProps,
  onSelect,
  onClose,
  closeButtonRef,
}: MobileDrawerProps) {
  if (!open) return null

  return (
    <div className="animate-in fade-in duration-[var(--motion-menu)] ease-[var(--ease-out)] absolute inset-0 z-30 @2xl/app-shell:hidden">
      <div
        aria-hidden
        className="absolute inset-0 bg-black/40"
        onClick={onClose}
      />
      <div
        id={drawerId}
        role="dialog"
        aria-modal="true"
        aria-label={navigationLabel}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.stopPropagation()
            onClose()
          } else if (event.key === "Tab") {
            keepFocusInside(event)
          }
        }}
        className="animate-in slide-in-from-left duration-[var(--motion-dialog)] ease-[var(--ease-out)] absolute inset-y-0 left-0 flex w-[254px] max-w-[85%] flex-col border-r border-(--shell-border) bg-(--shell-sidebar) shadow-[0_16px_40px_rgb(0_0_0/0.35)]"
      >
        <SidebarContent
          {...sidebarProps}
          collapsed={false}
          onToggleCollapse={undefined}
          onSelect={onSelect}
          onClose={onClose}
          closeButtonRef={closeButtonRef}
        />
      </div>
    </div>
  )
}
