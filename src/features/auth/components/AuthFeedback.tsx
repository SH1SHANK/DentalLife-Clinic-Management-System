import { AlertCircle, CheckCircle2 } from "lucide-react"
import { Alert, AlertDescription } from "@/shared/ui/primitives/alert"

export function AuthFeedback({
  formError,
  infoMessage,
}: {
  formError: string | null
  infoMessage?: string | null
}) {
  return (
    <>
      {formError && (
        <Alert
          variant="destructive"
          className="mb-5 animate-in fade-in duration-150"
        >
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      )}

      {infoMessage && (
        <Alert className="mb-5 border-success bg-success-soft text-success-text animate-in fade-in duration-150">
          <CheckCircle2 aria-hidden="true" />
          <AlertDescription className="text-success-text">
            {infoMessage}
          </AlertDescription>
        </Alert>
      )}
    </>
  )
}
