/**
 * Tiny synthesized UI sounds (no audio assets). Created lazily on
 * the first user gesture, kept very quiet, and never allowed to
 * throw or delay the interaction that triggered them. Disable for
 * good with localStorage `dentallife:sounds-enabled = "0"`.
 */

let ctx: AudioContext | null = null

function soundEnabled(): boolean {
  try {
    return window.localStorage.getItem("dentallife:sounds-enabled") !== "0"
  } catch {
    return true
  }
}

function context(): AudioContext | null {
  try {
    if (typeof window === "undefined") return null
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return null
    if (!ctx) ctx = new Ctor()
    if (ctx.state === "suspended") void ctx.resume().catch(() => undefined)
    return ctx
  } catch {
    return null
  }
}

function tone(freq: number, delayMs: number, durationMs: number, gain = 0.045): void {
  const ac = context()
  if (!ac) return
  try {
    const start = ac.currentTime + delayMs / 1000
    const osc = ac.createOscillator()
    const g = ac.createGain()
    osc.type = "sine"
    osc.frequency.value = freq
    g.gain.setValueAtTime(gain, start)
    g.gain.exponentialRampToValueAtTime(0.0001, start + durationMs / 1000)
    osc.connect(g)
    g.connect(ac.destination)
    osc.start(start)
    osc.stop(start + durationMs / 1000 + 0.02)
  } catch {
    // Sound must never break the interaction.
  }
}

/** Soft tick for selecting a rating/chip/option. */
export function playSelectSound(): void {
  if (!soundEnabled()) return
  tone(620, 0, 70, 0.035)
}

/** Gentle two-note confirmation for a press/submit. */
export function playConfirmSound(): void {
  if (!soundEnabled()) return
  tone(540, 0, 80, 0.04)
  tone(720, 55, 90, 0.04)
}

/** Small ascending arpeggio for a completed action. */
export function playSuccessSound(): void {
  if (!soundEnabled()) return
  tone(523, 0, 110, 0.045)
  tone(659, 70, 110, 0.045)
  tone(784, 140, 160, 0.05)
}
