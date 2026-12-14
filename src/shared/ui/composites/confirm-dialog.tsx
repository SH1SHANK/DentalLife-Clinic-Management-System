import * as AlertDialogPrimitive from "@radix-ui/react-alert-dialog"
import { useContext, type ReactNode } from "react"
import { cn } from "@/shared/lib/utils"
import { Button } from "@/shared/ui/primitives/button"
import { ScopedDarkContext } from "@/shared/ui/lib/layer-surface"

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
  /** Optional extra content (e.g. role choice) between description and actions. */
  children?: ReactNode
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
  children,
}: ConfirmDialogProps) {
  const isDark = useContext(ScopedDarkContext)

  return (
    <AlertDialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialogPrimitive.Portal>
        <AlertDialogPrimitive.Overlay
          className={cn(
            "fixed inset-0 z-50 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 duration-[var(--motion-dialog)] ease-[var(--ease-out)] data-[state=closed]:duration-[var(--motion-dialog-exit)] data-[state=closed]:ease-[var(--ease-exit)]",
            "bg-black/45",
          )}
        />
        <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center p-4 max-sm:items-end max-sm:p-0">
          <AlertDialogPrimitive.Content
            className={cn(
              "app-shell-layer pointer-events-auto flex w-full max-w-sm flex-col gap-5 rounded-lg border border-(--shell-border) bg-card p-5 text-foreground shadow-(--shadow-elev-5) outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 duration-[var(--motion-dialog)] ease-[var(--ease-out)] data-[state=closed]:duration-[var(--motion-dialog-exit)] data-[state=closed]:ease-[var(--ease-exit)] max-sm:w-full max-sm:max-w-full max-sm:rounded-b-none max-sm:rounded-t-2xl max-sm:pb-[max(1.25rem,env(safe-area-inset-bottom))] data-[state=open]:slide-in-from-bottom-4",
              isDark && "dark",
            )}
          >
            <div className="flex flex-col gap-2">
              <AlertDialogPrimitive.Title className="font-heading text-base font-semibold tracking-[-0.015em] text-foreground">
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
            {children}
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
          </AlertDialogPrimitive.Content>
        </div>
      </AlertDialogPrimitive.Portal>
    </AlertDialogPrimitive.Root>
  )
}
