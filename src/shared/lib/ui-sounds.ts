/**
 * Tiny synthesized UI sounds (no audio assets). Created lazily on
 * the first user gesture, kept very quiet, and never allowed to
 * throw or delay the interaction that triggered them.
 *
 * General UI sounds can be disabled for good with localStorage
 * `dentallife:sounds-enabled = "0"` (unset = on, legacy behaviour).
 *
 * Onboarding cues are separate and opt-in: localStorage
 * `dentallife:onboarding-sounds = "1"` enables them; unset/"0" is
 * off, so the clinic-silent default needs no action.
 *
 * One shared AudioContext feeds one chain: per-cue gains -> master
 * gain -> 1800Hz lowpass -> compressor -> destination. The master
 * gain is 1.0 so legacy per-cue gains keep their perceived loudness;
 * the lowpass warms every cue and the compressor is a conservative
 * safety limiter. Cue starts are duplicate-suppressed (same cue
 * within 90ms) and globally rate-limited (max ~6 starts/sec).
 */

let ctx: AudioContext | null = null
let masterGain: GainNode | null = null

const ONBOARDING_SOUNDS_KEY = "dentallife:onboarding-sounds"
const ONBOARDING_SOUNDS_EVENT = "dentallife:onboarding-sounds-changed"

const DUPLICATE_WINDOW_MS = 90
const RATE_WINDOW_MS = 1000
const MAX_CUE_STARTS_PER_SECOND = 6

const lastCueStartByKey = new Map<string, number>()
let cueStartTimes: number[] = []

export type OnboardingCueKind =
  | "arrival"
  | "tick"
  | "spotlight"
  | "milestone"
  | "complete"
  | "press"

function soundEnabled(): boolean {
  try {
    return window.localStorage.getItem("dentallife:sounds-enabled") !== "0"
  } catch {
    return true
  }
}

/** Onboarding sounds are opt-in and default off (clinic-silent). */
export function isOnboardingSoundEnabled(): boolean {
  try {
    return window.localStorage.getItem(ONBOARDING_SOUNDS_KEY) === "1"
  } catch {
    return false
  }
}

/** Persist the onboarding preference and notify subscribers. */
export function setOnboardingSoundEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(ONBOARDING_SOUNDS_KEY, enabled ? "1" : "0")
  } catch {
    // Storage may be unavailable; still notify subscribers below.
  }
  try {
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent<boolean>(ONBOARDING_SOUNDS_EVENT, { detail: enabled }),
      )
    }
  } catch {
    // Sound preference changes must never break the interaction.
  }
}

/**
 * Subscribe to onboarding preference changes (via an internal
 * window event). Returns an unsubscribe function.
 */
export function subscribeOnboardingSound(
  listener: (enabled: boolean) => void,
): () => void {
  if (typeof window === "undefined") return () => undefined
  const handler = (event: Event): void => {
    try {
      const detail = (event as CustomEvent<unknown>).detail
      listener(typeof detail === "boolean" ? detail : isOnboardingSoundEnabled())
    } catch {
      // A subscriber must not break the setter or other subscribers.
    }
  }
  try {
    window.addEventListener(ONBOARDING_SOUNDS_EVENT, handler)
  } catch {
    return () => undefined
  }
  return () => {
    try {
      window.removeEventListener(ONBOARDING_SOUNDS_EVENT, handler)
    } catch {
      // Unsubscribing must never throw.
    }
  }
}

function context(): AudioContext | null {
  try {
    if (typeof window === "undefined") return null
    if (!ctx) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext
      if (!Ctor) return null
      const created = new Ctor()
      const master = created.createGain()
      master.gain.value = 1.0
      const lowpass = created.createBiquadFilter()
      lowpass.type = "lowpass"
      lowpass.frequency.value = 1800
      lowpass.Q.value = 0.5
      const compressor = created.createDynamicsCompressor()
      compressor.threshold.value = -18
      compressor.knee.value = 18
      compressor.ratio.value = 12
      compressor.attack.value = 0.003
      compressor.release.value = 0.25
      master.connect(lowpass)
      lowpass.connect(compressor)
      compressor.connect(created.destination)
      ctx = created
      masterGain = master
    }
    if (ctx.state === "suspended") void ctx.resume().catch(() => undefined)
    return ctx
  } catch {
    return null
  }
}

/**
 * Gate a cue start: drop the same cue repeated within 90ms and
 * drop any cue once ~6 starts have happened in the last second.
 * Returns true (and records the start) when the cue may play.
 */
function tryStartCue(key: string): boolean {
  const now = Date.now()
  const last = lastCueStartByKey.get(key)
  if (last !== undefined && now - last < DUPLICATE_WINDOW_MS) return false
  cueStartTimes = cueStartTimes.filter((t) => now - t < RATE_WINDOW_MS)
  if (cueStartTimes.length >= MAX_CUE_STARTS_PER_SECOND) return false
  lastCueStartByKey.set(key, now)
  cueStartTimes.push(now)
  return true
}

function tone(
  freq: number,
  delayMs: number,
  durationMs: number,
  gain = 0.045,
  type: OscillatorType = "sine",
  attackMs = 0,
): void {
  const ac = context()
  if (!ac) return
  try {
    const start = ac.currentTime + delayMs / 1000
    const end = start + durationMs / 1000
    const osc = ac.createOscillator()
    const g = ac.createGain()
    osc.type = type
    osc.frequency.value = freq
    if (attackMs > 0) {
      const attackEnd = Math.min(start + attackMs / 1000, end)
      g.gain.setValueAtTime(0.0001, start)
      g.gain.exponentialRampToValueAtTime(Math.max(gain, 0.0002), attackEnd)
      if (attackEnd < end) {
        g.gain.exponentialRampToValueAtTime(0.0001, end)
      }
    } else {
      g.gain.setValueAtTime(gain, start)
      g.gain.exponentialRampToValueAtTime(0.0001, end)
    }
    osc.connect(g)
    g.connect(masterGain ?? ac.destination)
    osc.onended = () => {
      try {
        osc.disconnect()
        g.disconnect()
      } catch {
        // Cleanup must never throw.
      }
    }
    osc.start(start)
    osc.stop(end + 0.02)
  } catch {
    // Sound must never break the interaction.
  }
}

/** Triangle body + sine fundamental at the same pitch (warm layer). */
function warmTone(
  freq: number,
  delayMs: number,
  durationMs: number,
  gain: number,
  attackMs: number,
): void {
  tone(freq, delayMs, durationMs, gain, "triangle", attackMs)
  tone(freq, delayMs, durationMs, gain * 0.4, "sine", attackMs)
}

/** Soft tick for selecting a rating/chip/option. */
export function playSelectSound(): void {
  if (!soundEnabled()) return
  if (!tryStartCue("select")) return
  tone(620, 0, 70, 0.035)
}

/** Gentle two-note confirmation for a press/submit. */
export function playConfirmSound(): void {
  if (!soundEnabled()) return
  if (!tryStartCue("confirm")) return
  tone(540, 0, 80, 0.04)
  tone(720, 55, 90, 0.04)
}

/** Small ascending arpeggio for a completed action. */
export function playSuccessSound(): void {
  if (!soundEnabled()) return
  if (!tryStartCue("success")) return
  tone(523, 0, 110, 0.045)
  tone(659, 70, 110, 0.045)
  tone(784, 140, 160, 0.05)
}

/**
 * Onboarding cues. Separate opt-in preference (default off); a
 * no-op while disabled, and fully independent of the general
 * `dentallife:sounds-enabled` mute. Never throws.
 */
export function playOnboardingCue(kind: OnboardingCueKind): void {
  if (!isOnboardingSoundEnabled()) return
  if (!tryStartCue(`onboarding:${kind}`)) return
  try {
    switch (kind) {
      case "press":
        // The select tick, shortened for onboarding presses.
        tone(620, 0, 45, 0.035)
        break
      case "tick":
        // Soft navigation tick.
        tone(520, 0, 60, 0.03)
        break
      case "spotlight":
        // Delicate focus cue with its quiet delayed harmonic.
        tone(880, 0, 90, 0.025, "sine", 30)
        tone(1320, 20, 70, 0.01, "sine", 20)
        break
      case "milestone":
        // Warm two-note resolve; the notes overlap by 60ms.
        tone(659, 0, 140, 0.04, "triangle")
        tone(784, 80, 140, 0.04, "triangle")
        break
      case "arrival": {
        // Rising warm signature (ends 860ms): layered 392->523->659
        // with slow attacks, then a quiet 523+659+784 chord tail.
        warmTone(392, 0, 300, 0.035, 120)
        warmTone(523, 170, 300, 0.035, 120)
        warmTone(659, 340, 340, 0.035, 120)
        tone(523, 500, 360, 0.02, "sine", 120)
        tone(659, 500, 360, 0.02, "sine", 120)
        tone(784, 500, 360, 0.02, "sine", 120)
        break
      }
      case "complete": {
        // The arrival motif resolved (ends 800ms):
        // 523->659->784->1046, then a soft final chord.
        warmTone(523, 0, 260, 0.035, 50)
        warmTone(659, 140, 260, 0.035, 50)
        warmTone(784, 280, 260, 0.035, 50)
        warmTone(1046, 420, 300, 0.035, 50)
        tone(523, 540, 260, 0.018, "sine", 80)
        tone(659, 540, 260, 0.018, "sine", 80)
        tone(784, 540, 260, 0.018, "sine", 80)
        tone(1046, 540, 260, 0.018, "sine", 80)
        break
      }
    }
  } catch {
    // Sound must never break the interaction.
  }
}
