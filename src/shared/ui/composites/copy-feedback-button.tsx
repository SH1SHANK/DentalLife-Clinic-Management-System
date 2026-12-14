import * as React from "react"
import { Check, Copy } from "lucide-react"
import { Button, type ButtonProps } from "@/shared/ui/primitives/button"
import { cn } from "@/shared/lib/utils"

interface CopyFeedbackButtonProps extends Omit<ButtonProps, "onClick"> {
  label: string
  copiedLabel?: string
  /** Performs the copy; resolve truthy/false-y for success feedback. */
  onCopy: () => Promise<boolean> | boolean
}

/**
 * Copy button with animated confirmation (Experience Polish): icon and
 * label crossfade to a spring-popped check for two seconds. Owns its
 * timer with unmount cleanup. The caller keeps ownership of clipboard
 * writes, toasts, and side effects.
 */
export function CopyFeedbackButton({
  label,
  copiedLabel = "Copied",
  onCopy,
  className,
  disabled,
  ...props
}: CopyFeedbackButtonProps) {
  const [copied, setCopied] = React.useState(false)
  const timerRef = React.useRef<number | undefined>(undefined)

  React.useEffect(() => () => window.clearTimeout(timerRef.current), [])

  async function handleClick() {
    let ok = false
    try {
      ok = await onCopy()
    } catch {
      ok = false
    }
    if (!ok) return
    setCopied(true)
    window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => setCopied(false), 2000)
  }

  return (
    <Button
      type="button"
      disabled={disabled}
      className={className}
      onClick={() => void handleClick()}
      {...props}
    >
      <span
        key={copied ? "check" : "copy"}
        className={cn(
          "animate-in inline-flex items-center gap-1.5 zoom-in-50 fade-in duration-200 motion-reduce:animate-none",
        )}
      >
        {copied ? (
          <Check data-icon="inline-start" aria-hidden="true" />
        ) : (
          <Copy data-icon="inline-start" aria-hidden="true" />
        )}
        {copied ? copiedLabel : label}
      </span>
    </Button>
  )
}
