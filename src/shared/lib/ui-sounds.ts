/**
 * Synthesized UI & onboarding audio engine (no binary audio assets).
 *
 * Separate buses feed one shared compressor/limiter chain:
 *   - `sfxBus`   (gain 1.0)  -> lowpass (2400 Hz) -> compressor -> destination
 *   - `musicBus` (gain 0.20) -> lowpass (2400 Hz) -> compressor -> destination
 *
 * `musicBus` sits ~14 dB below primary SFX cues and ducks smoothly by
 * ~5 dB (`0.20 -> 0.11`) whenever significant SFX cues (`drop`,
 * `milestone`, `complete`, `arrival`) play.
 *
 * Preferences (per device, clinic-silent defaults):
 *   - `dentallife:sounds-enabled = "0"` disables general UI sounds (legacy on).
 *   - `dentallife:onboarding-sounds = "1"` enables onboarding SFX (default off).
 *   - `dentallife:onboarding-music = "1"` enables adaptive tour score (default off).
 */

let ctx: AudioContext | null = null
let sfxBus: GainNode | null = null
let musicBus: GainNode | null = null

const ONBOARDING_SOUNDS_KEY = "dentallife:onboarding-sounds"
const ONBOARDING_SOUNDS_EVENT = "dentallife:onboarding-sounds-changed"
const ONBOARDING_MUSIC_KEY = "dentallife:onboarding-music"
const ONBOARDING_MUSIC_EVENT = "dentallife:onboarding-music-changed"

const MUSIC_BASE_GAIN = 0.2
const MUSIC_DUCK_GAIN = 0.11

const DUPLICATE_WINDOW_MS = 85
const RATE_WINDOW_MS = 1000
const MAX_CUE_STARTS_PER_SECOND = 8

const lastCueStartByKey = new Map<string, number>()
let cueStartTimes: number[] = []
let duckReleaseTimer: number | null = null

export type OnboardingCueKind =
  | "arrival"
  | "press"
  | "tick"
  | "spotlight"
  | "coachmark"
  | "pickup"
  | "drop"
  | "unavailable"
  | "milestone"
  | "complete"

function soundEnabled(): boolean {
  try {
    return window.localStorage.getItem("dentallife:sounds-enabled") !== "0"
  } catch {
    return true
  }
}

/** Onboarding SFX are opt-in and default off (clinic-silent). */
export function isOnboardingSoundEnabled(): boolean {
  try {
    return window.localStorage.getItem(ONBOARDING_SOUNDS_KEY) === "1"
  } catch {
    return false
  }
}

/** Persist the onboarding SFX preference and notify subscribers. */
export function setOnboardingSoundEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(ONBOARDING_SOUNDS_KEY, enabled ? "1" : "0")
  } catch {
    // Storage unavailable; still notify subscribers below.
  }
  try {
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent<boolean>(ONBOARDING_SOUNDS_EVENT, { detail: enabled }),
      )
    }
  } catch {
    // Preference updates must never break the interaction.
  }
}

export function subscribeOnboardingSound(
  listener: (enabled: boolean) => void,
): () => void {
  if (typeof window === "undefined") return () => undefined
  const handler = (event: Event): void => {
    try {
      const detail = (event as CustomEvent<unknown>).detail
      listener(typeof detail === "boolean" ? detail : isOnboardingSoundEnabled())
    } catch {
      // Subscriber errors must not break the emitter.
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

/** Adaptive background music is separately opt-in and default off. */
export function isOnboardingMusicEnabled(): boolean {
  try {
    return window.localStorage.getItem(ONBOARDING_MUSIC_KEY) === "1"
  } catch {
    return false
  }
}

export function setOnboardingMusicEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(ONBOARDING_MUSIC_KEY, enabled ? "1" : "0")
  } catch {
    // Storage unavailable; still notify subscribers below.
  }
  try {
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent<boolean>(ONBOARDING_MUSIC_EVENT, { detail: enabled }),
      )
    }
  } catch {
    // Preference updates must never break the interaction.
  }
}

export function subscribeOnboardingMusic(
  listener: (enabled: boolean) => void,
): () => void {
  if (typeof window === "undefined") return () => undefined
  const handler = (event: Event): void => {
    try {
      const detail = (event as CustomEvent<unknown>).detail
      listener(typeof detail === "boolean" ? detail : isOnboardingMusicEnabled())
    } catch {
      // Subscriber errors must not break the emitter.
    }
  }
  try {
    window.addEventListener(ONBOARDING_MUSIC_EVENT, handler)
  } catch {
    return () => undefined
  }
  return () => {
    try {
      window.removeEventListener(ONBOARDING_MUSIC_EVENT, handler)
    } catch {
      // Unsubscribing must never throw.
    }
  }
}

function ensureEngine(): {
  ac: AudioContext
  sfx: GainNode
  music: GainNode
} | null {
  try {
    if (typeof window === "undefined") return null
    if (!ctx || !sfxBus || !musicBus) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext
      if (!Ctor) return null
      const created = new Ctor()
      const sfx = created.createGain()
      sfx.gain.value = 1.0
      const music = created.createGain()
      music.gain.value = MUSIC_BASE_GAIN

      const lowpass = created.createBiquadFilter()
      lowpass.type = "lowpass"
      lowpass.frequency.value = 2400
      lowpass.Q.value = 0.55

      const compressor = created.createDynamicsCompressor()
      compressor.threshold.value = -18
      compressor.knee.value = 18
      compressor.ratio.value = 10
      compressor.attack.value = 0.003
      compressor.release.value = 0.25

      sfx.connect(lowpass)
      music.connect(lowpass)
      lowpass.connect(compressor)
      compressor.connect(created.destination)

      ctx = created
      sfxBus = sfx
      musicBus = music
    }
    if (ctx.state === "suspended") void ctx.resume().catch(() => undefined)
    return { ac: ctx, sfx: sfxBus, music: musicBus }
  } catch {
    return null
  }
}

/** Expose the shared audio context & music bus for the adaptive score. */
export function getOnboardingAudioEngine(): {
  ac: AudioContext
  musicBus: GainNode
  sfxBus: GainNode
} | null {
  const engine = ensureEngine()
  if (!engine) return null
  return { ac: engine.ac, musicBus: engine.music, sfxBus: engine.sfx }
}

/** Smoothly duck background music (~5 dB) around important SFX cues. */
export function duckOnboardingMusic(holdMs = 240): void {
  if (!ctx || !musicBus) return
  try {
    const now = ctx.currentTime
    const gain = musicBus.gain
    gain.cancelScheduledValues(now)
    gain.setTargetAtTime(MUSIC_DUCK_GAIN, now, 0.02)
    if (duckReleaseTimer !== null) window.clearTimeout(duckReleaseTimer)
    duckReleaseTimer = window.setTimeout(() => {
      duckReleaseTimer = null
      if (!ctx || !musicBus) return
      try {
        const t = ctx.currentTime
        musicBus.gain.cancelScheduledValues(t)
        musicBus.gain.setTargetAtTime(MUSIC_BASE_GAIN, t, 0.14)
      } catch {
        // Ignore ramp errors after context close.
      }
    }, holdMs)
  } catch {
    // Ducking must never throw.
  }
}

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
  attackMs = 4,
): void {
  const engine = ensureEngine()
  if (!engine) return
  const { ac, sfx } = engine
  try {
    const start = ac.currentTime + delayMs / 1000
    const end = start + durationMs / 1000
    const osc = ac.createOscillator()
    const g = ac.createGain()
    osc.type = type
    osc.frequency.value = freq
    const effectiveAttack = Math.max(2, attackMs)
    const attackEnd = Math.min(start + effectiveAttack / 1000, end - 0.005)
    g.gain.setValueAtTime(0.0001, start)
    g.gain.exponentialRampToValueAtTime(Math.max(gain, 0.0002), Math.max(start + 0.002, attackEnd))
    if (attackEnd < end) {
      g.gain.exponentialRampToValueAtTime(0.0001, end)
    }
    osc.connect(g)
    g.connect(sfx)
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

function warmTone(
  freq: number,
  delayMs: number,
  durationMs: number,
  gain: number,
  attackMs: number,
): void {
  tone(freq, delayMs, durationMs, gain, "triangle", attackMs)
  tone(freq, delayMs, durationMs, gain * 0.45, "sine", attackMs)
}

/** Soft tick for selecting a rating/chip/option. */
export function playSelectSound(): void {
  if (!soundEnabled()) return
  if (!tryStartCue("select")) return
  tone(620, 0, 65, 0.032)
}

/** Gentle two-note confirmation for a press/submit. */
export function playConfirmSound(): void {
  if (!soundEnabled()) return
  if (!tryStartCue("confirm")) return
  tone(540, 0, 75, 0.038)
  tone(720, 50, 90, 0.038)
}

/** Small ascending arpeggio for a completed action. */
export function playSuccessSound(): void {
  if (!soundEnabled()) return
  if (!tryStartCue("success")) return
  tone(523, 0, 110, 0.045)
  tone(659, 65, 110, 0.045)
  tone(784, 130, 160, 0.05)
}

/**
 * Onboarding SFX cues (C major / A minor tonal family matching the
 * adaptive score). Opt-in and independent of general UI sounds.
 */
export function playOnboardingCue(kind: OnboardingCueKind): void {
  if (!isOnboardingSoundEnabled()) return
  if (!tryStartCue(`onboarding:${kind}`)) return
  try {
    switch (kind) {
      case "press":
        tone(659, 0, 40, 0.032, "sine", 2)
        break
      case "tick":
        tone(523, 0, 55, 0.028, "triangle", 3)
        break
      case "coachmark":
        tone(440, 0, 48, 0.02, "sine", 5)
        break
      case "spotlight":
        tone(784, 0, 90, 0.022, "sine", 22)
        tone(1174, 18, 70, 0.009, "sine", 16)
        break
      case "pickup":
        tone(440, 0, 45, 0.025, "sine", 4)
        tone(587, 25, 50, 0.024, "sine", 4)
        break
      case "drop":
        duckOnboardingMusic(260)
        warmTone(523, 0, 110, 0.036, 4)
        warmTone(784, 35, 140, 0.036, 6)
        break
      case "unavailable":
        tone(294, 0, 42, 0.026, "triangle", 3)
        tone(262, 48, 52, 0.022, "triangle", 3)
        break
      case "milestone":
        duckOnboardingMusic(280)
        warmTone(659, 0, 130, 0.034, 8)
        warmTone(784, 70, 160, 0.036, 10)
        break
      case "arrival":
        duckOnboardingMusic(650)
        warmTone(392, 0, 260, 0.032, 90)
        warmTone(523, 140, 280, 0.032, 90)
        warmTone(659, 280, 320, 0.032, 90)
        tone(523, 400, 340, 0.018, "sine", 90)
        tone(659, 400, 340, 0.018, "sine", 90)
        tone(784, 400, 340, 0.018, "sine", 90)
        break
      case "complete":
        duckOnboardingMusic(800)
        warmTone(523, 0, 240, 0.034, 35)
        warmTone(659, 120, 240, 0.034, 35)
        warmTone(784, 240, 240, 0.034, 35)
        warmTone(1046, 360, 320, 0.034, 35)
        tone(523, 460, 320, 0.018, "sine", 60)
        tone(659, 460, 320, 0.018, "sine", 60)
        tone(784, 460, 320, 0.018, "sine", 60)
        tone(1046, 460, 320, 0.018, "sine", 60)
        break
    }
  } catch {
    // Sound must never break the interaction.
  }
}
