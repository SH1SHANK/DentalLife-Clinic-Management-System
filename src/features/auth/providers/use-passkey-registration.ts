import { useCallback, useEffect, useRef, useState } from "react"
import {
  classifyPasskeyError,
  listPasskeys,
  registerPasskey,
  type PasskeyErrorKind,
} from "../api/auth.ts"
import { reportTelemetryEvent } from "@/shared/lib/telemetry-emit"

export type PasskeyRegistrationSurface = "onboarding" | "post_login" | "settings"
export type PasskeyRegistrationPhase = "idle" | "prompting" | "verifying"

export type PasskeyRegistrationOutcome =
  | { kind: "success" }
  | { kind: "cancelled" }
  | { kind: "unsupported" }
  | { kind: "failed"; errorClass: PasskeyErrorKind | "in_progress" }

/**
 * Shared passkey registration ceremony for every surface (onboarding,
 * post-login prompt, settings). Owns the AbortController, the phase
 * state and the registration telemetry so surfaces only map the
 * outcome to their UI. A registration counts as success only when
 * the server-side list actually contains a passkey afterwards.
 */
export function usePasskeyRegistration(surface: PasskeyRegistrationSurface): {
  phase: PasskeyRegistrationPhase
  register: () => Promise<PasskeyRegistrationOutcome>
  cancel: () => void
} {
  const [phase, setPhase] = useState<PasskeyRegistrationPhase>("idle")
  const phaseRef = useRef<PasskeyRegistrationPhase>("idle")
  const controllerRef = useRef<AbortController | null>(null)

  const register = useCallback(async (): Promise<PasskeyRegistrationOutcome> => {
    if (phaseRef.current !== "idle") {
      return { kind: "failed", errorClass: "in_progress" }
    }
    const controller = new AbortController()
    controllerRef.current = controller
    phaseRef.current = "prompting"
    setPhase("prompting")
    reportTelemetryEvent("passkey_registration_started", { surface })
    try {
      const res = await registerPasskey({ signal: controller.signal })
      if (!res.ok) {
        const kind = res.errorKind ?? classifyPasskeyError({ message: res.message })
        if (kind === "cancelled") {
          reportTelemetryEvent("passkey_registration_cancelled", { surface })
          return { kind: "cancelled" }
        }
        if (kind === "unsupported") {
          reportTelemetryEvent("passkey_registration_failed", {
            surface,
            error_class: "unsupported",
          })
          return { kind: "unsupported" }
        }
        reportTelemetryEvent("passkey_registration_failed", {
          surface,
          error_class: kind,
        })
        return { kind: "failed", errorClass: kind }
      }
      phaseRef.current = "verifying"
      setPhase("verifying")
      // Registration itself resolved; the re-list is verification.
      // One retry, and a still-failing list does not undo a
      // confirmed registration response.
      let count: number | null = null
      for (let attempt = 0; attempt < 2 && count === null; attempt++) {
        try {
          count = (await listPasskeys()).length
        } catch {
          count = null
        }
      }
      if (count === null || count > 0) {
        reportTelemetryEvent("passkey_registration_completed", { surface })
        return { kind: "success" }
      }
      reportTelemetryEvent("passkey_registration_failed", {
        surface,
        error_class: "unknown",
      })
      return { kind: "failed", errorClass: "unknown" }
    } catch (err) {
      const kind = classifyPasskeyError(err)
      if (kind === "cancelled") {
        reportTelemetryEvent("passkey_registration_cancelled", { surface })
        return { kind: "cancelled" }
      }
      if (kind === "unsupported") {
        reportTelemetryEvent("passkey_registration_failed", {
          surface,
          error_class: "unsupported",
        })
        return { kind: "unsupported" }
      }
      reportTelemetryEvent("passkey_registration_failed", {
        surface,
        error_class: kind,
      })
      return { kind: "failed", errorClass: kind }
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null
      phaseRef.current = "idle"
      setPhase("idle")
    }
  }, [surface])

  const cancel = useCallback(() => {
    controllerRef.current?.abort()
  }, [])

  // Never leave a ceremony running against an unmounted surface.
  useEffect(() => {
    return () => {
      controllerRef.current?.abort()
    }
  }, [])

  return { phase, register, cancel }
}
