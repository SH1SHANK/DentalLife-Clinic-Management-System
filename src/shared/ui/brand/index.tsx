import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { isDarkTheme, useReducedMotionPreference, useWorkspacePreferences } from "@/shared/lib/preferences"
import { motion } from "motion/react"
import { Scene } from "./Scene"
import { duration, type Theme, type Variant } from "./identity"
import { seen, mark, welcomeKey, startupKey, welcomeUnseen } from "./playback"

interface LogoProps {
  variant: "emblem" | "compact" | "full"
  className?: string
  theme?: Theme
  decorative?: boolean
}

function useBrandTheme(): Theme {
  return isDarkTheme(useWorkspacePreferences().theme) ? "dark" : "light"
}

export function BrandLogo({ variant, className, theme, decorative }: LogoProps) {
  const current = useBrandTheme()
  return (
    <span className={className}>
      <Scene
        ms={duration.hero}
        theme={theme ?? current}
        compact={variant === "compact"}
        emblem={variant === "emblem"}
        decorative={decorative}
      />
    </span>
  )
}

interface IntroProps {
  variant: Variant
  theme: Theme
  ready: boolean
  onComplete: () => void
}

/** Playback clock only. Scene owns every time-dependent SVG attribute. */
function Intro({ variant, theme, ready, onComplete }: IntroProps) {
  const [ms, setMs] = useState(0)
  const [compact, setCompact] = useState(false)
  const host = useRef<HTMLDivElement>(null)
  const complete = useRef(onComplete)
  useLayoutEffect(() => {
    complete.current = onComplete
  })
  useLayoutEffect(() => {
    const el = host.current
    if (!el) return
    const resize = () => setCompact(el.clientWidth < 480)
    resize()
    if (typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (ready) return
    let start: number | undefined
    let frame: number
    function advance(now: number) {
      start ??= now
      const elapsed = now - start
      if (elapsed >= duration[variant]) {
        complete.current()
        return
      }
      setMs(elapsed)
      frame = requestAnimationFrame(advance)
    }
    frame = requestAnimationFrame(advance)
    return () => cancelAnimationFrame(frame)
  }, [ready, variant])
  return (
    <div ref={host} className="w-full">
      <Scene ms={ready ? duration[variant] : ms} theme={theme} variant={variant} compact={compact} />
    </div>
  )
}

export function WelcomeBrand() {
  const theme = useBrandTheme()
  const reduced = useReducedMotionPreference()
  const [show, setShow] = useState(welcomeUnseen)
  // The marker belongs to the presentation, independent of tour reset and staff identity.
  useLayoutEffect(() => {
    if (show) mark(welcomeKey)
  }, [show])
  return (
    <div className="w-full @container">
      {show ? (
        <Intro
          theme={theme}
          ready={false}
          variant={reduced ? "reduced" : "hero"}
          onComplete={() => setShow(false)}
        />
      ) : (
        <ResponsiveLogo />
      )}
      <div className="h-11">
        {show && !reduced && (
          <button
            type="button"
            className="h-11 rounded-md px-4 text-base font-medium text-primary hover:underline focus-visible:ring-2"
            onClick={() => setShow(false)}
          >
            Skip animation
          </button>
        )}
      </div>
    </div>
  )
}

export function ResponsiveLogo() {
  return (
    <div className="w-full @container">
      <BrandLogo variant="compact" className="block @[480px]:hidden" />
      <BrandLogo variant="full" className="hidden @[480px]:block" />
    </div>
  )
}

/** Mounted alongside the router, never between the router and its content. */
export function StartupBrand({ ready, reserveHero }: { ready: boolean; reserveHero: boolean }) {
  const theme = useBrandTheme()
  const reduced = useReducedMotionPreference()
  const [play, setPlay] = useState(() => !ready && !reserveHero && !seen(startupKey))
  useLayoutEffect(() => {
    mark(startupKey)
  }, [])
  if (!play || reserveHero) return null
  return (
    <motion.div
      initial={false}
      animate={{ opacity: ready ? 0 : 1 }}
      transition={{ duration: reduced ? 0 : 0.11 }}
      onAnimationComplete={() => {
        if (ready) setPlay(false)
      }}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-background"
    >
      <div className="w-[min(90vw,36rem)]">
        <Intro
          variant={reduced ? "reduced" : "startup"}
          theme={theme}
          ready={ready}
          onComplete={() => setPlay(false)}
        />
      </div>
    </motion.div>
  )
}
