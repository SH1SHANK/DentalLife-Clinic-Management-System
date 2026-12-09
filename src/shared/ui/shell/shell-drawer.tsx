import type { KeyboardEvent, Ref } from "react"
import { AnimatePresence, motion, useReducedMotion } from "motion/react"
import { EASE_OUT } from "@/shared/ui/shell/shell-context"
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
  const reduceMotion = Boolean(useReducedMotion())

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="drawer"
          className="absolute inset-0 z-30 @2xl/app-shell:hidden"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{
            duration: reduceMotion ? 0 : 0.2,
            ease: EASE_OUT,
          }}
        >
          <div
            aria-hidden
            className="absolute inset-0 bg-black/40"
            onClick={onClose}
          />
          <motion.div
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
            className="absolute inset-y-0 left-0 flex w-[254px] max-w-[85%] flex-col border-r border-(--shell-border) bg-(--shell-sidebar) shadow-[0_16px_40px_rgb(0_0_0/0.35)]"
            initial={{ x: reduceMotion ? 0 : "-100%" }}
            animate={{ x: 0 }}
            exit={{ x: reduceMotion ? 0 : "-100%" }}
            transition={{
              duration: reduceMotion ? 0 : 0.28,
              ease: EASE_OUT,
            }}
          >
            <SidebarContent
              {...sidebarProps}
              collapsed={false}
              onToggleCollapse={undefined}
              onSelect={onSelect}
              onClose={onClose}
              closeButtonRef={closeButtonRef}
            />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
