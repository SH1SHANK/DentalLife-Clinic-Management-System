import * as AlertDialogPrimitive from "@radix-ui/react-alert-dialog"
import { useContext, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from "react"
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
  /**
   * May return a promise: while it is pending both actions disable and
   * the confirm button shows its spinner, and the dialog stays open
   * until it settles. A rejected promise keeps the dialog open for
   * retry/cancel — the caller owns reporting the failure.
   */
  onConfirm: () => void | Promise<void>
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
  const cancelButtonRef = useRef<HTMLButtonElement>(null)
  const confirmButtonRef = useRef<HTMLButtonElement>(null)
  const [pending, setPending] = useState(false)
  const pendingRef = useRef(false)

  async function handleConfirm(event: ReactMouseEvent<HTMLButtonElement>) {
    if (pendingRef.current) {
      event.preventDefault()
      return
    }
    // Set synchronously before invoking a possibly-async handler so a
    // second click in the same tick cannot double-submit.
    pendingRef.current = true
    const result: unknown = onConfirm()
    const isAsync =
      typeof result === "object" &&
      result !== null &&
      "then" in result &&
      typeof (result as { then: unknown }).then === "function"
    if (!isAsync) {
      pendingRef.current = false
      return
    }
    // Radix AlertDialog.Action closes on click unless prevented; hold the
    // dialog open while the async confirm runs, then close as it would
    // have on click. preventDefault must happen before the first await.
    event.preventDefault()
    setPending(true)
    try {
      await (result as PromiseLike<void>)
      onOpenChange(false)
    } catch {
      // Caller owns error reporting; keep the dialog open for retry/cancel.
    } finally {
      pendingRef.current = false
      setPending(false)
    }
  }

  return (
    <AlertDialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialogPrimitive.Portal>
        <AlertDialogPrimitive.Overlay
          className={cn(
            // Above Dialog (--z-dropdown) and Popover (--z-popover): confirms
            // routinely open on top of an underlying dialog.
            "fixed inset-0 z-[calc(var(--z-popover)+10)] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 duration-[var(--motion-dialog)] ease-[var(--ease-out)] data-[state=closed]:duration-[var(--motion-dialog-exit)] data-[state=closed]:ease-[var(--ease-exit)]",
            "bg-black/45",
          )}
        />
        <div className="pointer-events-none fixed inset-0 z-[calc(var(--z-popover)+10)] grid place-items-center p-4 max-sm:items-end max-sm:p-0">
          <AlertDialogPrimitive.Content
            onEscapeKeyDown={(event) => {
              if (pending) event.preventDefault()
            }}
            onOpenAutoFocus={(event) => {
              // Destructive (or disabled-confirm) dialogs start on the
              // safe action; others keep Radix's default first-focusable
              // behaviour so dialog children (e.g. role choices) are not
              // skipped. Focus return on close stays Radix-owned.
              if (tone === "danger" || confirmDisabled || pending) {
                event.preventDefault()
                cancelButtonRef.current?.focus()
              }
            }}
            className={cn(
              "app-shell-layer pointer-events-auto flex w-full max-w-md flex-col gap-5 rounded-2xl border border-(--shell-border) bg-card p-5 text-foreground shadow-(--shadow-elev-5) outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 duration-[var(--motion-dialog)] ease-[var(--ease-out)] data-[state=closed]:duration-[var(--motion-dialog-exit)] data-[state=closed]:ease-[var(--ease-exit)] max-sm:w-full max-sm:max-w-full max-sm:rounded-b-none max-sm:rounded-t-2xl max-sm:pb-[max(1.25rem,env(safe-area-inset-bottom))] data-[state=open]:slide-in-from-bottom-4",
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
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <AlertDialogPrimitive.Cancel asChild>
                <Button
                  ref={cancelButtonRef}
                  variant="secondary"
                  size="md"
                  className="h-auto min-h-10 flex-1 px-4 whitespace-normal leading-snug sm:flex-none"
                  disabled={pending}
                >
                  {cancelLabel}
                </Button>
              </AlertDialogPrimitive.Cancel>
              <AlertDialogPrimitive.Action asChild>
                <Button
                  ref={confirmButtonRef}
                  variant={tone === "danger" ? "danger" : "primary"}
                  size="md"
                  className="h-auto min-h-10 flex-1 px-4 whitespace-normal leading-snug sm:flex-none"
                  disabled={confirmDisabled || pending}
                  loading={pending}
                  onClick={handleConfirm}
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
