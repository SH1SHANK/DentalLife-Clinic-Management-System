import type { RefObject } from "react"
import { AlertCircle, WifiOff } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/shared/ui/primitives/alert"

export interface FormErrorEntry {
  key: string
  domId: string
  message: string
}

interface PatientFormAlertsProps {
  isOnline: boolean
  errors: FormErrorEntry[]
  saveError: string | null
  summaryRef: RefObject<HTMLDivElement | null>
}

export function PatientFormAlerts({
  isOnline,
  errors,
  saveError,
  summaryRef,
}: PatientFormAlertsProps) {
  if (isOnline && errors.length === 0 && !saveError) return null

  return (
    <div className="shrink-0 flex flex-col gap-2 px-4 pt-4">
      {!isOnline && (
        <Alert variant="destructive" role="status" className="py-2">
          <WifiOff className="size-4" aria-hidden="true" />
          <AlertTitle className="text-base font-semibold">You are offline</AlertTitle>
          <AlertDescription className="text-base">
            Your typed information is safe. Check your internet connection and
            try saving again.
          </AlertDescription>
        </Alert>
      )}

      {errors.length > 0 && (
        <div
          ref={summaryRef}
          tabIndex={-1}
          role="alert"
          aria-labelledby="error-summary-title"
          className="rounded-md border border-destructive bg-[var(--color-danger-soft)] px-4 py-2.5 text-[var(--color-danger-text)] outline-none"
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span
              id="error-summary-title"
              className="inline-flex items-center gap-1.5 text-base font-semibold"
            >
              <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
              Please fix {errors.length}{" "}
              {errors.length === 1 ? "thing" : "things"}:
            </span>
            <ul className="flex flex-wrap items-center gap-x-4 gap-y-1">
              {errors.map((item) => (
                <li key={item.key}>
                  <button
                    type="button"
                    onClick={() => {
                      const target = document.getElementById(item.domId)
                      target?.focus()
                      target?.scrollIntoView({
                        behavior: "smooth",
                        block: "center",
                      })
                    }}
                    className="text-left text-base font-semibold underline cursor-pointer"
                  >
                    {item.message}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {saveError && (
        <Alert variant="destructive" className="py-2">
          <AlertCircle className="size-4" aria-hidden="true" />
          <AlertDescription className="text-base font-medium">
            {saveError}
          </AlertDescription>
        </Alert>
      )}
    </div>
  )
}
