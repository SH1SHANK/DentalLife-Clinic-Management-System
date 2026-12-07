import { Clock3, LogOut, RefreshCw, ShieldAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Spinner } from "@/components/ui/spinner"

export type BlockedAccessReason =
  | "pending"
  | "rejected"
  | "deactivated"
  | "unauthorized"

interface AccessStatusScreenProps {
  reason: BlockedAccessReason
  userEmail?: string
  refreshing?: boolean
  onRefreshStatus?: () => void
  onSignOut: () => void
}

const STATUS_COPY: Record<
  BlockedAccessReason,
  { title: string; description: string; detail: string; isPending: boolean }
> = {
  pending: {
    title: "Awaiting Administrator Approval",
    description:
      "Your account is pending review by the DentalLife clinic administrator.",
    detail:
      "You will receive access once your request is approved. Check back later or contact the clinic administrator.",
    isPending: true,
  },
  rejected: {
    title: "Access Request Declined",
    description:
      "Your access request for DentalLife Clinic Management System was not approved.",
    detail:
      "If you believe this was an error, please contact the clinic administrator directly.",
    isPending: false,
  },
  deactivated: {
    title: "Account Deactivated",
    description:
      "Your staff account has been deactivated by the clinic administrator.",
    detail:
      "You no longer have access to clinic records or scheduling. Contact the clinic administrator if your access should be restored.",
    isPending: false,
  },
  unauthorized: {
    title: "Clinic Access Required",
    description:
      "This account does not have an active DentalLife clinic membership.",
    detail:
      "Sign out and submit an access request, or contact the clinic administrator.",
    isPending: false,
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
    <div className="flex min-h-dvh flex-col items-center justify-center bg-background p-4">
      <div className="mb-6 flex items-center gap-2.5">
        <img
          src="/brand%20assets/logo-no-bg.webp"
          alt="DentalLife"
          width={32}
          height={32}
          className="size-8 shrink-0 rounded-md object-contain"
        />
        <span className="font-heading text-xl font-bold tracking-[-0.02em] text-foreground">
          DentalLife
        </span>
      </div>

      <Card className="w-full max-w-md">
        <CardHeader>
          <div className="flex items-start gap-3">
            <span
              className={
                copy.isPending
                  ? "flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"
                  : "flex size-10 shrink-0 items-center justify-center rounded-lg bg-destructive/10 text-destructive"
              }
            >
              {copy.isPending ? (
                <Clock3 aria-hidden="true" className="size-5" />
              ) : (
                <ShieldAlert aria-hidden="true" className="size-5" />
              )}
            </span>
            <div>
              <CardTitle>{copy.title}</CardTitle>
              <CardDescription className="mt-1">
                {copy.description}
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm leading-relaxed text-muted-foreground">
            {copy.detail}
          </p>
          {userEmail && (
            <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
              Signed in as{" "}
              <span className="font-medium text-foreground">{userEmail}</span>
            </p>
          )}
          <div className="flex flex-col gap-2 sm:flex-row">
            {reason === "pending" && onRefreshStatus && (
              <Button
                type="button"
                className="flex-1"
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
        </CardContent>
      </Card>
    </div>
  )
}
