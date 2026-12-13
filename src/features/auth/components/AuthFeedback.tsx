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
          className="mb-4 animate-in fade-in duration-150"
        >
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      )}

      {infoMessage && (
        <Alert className="mb-4 border-(--color-success)/25 bg-(--color-success-soft)/70 text-(--color-success-text) animate-in fade-in duration-150">
          <CheckCircle2 aria-hidden="true" />
          <AlertDescription className="text-(--color-success-text)">
            {infoMessage}
          </AlertDescription>
        </Alert>
      )}
    </>
  )
}
