import * as React from "react"
import { Download } from "lucide-react"
import { Button } from "@/shared/ui/primitives/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/ui/primitives/card"
import {
  canNativePrompt,
  currentPlatform,
  isInstalled,
  isInstallDismissed,
  onInstallAvailabilityChange,
  promptInstall,
} from "./install"

/**
 * Profile installation surface (Phase 11.6): capability-aware and honest.
 * - Chromium with a deferred prompt: real Install button (user gesture).
 * - iOS Safari: Add to Home Screen instructions (no fake Install button).
 * - Already installed: state shown, no control.
 * - Otherwise: browser-menu guidance, no claim that install is available.
 */
export function InstallCard() {
  const [, force] = React.useReducer((n: number) => n + 1, 0)
  React.useEffect(() => onInstallAvailabilityChange(force), [])

  const installed = isInstalled()
  const platform = currentPlatform()
  const canPrompt = canNativePrompt()
  const dismissed = isInstallDismissed()

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-heading text-base font-semibold tracking-[-0.015em] text-gray-900">Install DentalLife</CardTitle>
        <CardDescription>
          Add DentalLife to this device for full-screen use and faster
          launches. Clinic data is never stored on this device by the
          installation itself.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {installed ? (
          <p className="text-sm text-muted-foreground" role="status">
            DentalLife is installed on this device.
          </p>
        ) : canPrompt ? (
          <Button onClick={() => void promptInstall()}>
            <Download aria-hidden="true" />
            Install DentalLife
          </Button>
        ) : platform === "ios" ? (
          <p className="text-sm leading-relaxed text-muted-foreground">
            On iPhone or iPad: tap the browser&apos;s Share button, then{" "}
            <strong className="text-foreground">Add to Home Screen</strong>.
          </p>
        ) : dismissed ? (
          <p className="text-sm text-muted-foreground">
            Use your browser&apos;s install option (usually in the address bar
            or menu) any time you want to add DentalLife to this device.
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">
            Use your browser&apos;s install option (usually in the address bar
            or menu) any time you want to add DentalLife to this device.
          </p>
        )}
      </CardContent>
    </Card>
  )
}
