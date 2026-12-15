import { useEffect, useState } from "react"
import { useWorkspacePreferences } from "@/shared/lib/preferences"
import { useSpringValue } from "@/shared/lib/spring"
import { cn } from "@/shared/lib/utils"

export type PasskeyIllustrationState = "idle" | "prompting" | "success"

/**
 * Decorative passkey illustration: a phone whose screen carries concentric
 * fingerprint arcs around a key-circle core, with a small key badge at the
 * corner that becomes a drawn checkmark on success. The one authored focal
 * sequence (ux-motion): a gentle settle-in on mount, a spring-driven pulse
 * ring only while the device prompt is open, and the success check draw.
 * Reduced motion snaps every spring via useSpringValue (and stops the pulse
 * loop), so state feedback stays legible without spatial movement. All
 * fills/strokes are design tokens (CSS vars) — no hard-coded colour.
 */
export function PasskeyIllustration({
  state,
  className,
}: {
  state: PasskeyIllustrationState
  className?: string
}) {
  const prefs = useWorkspacePreferences()
  const [osReduced, setOsReduced] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  )
  useEffect(() => {
    if (typeof window === "undefined") return
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)")
    const onChange = (event: MediaQueryListEvent) => setOsReduced(event.matches)
    mq.addEventListener?.("change", onChange)
    return () => mq.removeEventListener?.("change", onChange)
  }, [])
  const reduced = prefs.motion === "reduced" || (prefs.motion === "system" && osReduced)

  const [enter, setEnter] = useSpringValue(0.92, "soft")
  const [pulse, setPulse] = useSpringValue(0, "fade")
  const [draw, setDraw] = useSpringValue(0, "pop")

  useEffect(() => {
    setEnter(1)
  }, [setEnter])

  useEffect(() => {
    if (state !== "prompting") {
      setPulse(0)
      return
    }
    if (reduced) {
      setPulse(0.45)
      return
    }
    let high = true
    setPulse(0.55)
    const timer = window.setInterval(() => {
      high = !high
      setPulse(high ? 0.55 : 0.18)
    }, 850)
    return () => window.clearInterval(timer)
  }, [state, reduced, setPulse])

  useEffect(() => {
    setDraw(state === "success" ? 1 : 0)
  }, [state, setDraw])

  const isSuccess = state === "success"

  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 240 190"
      fill="none"
      className={cn("h-40 w-auto max-w-full shrink-0", className)}
      style={{
        transform: `scale(${0.94 + 0.06 * enter})`,
        opacity: enter,
        transformOrigin: "120px 95px",
      }}
    >
      {/* Soft layered backdrop shapes (tokens only) */}
      <circle cx="120" cy="92" r="80" style={{ fill: "var(--color-primary-soft)", opacity: 0.65 }} />
      <circle cx="178" cy="46" r="26" style={{ fill: "var(--color-success-soft)", opacity: 0.8 }} />
      <circle cx="56" cy="58" r="5" style={{ fill: "var(--color-primary)", opacity: 0.3 }} />
      <circle
        cx="54"
        cy="142"
        r="18"
        style={{ stroke: "var(--color-primary)", opacity: 0.25 }}
        strokeWidth="1.5"
      />
      <ellipse cx="120" cy="158" rx="56" ry="8" style={{ fill: "var(--color-primary)", opacity: 0.12 }} />

      {/* Device */}
      <rect
        x="88"
        y="16"
        width="64"
        height="128"
        rx="16"
        style={{ fill: "var(--color-surface)", stroke: "var(--color-primary)" }}
        strokeWidth="2.5"
      />
      <rect x="96" y="30" width="48" height="94" rx="10" style={{ fill: "var(--color-primary-soft)" }} />
      <rect x="112" y="22.5" width="16" height="3" rx="1.5" style={{ fill: "var(--color-primary)", opacity: 0.45 }} />
      <rect x="110" y="132" width="20" height="3.5" rx="1.75" style={{ fill: "var(--color-primary)", opacity: 0.45 }} />

      {/* Pulse ring — spring-driven opacity, only while prompting */}
      <circle
        cx="120"
        cy="78"
        r="34"
        strokeWidth="2"
        strokeDasharray="3 7"
        strokeLinecap="round"
        style={{
          stroke: "var(--color-primary)",
          opacity: state === "prompting" ? pulse : 0,
        }}
      />

      {/* Fingerprint arcs settling into the screen, key circle at the core */}
      <g
        strokeWidth="2.5"
        strokeLinecap="round"
        style={{ stroke: "var(--color-primary)" }}
      >
        <path d="M103 84c0-11 8-19 17-19s17 8 17 19c0 5-1 10-3 14" />
        <path d="M110 85c0-7 4-12 10-12s10 5 10 12c0 4-1 7-2 10" />
        <path d="M116 86c0-4 1-6 4-6s4 2 4 6c0 2 0 4-1 6" />
        <path d="M106 93c1 4 3 7 5 9" />
        <path d="M134 93c-1 4-3 7-5 9" />
      </g>
      <circle cx="120" cy="84" r="3.2" style={{ fill: "var(--color-primary)" }} />

      {/* Corner badge: key glyph idle/prompting, drawn check on success */}
      <circle
        cx="154"
        cy="128"
        r="16"
        strokeWidth="2"
        style={{
          fill: isSuccess ? "var(--color-success-soft)" : "var(--color-primary-soft)",
          stroke: isSuccess ? "var(--color-success)" : "var(--color-primary)",
        }}
      />
      {isSuccess ? (
        <path
          d="M147 128.5l5 5 9-10"
          pathLength={1}
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{
            stroke: "var(--color-success-text)",
            strokeDasharray: 1,
            strokeDashoffset: Math.max(0, 1 - draw),
          }}
        />
      ) : (
        <g strokeWidth="2.5" strokeLinecap="round" style={{ stroke: "var(--color-primary)" }}>
          <circle cx="154" cy="124" r="3.5" style={{ fill: "var(--color-primary)", stroke: "none" }} />
          <path d="M154 127.5v6" />
          <path d="M154 131h4.5" />
        </g>
      )}
    </svg>
  )
}
