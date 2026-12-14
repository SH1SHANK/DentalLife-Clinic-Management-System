import * as React from "react"
import { useWorkspacePreferences } from "./preferences.ts"

/**
 * Minimal spring integrator for auth micro-interactions (Pass II, D3 Motion
 * direction). Independently implemented from the documented semi-implicit
 * Euler model — the supplied skill runtime carries no licence file, so no
 * code was copied. Preset stiffness/damping values follow the D3 Motion
 * preset table; configuration is copied PER INSTANCE (overriding a preset
 * on one spring can never mutate shared preset objects or other springs).
 *
 * Frame-rate independent: dt is clamped (background-tab suspension) and
 * sub-stepped at 120Hz. Loops stop as soon as the spring settles and are
 * cancelled on unmount. Reduced-motion (app preference or OS) snaps
 * instantly instead of animating.
 */
export interface SpringPreset {
  stiffness: number
  damping: number
}

export const SPRING_PRESETS = {
  /** Pointer-following: no overshoot, no lag. */
  follow: { stiffness: 900, damping: 50 },
  /** Returning controls to rest: one subtle overshoot. */
  settle: { stiffness: 280, damping: 22 },
  /** Panels and larger transitions. */
  soft: { stiffness: 260, damping: 24 },
  /** Leading edge of morphing indicators. */
  lead: { stiffness: 620, damping: 36 },
  /** Trailing edge of morphing indicators (lag creates stretch). */
  trail: { stiffness: 190, damping: 19 },
  /** Small success/selection feedback. */
  pop: { stiffness: 520, damping: 16 },
  /** Opacity-adjacent values and small translations. */
  fade: { stiffness: 420, damping: 32 },
} as const satisfies Record<string, SpringPreset>

export type SpringPresetName = keyof typeof SPRING_PRESETS

export interface SpringInstance {
  readonly value: number
  readonly velocity: number
  readonly target: number
  setTarget(next: number, override?: SpringPresetName | Partial<SpringPreset>): void
  snap(next: number): void
  step(dt: number): number
  isSettled(epsilon?: number): boolean
}

const MAX_DT = 1 / 20
const MAX_STEP = 1 / 120

export function createSpring(
  initial = 0,
  preset: SpringPresetName | SpringPreset = "settle",
): SpringInstance {
  // Per-instance copy: overrides must never mutate the shared preset table.
  const cfg: SpringPreset = {
    ...(typeof preset === "string" ? (SPRING_PRESETS[preset] ?? SPRING_PRESETS.settle) : preset),
  }
  let x = initial
  let v = 0
  let target = initial

  return {
    get value() {
      return x
    },
    get velocity() {
      return v
    },
    get target() {
      return target
    },
    setTarget(next, override) {
      target = next
      if (override) {
        const c = typeof override === "string" ? SPRING_PRESETS[override] : override
        if (c) {
          if (c.stiffness !== undefined) cfg.stiffness = c.stiffness
          if (c.damping !== undefined) cfg.damping = c.damping
        }
      }
    },
    snap(next) {
      x = next
      target = next
      v = 0
    },
    step(dt = 1 / 60) {
      const clamped = Math.min(Math.max(dt, 0), MAX_DT)
      const steps = Math.max(1, Math.ceil(clamped / MAX_STEP))
      const h = clamped / steps
      for (let i = 0; i < steps; i++) {
        const force = -cfg.stiffness * (x - target) - cfg.damping * v
        v += force * h
        x += v * h
      }
      return x
    },
    isSettled(epsilon = 0.001) {
      return Math.abs(x - target) < epsilon && Math.abs(v) < epsilon
    },
  }
}

function useOsReducedMotion(): boolean {
  const [reduced, setReduced] = React.useState<boolean>(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false,
  )
  React.useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)")
    const onChange = () => setReduced(mq.matches)
    mq.addEventListener("change", onChange)
    return () => mq.removeEventListener("change", onChange)
  }, [])
  return reduced
}

/**
 * React binding: returns [value, setTarget]. Animates via rAF only while
 * unsettled; snaps immediately under reduced motion.
 */
export function useSpringValue(
  initial: number,
  preset: SpringPresetName | SpringPreset = "settle",
): [number, (next: number, override?: SpringPresetName | Partial<SpringPreset>) => void] {
  const prefs = useWorkspacePreferences()
  const osReduced = useOsReducedMotion()
  const reduced = prefs.motion === "reduced" || (prefs.motion === "system" && osReduced)
  const springRef = React.useRef<SpringInstance | null>(null)
  if (!springRef.current) springRef.current = createSpring(initial, preset)
  const [value, setValue] = React.useState(initial)
  const rafRef = React.useRef<number | null>(null)
  const lastRef = React.useRef<number | null>(null)

  const stop = React.useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    lastRef.current = null
  }, [])

  React.useEffect(() => stop, [stop])

  const setTarget = React.useCallback(
    (next: number, override?: SpringPresetName | Partial<SpringPreset>) => {
      const spring = springRef.current!
      if (reduced) {
        stop()
        spring.snap(next)
        setValue(next)
        return
      }
      spring.setTarget(next, override)
      stop()
      const tick = (now: number) => {
        const dt = lastRef.current === null ? 1 / 60 : (now - lastRef.current) / 1000
        lastRef.current = now
        spring.step(dt)
        if (spring.isSettled()) {
          spring.snap(spring.target)
          setValue(spring.value)
          stop()
          return
        }
        setValue(spring.value)
        rafRef.current = requestAnimationFrame(tick)
      }
      rafRef.current = requestAnimationFrame(tick)
    },
    [reduced, stop],
  )

  return [value, setTarget]
}
