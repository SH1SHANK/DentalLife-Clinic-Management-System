import { toast } from "sonner"

export function notifySuccess(
  message: string,
  options?: { action?: { label: string; onClick: () => void } }
) {
  return toast.success(message, {
    duration: 6000,
    action: options?.action ?? {
      label: "Dismiss",
      onClick: () => {},
    },
  })
}

export function notifyError(message: string) {
  return toast.error(message, {
    duration: Infinity,
    action: {
      label: "Dismiss",
      onClick: () => {},
    },
  })
}

/** For outcomes that completed but left recoverable cleanup behind. */
export function notifyWarning(message: string) {
  return toast.warning(message, {
    duration: 8000,
    action: {
      label: "Dismiss",
      onClick: () => {},
    },
  })
}
