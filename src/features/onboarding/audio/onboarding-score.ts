import {
  getOnboardingAudioEngine,
  isOnboardingMusicEnabled,
} from "@/shared/lib/ui-sounds"

/**
 * Adaptive procedural instrumental score for the DentalLife onboarding
 * tour ("Your first day at DentalLife").
 *
 * Tempo: 102 BPM (16th-note = 147.06 ms), Cmaj9 -> Am9 -> Fmaj7 -> G6
 * harmonic palette — tuned to the exact pitch family of `ui-sounds.ts`
 * so SFX and score resonate as one composition.
 *
 * Uses Web Audio API lookahead scheduling against `AudioContext.currentTime`
 * (25 ms tick, 110 ms lookahead) for rock-steady timing without blocking
 * UI interactions or downloading multi-megabyte MP3 assets.
 *
 * Vertical layering by onboarding section:
 *   - `welcome`   : warm sparse pad + soft harmonic shimmer
 *   - `workspace` : understated electronic pulse + soft sub-bass
 *   - `discover`  : warm Rhodes-like melodic arpeggio enters
 *   - `practice`  : energetic rhythmic progression + crisp brushed hat
 *   - `breakdown` : drums & sub-bass pull back for reflective focus
 *   - `complete`  : climactic harmonic lift, then smooth fade-out
 */

export type ScoreSection =
  | "welcome"
  | "workspace"
  | "discover"
  | "practice"
  | "breakdown"
  | "complete"

const BPM = 102
const STEP_SEC = 60 / BPM / 4 // 16th-note ~ 0.14706s
const LOOKAHEAD_SEC = 0.12
const TICK_MS = 25

interface BarHarmony {
  bass: number
  pad: readonly number[]
  arp: readonly number[]
}

// Frequencies in Hz (Cmaj9 -> Am9 -> Fmaj7 -> G6)
const PROGRESSION: readonly BarHarmony[] = [
  {
    bass: 130.81, // C3
    pad: [261.63, 329.63, 392.0, 493.88], // C4 E4 G4 B4
    arp: [523.25, 659.25, 783.99, 587.33], // C5 E5 G5 D5
  },
  {
    bass: 110.0, // A2
    pad: [220.0, 261.63, 329.63, 493.88], // A3 C4 E4 B4
    arp: [440.0, 523.25, 659.25, 587.33], // A4 C5 E5 D5
  },
  {
    bass: 87.31, // F2
    pad: [261.63, 349.23, 440.0, 523.25], // C4 F4 A4 C5
    arp: [523.25, 659.25, 698.46, 880.0], // C5 E5 F5 A5
  },
  {
    bass: 98.0, // G2
    pad: [246.94, 329.63, 392.0, 493.88], // B3 E4 G4 B4
    arp: [493.88, 587.33, 783.99, 659.25], // B4 D5 G5 E5
  },
]

let running = false
let section: ScoreSection = "welcome"
let timerId: number | null = null
let stepIndex = 0
let nextNoteTime = 0
let scoreGain: GainNode | null = null
let noiseBuffer: AudioBuffer | null = null
let pendingFadeTimer: number | null = null

function ensureNoiseBuffer(ac: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ac.sampleRate) {
    return noiseBuffer
  }
  const len = Math.floor(ac.sampleRate * 0.08)
  const buf = ac.createBuffer(1, len, ac.sampleRate)
  const data = buf.getChannelData(0)
  for (let i = 0; i < len; i++) {
    data[i] = Math.random() * 2 - 1
  }
  noiseBuffer = buf
  return buf
}

function scheduleSynthVoice(
  ac: AudioContext,
  dest: AudioNode,
  freq: number,
  when: number,
  dur: number,
  peak: number,
  type: OscillatorType,
  attackSec: number,
): void {
  const osc = ac.createOscillator()
  const g = ac.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, when)
  g.gain.setValueAtTime(0.0001, when)
  g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), when + attackSec)
  g.gain.exponentialRampToValueAtTime(0.0001, when + dur)
  osc.connect(g)
  g.connect(dest)
  osc.onended = () => {
    try {
      osc.disconnect()
      g.disconnect()
    } catch {
      // Ignore cleanup errors.
    }
  }
  osc.start(when)
  osc.stop(when + dur + 0.02)
}

function scheduleSoftPulseKick(
  ac: AudioContext,
  dest: AudioNode,
  when: number,
  peak: number,
): void {
  const osc = ac.createOscillator()
  const g = ac.createGain()
  osc.type = "sine"
  osc.frequency.setValueAtTime(110, when)
  osc.frequency.exponentialRampToValueAtTime(48, when + 0.085)
  g.gain.setValueAtTime(0.0001, when)
  g.gain.exponentialRampToValueAtTime(peak, when + 0.006)
  g.gain.exponentialRampToValueAtTime(0.0001, when + 0.14)
  osc.connect(g)
  g.connect(dest)
  osc.onended = () => {
    try {
      osc.disconnect()
      g.disconnect()
    } catch {
      // Ignore cleanup errors.
    }
  }
  osc.start(when)
  osc.stop(when + 0.16)
}

function scheduleBrushedHat(
  ac: AudioContext,
  dest: AudioNode,
  when: number,
  peak: number,
): void {
  const src = ac.createBufferSource()
  src.buffer = ensureNoiseBuffer(ac)
  const hp = ac.createBiquadFilter()
  hp.type = "highpass"
  hp.frequency.setValueAtTime(5200, when)
  const g = ac.createGain()
  g.gain.setValueAtTime(0.0001, when)
  g.gain.exponentialRampToValueAtTime(peak, when + 0.004)
  g.gain.exponentialRampToValueAtTime(0.0001, when + 0.045)
  src.connect(hp)
  hp.connect(g)
  g.connect(dest)
  src.onended = () => {
    try {
      src.disconnect()
      hp.disconnect()
      g.disconnect()
    } catch {
      // Ignore cleanup errors.
    }
  }
  src.start(when)
  src.stop(when + 0.055)
}

function scheduleStep(ac: AudioContext, dest: AudioNode, step: number, when: number): void {
  const bar = Math.floor(step / 16) % PROGRESSION.length
  const stepInBar = step % 16
  const harmony = PROGRESSION[bar]

  // Pad layer: enters on beat 1 of each bar across all sections
  if (stepInBar === 0) {
    const padDur = STEP_SEC * 15.5
    const padPeak =
      section === "welcome" || section === "breakdown"
        ? 0.085
        : section === "complete"
          ? 0.11
          : 0.07
    const chord =
      section === "complete" ? PROGRESSION[0].pad : harmony.pad
    for (const note of chord) {
      scheduleSynthVoice(ac, dest, note, when, padDur, padPeak, "sine", 0.35)
    }
  }

  // Soft muted sub-bass: active in workspace, discover, practice, complete
  if (
    section !== "welcome" &&
    section !== "breakdown" &&
    (stepInBar === 0 || stepInBar === 6 || stepInBar === 10)
  ) {
    const bassFreq = section === "complete" ? PROGRESSION[0].bass : harmony.bass
    const bassGain = section === "practice" ? 0.14 : 0.1
    scheduleSynthVoice(ac, dest, bassFreq, when, STEP_SEC * 2.2, bassGain, "triangle", 0.015)
  }

  // Understated pulse kick: workspace (beats 1 & 3), practice (4-on-floor soft pulse)
  if (section === "workspace" || section === "discover") {
    if (stepInBar === 0 || stepInBar === 8) {
      scheduleSoftPulseKick(ac, dest, when, 0.12)
    }
  } else if (section === "practice") {
    if (stepInBar % 4 === 0) {
      scheduleSoftPulseKick(ac, dest, when, 0.15)
    }
  }

  // Crisp brushed hat texture: subtle off-beats in discover & practice
  if (section === "discover" && stepInBar % 4 === 2) {
    scheduleBrushedHat(ac, dest, when, 0.025)
  } else if (section === "practice" && stepInBar % 2 === 0) {
    scheduleBrushedHat(ac, dest, when, stepInBar % 4 === 2 ? 0.04 : 0.02)
  }

  // Warm melodic bell/Rhodes arpeggio: discover, practice, breakdown, complete
  if (section !== "welcome") {
    const arpPattern =
      section === "breakdown"
        ? [0, 8]
        : section === "practice"
          ? [0, 3, 6, 8, 11, 14]
          : [0, 4, 8, 12]
    const arpIdx = arpPattern.indexOf(stepInBar)
    if (arpIdx >= 0) {
      const notes = section === "complete" ? PROGRESSION[0].arp : harmony.arp
      const freq = notes[arpIdx % notes.length]
      const peak = section === "breakdown" ? 0.045 : 0.06
      scheduleSynthVoice(ac, dest, freq, when, STEP_SEC * 2.6, peak, "triangle", 0.012)
    }
  }
}

function schedulerTick(): void {
  if (!running || !scoreGain) return
  const engine = getOnboardingAudioEngine()
  if (!engine) return
  const { ac } = engine
  if (nextNoteTime < ac.currentTime - STEP_SEC) {
    nextNoteTime = ac.currentTime
  }
  while (nextNoteTime < ac.currentTime + LOOKAHEAD_SEC) {
    scheduleStep(ac, scoreGain, stepIndex, nextNoteTime)
    nextNoteTime += STEP_SEC
    stepIndex = (stepIndex + 1) % (16 * PROGRESSION.length)
  }
}

export function startOnboardingScore(initialSection: ScoreSection = "welcome"): void {
  if (!isOnboardingMusicEnabled()) return
  const engine = getOnboardingAudioEngine()
  if (!engine) return
  const { ac, musicBus } = engine

  if (pendingFadeTimer !== null) {
    window.clearTimeout(pendingFadeTimer)
    pendingFadeTimer = null
  }
  if (!running && scoreGain) {
    try {
      scoreGain.disconnect()
    } catch {
      // Already disconnected.
    }
    scoreGain = null
  }

  section = initialSection
  if (running && scoreGain) {
    try {
      scoreGain.gain.cancelScheduledValues(ac.currentTime)
      scoreGain.gain.setTargetAtTime(1.0, ac.currentTime, 0.08)
    } catch {
      // Ignore gain update errors.
    }
    return
  }

  try {
    const node = ac.createGain()
    node.gain.setValueAtTime(0.0001, ac.currentTime)
    node.gain.exponentialRampToValueAtTime(1.0, ac.currentTime + 0.65)
    node.connect(musicBus)
    scoreGain = node
    stepIndex = 0
    nextNoteTime = ac.currentTime + 0.05
    running = true
    schedulerTick()
    timerId = window.setInterval(schedulerTick, TICK_MS)
  } catch {
    running = false
  }
}

export function setOnboardingScoreSection(next: ScoreSection): void {
  section = next
}

/** Beat-quantized accent stinger (snapped to next 16th-note boundary <= 147ms). */
export function triggerScoreAccent(kind: "start" | "drop" | "complete"): void {
  if (!running || !scoreGain || !isOnboardingMusicEnabled()) return
  const engine = getOnboardingAudioEngine()
  if (!engine) return
  const { ac } = engine
  try {
    const when = Math.max(ac.currentTime + 0.01, nextNoteTime)
    if (kind === "start") {
      scheduleSoftPulseKick(ac, scoreGain, when, 0.16)
      scheduleSynthVoice(ac, scoreGain, 523.25, when, 0.35, 0.075, "triangle", 0.01)
    } else if (kind === "drop") {
      scheduleSoftPulseKick(ac, scoreGain, when, 0.18)
      scheduleSynthVoice(ac, scoreGain, 659.25, when, 0.35, 0.08, "triangle", 0.01)
      scheduleSynthVoice(ac, scoreGain, 783.99, when + STEP_SEC, 0.4, 0.07, "sine", 0.015)
    } else {
      scheduleSynthVoice(ac, scoreGain, 523.25, when, 0.8, 0.085, "sine", 0.04)
      scheduleSynthVoice(ac, scoreGain, 659.25, when, 0.8, 0.085, "sine", 0.04)
      scheduleSynthVoice(ac, scoreGain, 783.99, when, 0.85, 0.085, "sine", 0.04)
      scheduleSynthVoice(ac, scoreGain, 1046.5, when, 0.9, 0.075, "sine", 0.05)
    }
  } catch {
    // Never fail interaction on audio accent.
  }
}

export function stopOnboardingScore(fadeMs = 450): void {
  if (timerId !== null) {
    window.clearInterval(timerId)
    timerId = null
  }
  running = false
  const node = scoreGain
  if (!node) return
  const engine = getOnboardingAudioEngine()
  if (!engine) {
    try {
      node.disconnect()
    } catch {
      // Ignore disconnect errors.
    }
    scoreGain = null
    return
  }
  const { ac } = engine
  try {
    const now = ac.currentTime
    node.gain.cancelScheduledValues(now)
    node.gain.setTargetAtTime(0.0001, now, Math.max(0.04, fadeMs / 3500))
    if (pendingFadeTimer !== null) window.clearTimeout(pendingFadeTimer)
    pendingFadeTimer = window.setTimeout(() => {
      pendingFadeTimer = null
      if (!running && scoreGain === node) {
        try {
          node.disconnect()
        } catch {
          // Ignore disconnect errors.
        }
        scoreGain = null
      }
    }, fadeMs + 120)
  } catch {
    scoreGain = null
  }
}
