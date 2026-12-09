import * as AlertDialogPrimitive from "@radix-ui/react-alert-dialog"
import { AnimatePresence, motion, useReducedMotion } from "motion/react"
import { useContext, type ReactNode } from "react"
import { cn } from "@/shared/lib/utils"
import { Button } from "@/shared/ui/primitives/button"
import { EASE_OUT, LAYER_SPRING, ScopedDarkContext } from "@/shared/ui/lib/layer-surface"

export type ConfirmDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  description?: ReactNode
  confirmLabel?: ReactNode
  confirmDisabled?: boolean
  cancelLabel?: ReactNode
  /** "danger" paints the confirm button red for destructive actions. */
  tone?: "default" | "danger"
  onConfirm: () => void
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "Confirm",
  confirmDisabled = false,
  cancelLabel = "Cancel",
  tone = "default",
  onConfirm,
}: ConfirmDialogProps) {
  const isDark = useContext(ScopedDarkContext)
  const reduceMotion = Boolean(useReducedMotion())

  return (
    <AlertDialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <AnimatePresence>
        {open && (
          <AlertDialogPrimitive.Portal forceMount>
            <AlertDialogPrimitive.Overlay forceMount asChild>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{
                  duration: reduceMotion ? 0 : 0.18,
                  ease: EASE_OUT,
                }}
                className={cn(
                  "fixed inset-0 z-50",
                  isDark ? "bg-black/55" : "bg-[rgb(39_45_53/0.35)]",
                )}
              />
            </AlertDialogPrimitive.Overlay>
            <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center p-4">
              <AlertDialogPrimitive.Content forceMount asChild>
                <motion.div
                  initial={
                    reduceMotion
                      ? { opacity: 0 }
                      : { opacity: 0, scale: 0.94, y: 6, filter: "blur(6px)" }
                  }
                  animate={{
                    opacity: 1,
                    scale: 1,
                    y: 0,
                    filter: "blur(0px)",
                    transition: reduceMotion
                      ? { duration: 0 }
                      : {
                          ...LAYER_SPRING,
                          opacity: { duration: 0.16, ease: EASE_OUT },
                          filter: { duration: 0.2, ease: EASE_OUT },
                        },
                  }}
                  exit={
                    reduceMotion
                      ? { opacity: 0, transition: { duration: 0 } }
                      : {
                          opacity: 0,
                          scale: 0.97,
                          y: 4,
                          filter: "blur(4px)",
                          transition: { duration: 0.14, ease: EASE_OUT },
                        }
                  }
                  className={cn(
                    "app-shell-layer pointer-events-auto flex w-full max-w-sm flex-col gap-5 rounded-lg border border-(--shell-border) bg-card p-5 text-foreground shadow-(--shell-menu-shadow) outline-none",
                    isDark && "dark",
                  )}
                >
                  <div className="flex flex-col gap-2">
                    <AlertDialogPrimitive.Title className="editorial-heading text-base">
                      {title}
                    </AlertDialogPrimitive.Title>
                    {description ? (
                      <AlertDialogPrimitive.Description className="text-sm leading-relaxed text-muted-foreground">
                        {description}
                      </AlertDialogPrimitive.Description>
                    ) : (
                      <AlertDialogPrimitive.Description className="sr-only">
                        {title}
                      </AlertDialogPrimitive.Description>
                    )}
                  </div>
                  <div className="flex justify-end gap-2">
                    <AlertDialogPrimitive.Cancel asChild>
                      <Button variant="secondary" size="md" className="h-9 px-3">
                        {cancelLabel}
                      </Button>
                    </AlertDialogPrimitive.Cancel>
                    <AlertDialogPrimitive.Action asChild>
                      <Button
                        variant={tone === "danger" ? "danger" : "primary"}
                        size="md"
                        className="h-9 px-4"
                        disabled={confirmDisabled}
                        onClick={onConfirm}
                      >
                        {confirmLabel}
                      </Button>
                    </AlertDialogPrimitive.Action>
                  </div>
                </motion.div>
              </AlertDialogPrimitive.Content>
            </div>
          </AlertDialogPrimitive.Portal>
        )}
      </AnimatePresence>
    </AlertDialogPrimitive.Root>
  )
}
