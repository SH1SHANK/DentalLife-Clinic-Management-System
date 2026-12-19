import * as React from "react"
import type { ErrorKind } from "@/shared/lib/error-kind"
import { useWorkspacePreferences } from "@/shared/lib/preferences"
import { cn } from "@/shared/lib/utils"

/** Flaticon animated-icon asset base name per error kind (public/animated-icons/). */
export const ERROR_ICON_ASSETS: Record<ErrorKind, string> = {
  invalid_request: "error",
  unauthorized: "session",
  forbidden: "locked",
  not_found: "not-found",
  conflict: "error",
  rate_limited: "timer",
  server: "server",
  unavailable: "network",
  network: "network",
  offline: "offline",
  session_expired: "session",
  failed_import: "error",
  render: "error",
}

function useIconReducedMotion(): boolean {
  const prefs = useWorkspacePreferences()
  const [osReduced, setOsReduced] = React.useState<boolean>(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false,
  )
  React.useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)")
    const onChange = () => setOsReduced(mq.matches)
    mq.addEventListener("change", onChange)
    return () => mq.removeEventListener("change", onChange)
  }, [])
  return prefs.motion === "reduced" || (prefs.motion === "system" && osReduced)
}

/**
 * Flaticon animated WebP (`public/animated-icons/<name>.webp`) with
 * its `-static` twin under reduced motion. `fallback` renders when
 * the asset fails to load (callers pass the SVG scene). Decorative:
 * `alt=""` always — the adjacent heading carries the meaning.
 */
export function AnimatedIconImage({
  name,
  className,
  fallback,
}: {
  name: string
  className?: string
  fallback?: React.ReactNode
}) {
  const reduced = useIconReducedMotion()
  const [failed, setFailed] = React.useState(false)
  if (failed && fallback) return <>{fallback}</>
  return (
    <img
      src={`/animated-icons/${name}${reduced ? "-static" : ""}.webp`}
      alt=""
      aria-hidden="true"
      draggable={false}
      decoding="async"
      onError={() => setFailed(true)}
      className={className}
    />
  )
}

/**
 * Original animated SVG scenes for the error family (64×64, stroke
 * based, `currentColor`). Motion is pure CSS (`.err-*` loops in
 * index.css, gated to `prefers-reduced-motion: no-preference`, so
 * reduced-motion users get the static scene). No external icon
 * assets: the app CSP `img-src` only allows self/Supabase/R2, and
 * third-party icon CDNs would also carry attribution obligations —
 * these are drawn for DentalLife instead.
 */

function gearTeeth(): React.ReactNode {
  return Array.from({ length: 8 }, (_, i) => (
    <rect
      key={i}
      x="29"
      y="3"
      width="6"
      height="12"
      rx="2.5"
      fill="currentColor"
      stroke="none"
      transform={`rotate(${i * 45} 32 32)`}
    />
  ))
}

/** Standalone gear used by the maintenance hero. */
export function AnimatedGear({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <g className="err-spin-slow">
        {gearTeeth()}
        <circle cx="32" cy="32" r="16" fill="none" stroke="currentColor" strokeWidth="8" />
        <circle cx="32" cy="32" r="3.2" fill="currentColor" stroke="none" />
      </g>
    </svg>
  )
}

function CompassScene() {
  return (
    <>
      <circle cx="32" cy="32" r="24" strokeOpacity="0.4" />
      <path d="M32 10 v4 M32 50 v4 M10 32 h4 M50 32 h4" strokeOpacity="0.4" />
      <g className="err-wobble">
        <polygon points="32,16 37,32 32,32" fill="currentColor" stroke="none" />
        <polygon points="32,48 27,32 32,32" fill="currentColor" stroke="none" opacity="0.35" />
      </g>
      <circle cx="32" cy="32" r="2.6" fill="currentColor" stroke="none" />
      <path
        d="M11 53 Q 22 59 31 53"
        strokeDasharray="0.5 5"
        strokeWidth="3.5"
        opacity="0.55"
      />
    </>
  )
}

function GearScene() {
  return (
    <>
      <g className="err-spin-slow">
        {gearTeeth()}
        <circle cx="32" cy="32" r="16" fill="none" strokeWidth="7" />
      </g>
      <circle cx="32" cy="32" r="3" fill="currentColor" stroke="none" />
    </>
  )
}

function BrokenImageScene() {
  return (
    <>
      <rect x="13" y="17" width="38" height="30" rx="4" />
      <circle cx="24" cy="27" r="2.8" fill="currentColor" stroke="none" />
      <path d="M13 41 L26 30 L35 38 L41 33 L51 41" strokeOpacity="0.75" />
      <path d="M35 17 L30 28 L38 35 L33 47" strokeOpacity="0.9" />
    </>
  )
}

function PackageScene() {
  return (
    <>
      <g className="err-bounce-soft">
        <path d="M32 4 V15 M26.5 10.5 L32 16 L37.5 10.5" />
      </g>
      <path d="M32 20 L52 30 V49 L32 59 L12 49 V30 Z" />
      <path d="M12 30 L32 40 L52 30" strokeOpacity="0.6" />
      <path d="M32 40 V59" strokeOpacity="0.6" />
    </>
  )
}

function WifiOffScene() {
  return (
    <>
      <path
        className="err-arc-pulse"
        d="M15 36 a25 25 0 0 1 34 0"
      />
      <path
        className="err-arc-pulse"
        style={{ animationDelay: "0.35s" }}
        d="M21.5 43 a16.5 16.5 0 0 1 21 0"
        strokeOpacity="0.8"
      />
      <circle cx="32" cy="50" r="2.8" fill="currentColor" stroke="none" />
      <path d="M14 12 L50 54" strokeWidth="4" strokeOpacity="0.85" />
    </>
  )
}

function ShieldLockScene() {
  return (
    <>
      <path d="M32 7 L51 13.5 V30 C51 45 42.5 53.5 32 58 C21.5 53.5 13 45 13 30 V13.5 Z" />
      <rect x="24.5" y="31" width="15" height="13" rx="3" />
      <path d="M28 31 v-3 a4 4 0 0 1 8 0 v3" />
      <circle cx="32" cy="37.5" r="1.9" fill="currentColor" stroke="none" />
    </>
  )
}

function LoginDoorScene() {
  return (
    <>
      <path d="M17 9 H47 V55 H17" strokeOpacity="0.55" />
      <circle cx="23" cy="32" r="1.8" fill="currentColor" stroke="none" strokeOpacity="0.55" />
      <g className="err-nudge-x">
        <path d="M24 32 H41 M34.5 24.5 L41.5 32 L34.5 39.5" />
      </g>
    </>
  )
}

function KeyScene() {
  return (
    <>
      <g className="err-rock">
        <circle cx="21" cy="33" r="9.5" />
        <path d="M30.5 33 H52 M44 33 V41 M52 33 V43" />
        <path d="M52 33 L55 33" strokeOpacity="0" />
      </g>
      <path
        d="M51 12 v7 M47.5 15.5 h7"
        strokeOpacity="0.6"
        className="err-float"
      />
    </>
  )
}

function HourglassScene() {
  return (
    <>
      <path d="M20 11 H44 M20 53 H44" />
      <path d="M24 11 C24 23 29 27 32 32 C35 27 40 23 40 11" />
      <path d="M24 53 C24 41 29 37 32 32 C35 37 40 41 40 53" />
      <path d="M27 16 L37 16 L32 24 Z" fill="currentColor" stroke="none" opacity="0.45" />
      <path
        d="M32 34 V44"
        strokeWidth="3.5"
        className="err-sand"
      />
      <path d="M26 48 Q32 44.5 38 48 Z" fill="currentColor" stroke="none" opacity="0.8" />
    </>
  )
}

function ConflictScene() {
  return (
    <>
      <path d="M23 54 V21 M16 28 L23 20 L30 28" />
      <path d="M41 10 V43 M34 36 L41 44 L48 36" />
      <path d="M23 40 C27 36 37 28 41 24" strokeOpacity="0.5" strokeDasharray="1 5" />
    </>
  )
}

function AlertScene() {
  return (
    <g className="err-float">
      <path d="M32 11 L54 50 H10 Z" strokeLinejoin="round" />
      <path d="M32 27 V39" />
      <circle cx="32" cy="45" r="2.2" fill="currentColor" stroke="none" />
    </g>
  )
}

const SCENES: Record<ErrorKind, () => React.ReactNode> = {
  invalid_request: AlertScene,
  unauthorized: LoginDoorScene,
  forbidden: ShieldLockScene,
  not_found: CompassScene,
  conflict: ConflictScene,
  rate_limited: HourglassScene,
  server: GearScene,
  unavailable: WifiOffScene,
  network: WifiOffScene,
  offline: WifiOffScene,
  session_expired: KeyScene,
  failed_import: PackageScene,
  render: BrokenImageScene,
}

/** Animated per-kind scene. Colour comes from the caller via text color. */
export function AnimatedErrorIcon({
  kind,
  className,
}: {
  kind: ErrorKind
  className?: string
}) {
  const Scene = SCENES[kind]
  return (
    <svg
      viewBox="0 0 64 64"
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth="3.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("size-16", className)}
    >
      <Scene />
    </svg>
  )
}
