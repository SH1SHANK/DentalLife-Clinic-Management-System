import { LogOut, RefreshCw } from "lucide-react"
import { Button } from "@/shared/ui/primitives/button"
import { Spinner } from "@/shared/ui/primitives/spinner"
import { AuthShell } from "./AuthShell"
import type { BlockedAccessReason } from "../api/types.ts"

interface AccessStatusScreenProps {
  reason: BlockedAccessReason
  userEmail?: string
  refreshing?: boolean
  onRefreshStatus?: () => void
  onSignOut: () => void
}

const STATUS_COPY: Record<
  BlockedAccessReason,
  { title: string; description: string; detail: string; kicker: string }
> = {
  pending: {
    title: "Awaiting administrator approval",
    description:
      "Your account is pending review by the DentalLife clinic administrator.",
    detail:
      "You will receive access once your request is approved. Check back later, or contact the clinic administrator.",
    kicker: "Awaiting review",
  },
  rejected: {
    title: "Access request declined",
    description:
      "Your access request for DentalLife Clinic Management System was not approved.",
    detail:
      "If you believe this was an error, please contact the clinic administrator directly.",
    kicker: "Clinic access",
  },
  deactivated: {
    title: "Account deactivated",
    description:
      "Your staff account has been deactivated by the clinic administrator.",
    detail:
      "You no longer have access to clinic records or scheduling. Contact the clinic administrator if your access should be restored.",
    kicker: "Clinic access",
  },
  unauthorized: {
    title: "Clinic access required",
    description:
      "This account does not have an active DentalLife clinic membership.",
    detail:
      "Sign out and submit an access request, or contact the clinic administrator. If your access was just granted, check again below.",
    kicker: "Clinic access",
  },
  unavailable: {
    title: "We couldn't verify your access",
    description:
      "The clinic server is unavailable, so we can't confirm your membership right now.",
    detail:
      "Nothing is wrong with your account that we know of — this is a connection problem. Check your connection, then try again.",
    kicker: "Connection problem",
  },
  verification_failed: {
    title: "We couldn't verify your access",
    description:
      "Your authorization check didn't complete, so the workspace stays closed until it can be verified.",
    detail:
      "Try again in a moment. If this keeps happening, contact the clinic administrator.",
    kicker: "Verification problem",
  },
}

export function AccessStatusScreen({
  reason,
  userEmail,
  refreshing = false,
  onRefreshStatus,
  onSignOut,
}: AccessStatusScreenProps) {
  const copy = STATUS_COPY[reason]

  return (
    <AuthShell title={copy.title} subtitle={copy.description} kicker={copy.kicker}>
      <div className="space-y-4">
        <p className="text-sm leading-relaxed text-muted-foreground">
          {copy.detail}
        </p>
        {userEmail && (
          <p className="border-y border-border py-2 text-xs text-muted-foreground">
            Signed in as{" "}
            <span className="font-medium text-foreground">{userEmail}</span>
          </p>
        )}
        <div className="flex flex-col gap-2 sm:flex-row">
          {onRefreshStatus && (
            <Button
              type="button"
              className="flex-1"
              loading={refreshing}
              disabled={refreshing}
              onClick={onRefreshStatus}
            >
              {refreshing ? (
                <>
                  <Spinner data-icon="inline-start" aria-hidden="true" />
                  <span>Checking…</span>
                </>
              ) : (
                <>
                  <RefreshCw aria-hidden="true" />
                  <span>Check status</span>
                </>
              )}
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            className="flex-1"
            onClick={onSignOut}
          >
            <LogOut aria-hidden="true" />
            Sign out
          </Button>
        </div>
      </div>
    </AuthShell>
  )
}
