import { AlertCircle, WifiOff } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/shared/ui/primitives/alert"

export interface FormErrorEntry {
  key: string
  domId: string
  message: string
}

interface PatientFormAlertsProps {
  isOnline: boolean
  saveError: string | null
}

/**
 * Application-level alerts only (offline, failed save). Ordinary field
 * validation is shown at field level and summarized quietly in the
 * section navigator + sticky footer — never as a page banner.
 */
export function PatientFormAlerts({ isOnline, saveError }: PatientFormAlertsProps) {
  if (isOnline && !saveError) return null

  return (
    <div className="shrink-0 px-4 pt-4 sm:px-6">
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

      {saveError && (
        <Alert variant="destructive" className="mt-2 py-2">
          <AlertCircle className="size-4" aria-hidden="true" />
          <AlertDescription className="text-base font-medium">
            {saveError}
          </AlertDescription>
        </Alert>
      )}
    </div>
  )
}
