import * as React from "react"
import { useLocation, useNavigate } from "react-router"
import {
  isPasskeySupported,
  listPasskeys,
  useAuth,
  type Capability,
} from "@/features/auth"
import { getWorkspacePreferences, useWorkspacePreferences } from "@/shared/lib/preferences"
import { reportTelemetryEvent } from "@/shared/lib/telemetry-emit"
import { playOnboardingCue, subscribeOnboardingMusic, isOnboardingMusicEnabled } from "@/shared/lib/ui-sounds"
import {
  setOnboardingScoreSection,
  startOnboardingScore,
  stopOnboardingScore,
  triggerScoreAccent,
  type ScoreSection,
} from "../audio/onboarding-score.ts"
import { maybeDisplayOnboardingSurvey } from "../api/survey.ts"
import { resolveTourChapters } from "./chapters.tsx"
import {
  clearTourState,
  consumeTourStart,
  getTourState,
  saveTourState,
  TOUR_START_EVENT,
  type TourPersistedState,
} from "./persistence.ts"
import { getTargetRect, waitForTarget } from "./targets.ts"
import type {
  ChapterDef,
  TargetRect,
  TourActionKind,
  TourPhase,
  TourStartSource,
} from "./types.ts"

/**
 * Tour provider + reducer + the host consumption logic TourHost
 * renders from. One authoritative session per mount:
 *
 * - a monotonically increasing attempt token cancels every async
 *   continuation of a superseded chapter (navigation waits, target
 *   waits, snapshot resolution);
 * - an `advancingRef` guard makes double-advance impossible even if
 *   a click listener, a route change, and the Continue button all
 *   fire in the same tick;
 * - step listeners (target click, palette MutationObserver, route
 *   change) are armed per chapter and always cleaned up on advance,
 *   back, exit, or unmount.
 *
 * Telemetry (registry-filtered downstream): `onboarding_started`,
 * `onboarding_chapter_entered`, `onboarding_step_completed`,
 * `onboarding_guided_action_completed`, `onboarding_skipped`,
 * `onboarding_completed`, plus `onboarding_exited` for X / Not now /
 * Skip granularity.
 */

export type TourDirection = "forward" | "backward"

export interface TourMachineState {
  phase: TourPhase
  /** Index into `snapshot`; -1 before the tour starts. */
  index: number
  source: TourStartSource | null
  snapshot: ChapterDef[]
  completedIds: string[]
  direction: TourDirection
}

export const initialTourState: TourMachineState = {
  phase: "inactive",
  index: -1,
  source: null,
  snapshot: [],
  completedIds: [],
  direction: "forward",
}

export type TourAction =
  | { type: "start"; source: TourStartSource }
  | { type: "snapshot"; snapshot: ChapterDef[] }
  | { type: "phase"; phase: TourPhase }
  | { type: "enter"; index: number; direction: TourDirection }
  | { type: "completed-add"; id: string }
  | { type: "completed-set"; ids: string[] }
  | { type: "exit" }

export function tourReducer(
  state: TourMachineState,
  action: TourAction,
): TourMachineState {
  switch (action.type) {
    case "start":
      return { ...state, source: action.source, phase: "welcome" }
    case "snapshot":
      return { ...state, snapshot: action.snapshot }
    case "phase":
      return { ...state, phase: action.phase }
    case "enter":
      return {
        ...state,
        index: action.index,
        direction: action.direction,
        phase: "preparing",
      }
    case "completed-add":
      return state.completedIds.includes(action.id)
        ? state
        : { ...state, completedIds: [...state.completedIds, action.id] }
    case "completed-set":
      return { ...state, completedIds: action.ids }
    case "exit":
      return { ...state, phase: "exited" }
  }
}

const GUIDED_ACTION: Record<
  Exclude<TourActionKind, "info" | "complete">,
  "navigate" | "practice" | "palette" | "personalize" | "passkey"
> = {
  navigate: "navigate",
  practice: "practice",
  palette: "palette",
  personalize: "personalize",
  passkey: "passkey",
}

function cue(kind: Parameters<typeof playOnboardingCue>[0]): void {
  try {
    playOnboardingCue(kind)
  } catch {
    // Sound must never break the tour.
  }
}

function scoreSectionForChapter(chapterId: string): ScoreSection {
  switch (chapterId) {
    case "workspace":
      return "workspace"
    case "patients":
    case "calendar":
    case "clinical":
      return "discover"
    case "practice":
      return "practice"
    case "find":
    case "personalize":
    case "passkey":
      return "breakdown"
    case "ready":
      return "complete"
    default:
      return "discover"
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

/** Workspace preference + OS media query, resolved to a boolean. */
export function useTourReducedMotion(): boolean {
  const prefs = useWorkspacePreferences()
  const osReduced = useOsReducedMotion()
  return prefs.motion === "reduced" || (prefs.motion === "system" && osReduced)
}

export interface TourContextValue {
  userId: string
  phase: TourPhase
  index: number
  source: TourStartSource | null
  snapshot: ChapterDef[]
  currentChapter: ChapterDef | null
  completedIds: readonly string[]
  targetEl: HTMLElement | null
  anchorRect: TargetRect | null
  coachmarkRect: TargetRect | null
  paletteOpen: boolean
  reduced: boolean
  /** Landing path derived from preferences + capabilities. */
  finishPath: string
  start: (source: TourStartSource) => void
  begin: () => void
  advance: (fromAction?: boolean) => void
  back: () => void
  exitResume: () => void
  skipTour: () => void
  notNow: () => void
  finish: (path?: string) => void
  setCoachmarkRect: (rect: TargetRect | null) => void
}

const TourContext = React.createContext<TourContextValue | null>(null)

export function useTour(): TourContextValue {
  const value = React.useContext(TourContext)
  if (!value) throw new Error("useTour must be used inside TourProvider")
  return value
}

export interface TourProviderProps {
  chapters: ChapterDef[]
  children: React.ReactNode
}

export function TourProvider({ chapters: chaptersProp, children }: TourProviderProps) {
  const auth = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const reduced = useTourReducedMotion()

  const [state, dispatch] = React.useReducer(tourReducer, initialTourState)
  const [targetEl, setTargetEl] = React.useState<HTMLElement | null>(null)
  const [anchorRect, setAnchorRect] = React.useState<TargetRect | null>(null)
  const [coachmarkRect, setCoachmarkRectState] =
    React.useState<TargetRect | null>(null)
  const [paletteOpen, setPaletteOpen] = React.useState(false)

  // Authoritative mirrors for async continuations and listeners.
  const authRef = React.useRef({ userId: auth.userId, can: auth.can })
  authRef.current = { userId: auth.userId, can: auth.can }
  const phaseRef = React.useRef<TourPhase>(state.phase)
  const indexRef = React.useRef(state.index)
  const snapshotRef = React.useRef<ChapterDef[]>(state.snapshot)
  const completedRef = React.useRef<string[]>(state.completedIds)
  const directionRef = React.useRef<TourDirection>(state.direction)
  const reducedRef = React.useRef(reduced)
  reducedRef.current = reduced

  const tokenRef = React.useRef(0)
  const advancingRef = React.useRef(false)
  const startedEmittedRef = React.useRef(false)
  // A Start click that lands before the eligibility snapshot resolves
  // (passkey listing is async) is queued, not dropped.
  const beginQueuedRef = React.useRef(false)
  const startIndexRef = React.useRef(0)
  const revealPathRef = React.useRef<string | null>(null)
  const targetRef = React.useRef<HTMLElement | null>(null)
  const stepCleanupsRef = React.useRef<Array<() => void>>([])
  const transitionTimerRef = React.useRef<number | null>(null)

  const setPhase = (phase: TourPhase) => {
    phaseRef.current = phase
    dispatch({ type: "phase", phase })
  }

  const cleanupStepListeners = () => {
    for (const cleanup of stepCleanupsRef.current.splice(0)) {
      try {
        cleanup()
      } catch {
        // Listener teardown must never break chapter flow.
      }
    }
    if (transitionTimerRef.current !== null) {
      window.clearTimeout(transitionTimerRef.current)
      transitionTimerRef.current = null
    }
    setPaletteOpen(false)
  }

  const computeLandingPath = (): string => {
    const prefs = getWorkspacePreferences()
    const { can } = authRef.current
    if (prefs.landingPage === "patients" && can("patients.view")) return "/patients"
    if (prefs.landingPage === "calendar" && can("appointments.view")) return "/calendar"
    return "/today"
  }

  const persist = (patch: Partial<TourPersistedState>) => {
    saveTourState(authRef.current.userId, patch)
  }

  const setTarget = (el: HTMLElement | null) => {
    targetRef.current = el
    setTargetEl(el)
    setAnchorRect(el ? getTargetRect(el) : null)
  }

  // --- step listeners -------------------------------------------------
  const advanceRef = React.useRef<(fromAction?: boolean) => void>(() => {})

  const armStepListeners = (chapter: ChapterDef, el: HTMLElement | null) => {
    if (completedRef.current.includes(chapter.id)) return
    if (chapter.actionKind === "navigate" && el) {
      const onClick = () => advanceRef.current(true)
      el.addEventListener("click", onClick, { capture: true, once: true })
      stepCleanupsRef.current.push(() =>
        el.removeEventListener("click", onClick, { capture: true }),
      )
    }
    if (chapter.actionKind === "palette") {
      const isPaletteOpenInDom = () => {
        const dialogs = document.querySelectorAll(
          '[role="dialog"], [data-radix-dialog-content], dialog[open]',
        )
        for (const dialog of dialogs) {
          const input = dialog.querySelector<HTMLInputElement>(
            "input[placeholder], input[type='search']",
          )
          if (input && (input.placeholder.trim() !== "" || input.type === "search")) {
            return true
          }
        }
        return false
      }
      let sawOpen = isPaletteOpenInDom()
      if (sawOpen) setPaletteOpen(true)
      const detectPalette = () => {
        const openNow = isPaletteOpenInDom()
        if (openNow && !sawOpen) {
          sawOpen = true
          setPaletteOpen(true)
        } else if (!openNow && sawOpen) {
          sawOpen = false
          setPaletteOpen(false)
          advanceRef.current(true)
        }
      }
      const observer = new MutationObserver(detectPalette)
      observer.observe(document.body, { childList: true, subtree: true })
      stepCleanupsRef.current.push(() => observer.disconnect())
    }
  }

  const waitForPath = (
    path: string,
    timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<boolean> =>
    new Promise((resolve) => {
      if (window.location.pathname === path) {
        resolve(true)
        return
      }
      if (signal?.aborted) {
        resolve(false)
        return
      }
      let settled = false
      const finish = (ok: boolean) => {
        if (settled) return
        settled = true
        window.clearInterval(timer)
        signal?.removeEventListener("abort", onAbort)
        resolve(ok)
      }
      const onAbort = () => finish(false)
      signal?.addEventListener("abort", onAbort, { once: true })
      const deadline = window.performance.now() + timeoutMs
      const timer = window.setInterval(() => {
        if (window.location.pathname === path) {
          finish(true)
        } else if (window.performance.now() >= deadline) {
          finish(false)
        }
      }, 50)
    })

  const nextFrame = () =>
    new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))

  // --- chapter entry --------------------------------------------------
  const enterChapter = async (
    idx: number,
    direction: TourDirection,
  ): Promise<void> => {
    const snapshot = snapshotRef.current
    const chapter = snapshot[idx]
    if (!chapter) return
    const token = ++tokenRef.current
    cleanupStepListeners()
    const stepAbort = new AbortController()
    stepCleanupsRef.current.push(() => stepAbort.abort())
    advancingRef.current = false
    indexRef.current = idx
    directionRef.current = direction
    dispatch({ type: "enter", index: idx, direction })
    phaseRef.current = "preparing"
    setTarget(null)
    setCoachmarkRectState(null)

    if (chapter.actionKind === "complete") {
      phaseRef.current = "completed"
      dispatch({ type: "phase", phase: "completed" })
      setTarget(null)
      setOnboardingScoreSection("complete")
      triggerScoreAccent("complete")
      cue("complete")
      persist({ status: "in_progress", chapterId: chapter.id, completed: completedRef.current })
      reportTelemetryEvent("onboarding_chapter_entered", { chapter: chapter.id })
      try {
        maybeDisplayOnboardingSurvey(authRef.current.userId)
      } catch {
        // The survey must never break tour completion.
      }
      return
    }

    persist({ status: "in_progress", chapterId: chapter.id, completed: completedRef.current })

    if (chapter.route) {
      // Routes may carry a query (e.g. "/profile?tab=security"):
      // compare the full here-string for the navigate decision,
      // but wait on the pathname part only.
      const routePath = chapter.route.split(/[?#]/)[0]
      const here =
        window.location.pathname + window.location.search + window.location.hash
      if (here !== chapter.route) {
        setPhase("navigating")
        navigate(chapter.route)
        await waitForPath(routePath, 3000, stepAbort.signal)
        if (tokenRef.current !== token) return
      }
    }

    let el: HTMLElement | null = null
    if (chapter.targetId) {
      setPhase("waiting-target")
      el = await waitForTarget(chapter.targetId, 3000, stepAbort.signal)
      if (tokenRef.current !== token) return
      if (el) {
        try {
          el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "auto" })
        } catch {
          // Ignore scrollIntoView errors on detached/unsupported elements.
        }
      }
    }

    setTarget(el)
    revealPathRef.current = window.location.pathname
    if (isOnboardingMusicEnabled() && document.visibilityState === "visible") {
      startOnboardingScore(scoreSectionForChapter(chapter.id))
    } else {
      setOnboardingScoreSection(scoreSectionForChapter(chapter.id))
    }
    if (el) cue("spotlight")
    else cue("coachmark")
    reportTelemetryEvent("onboarding_chapter_entered", { chapter: chapter.id })
    setPhase("revealing")
    await nextFrame()
    if (tokenRef.current !== token) return
    setPhase("awaiting-action")
    armStepListeners(chapter, el)
  }
  const enterRef = React.useRef(enterChapter)
  enterRef.current = enterChapter

  // --- advance / back ---------------------------------------------------
  const advance = (fromAction = false) => {
    if (advancingRef.current) return
    if (phaseRef.current !== "awaiting-action") return
    const snapshot = snapshotRef.current
    const idx = indexRef.current
    const chapter = snapshot[idx]
    if (!chapter || chapter.actionKind === "complete") return

    advancingRef.current = true
    cleanupStepListeners()
    const token = tokenRef.current

    if (!completedRef.current.includes(chapter.id)) {
      completedRef.current = [...completedRef.current, chapter.id]
      dispatch({ type: "completed-add", id: chapter.id })
      reportTelemetryEvent("onboarding_step_completed", {
        step: idx,
        chapter: chapter.id,
      })
      if (fromAction && chapter.actionKind !== "info") {
        reportTelemetryEvent("onboarding_guided_action_completed", {
          chapter: chapter.id,
          action: GUIDED_ACTION[chapter.actionKind],
        })
        cue("tick")
      }
    }

    const next = snapshot[idx + 1]
    persist({
      status: "in_progress",
      chapterId: next?.id ?? chapter.id,
      completed: completedRef.current,
    })
    const isFinalTransition = !next || next.actionKind === "complete"
    if (!isFinalTransition) {
      cue("milestone")
      if (chapter.actionKind === "practice") triggerScoreAccent("drop")
    }
    setPhase("transitioning")

    transitionTimerRef.current = window.setTimeout(
      () => {
        transitionTimerRef.current = null
        if (tokenRef.current !== token) {
          advancingRef.current = false
          return
        }
        advancingRef.current = false
        if (next) {
          void enterRef.current(idx + 1, "forward")
        } else {
          finishInternalRef.current(undefined)
        }
      },
      reducedRef.current ? 0 : 250,
    )
  }
  advanceRef.current = advance

  const back = () => {
    if (indexRef.current <= 0) return
    const phase = phaseRef.current
    if (
      phase !== "awaiting-action" &&
      phase !== "transitioning" &&
      phase !== "completed"
    )
      return
    cleanupStepListeners()
    advancingRef.current = false
    void enterRef.current(indexRef.current - 1, "backward")
  }

  // --- exits / finish ---------------------------------------------------
  const tearDown = (fadeAudioMs = 420) => {
    tokenRef.current += 1
    beginQueuedRef.current = false
    cleanupStepListeners()
    advancingRef.current = false
    stopOnboardingScore(fadeAudioMs)
    setTarget(null)
    setCoachmarkRectState(null)
    dispatch({ type: "exit" })
    phaseRef.current = "exited"
  }

  const currentChapterId = (): string =>
    snapshotRef.current[indexRef.current]?.id ?? "welcome"

  const exitResume = () => {
    const chapter = snapshotRef.current[indexRef.current]
    persist({
      status: "in_progress",
      chapterId: chapter?.id ?? snapshotRef.current[0]?.id ?? null,
      completed: completedRef.current,
    })
    reportTelemetryEvent("onboarding_exited", {
      chapter: currentChapterId(),
      reason: "exit",
    })
    tearDown()
  }

  const skipTour = () => {
    const atStep = indexRef.current < 0 ? 0 : indexRef.current
    persist({
      status: "skipped",
      chapterId: snapshotRef.current[indexRef.current]?.id ?? null,
      completed: completedRef.current,
    })
    reportTelemetryEvent("onboarding_skipped", { at_step: atStep })
    reportTelemetryEvent("onboarding_exited", {
      chapter: currentChapterId(),
      reason: "skip",
    })
    tearDown()
  }

  const notNow = () => {
    persist({ status: "skipped", chapterId: null, completed: [] })
    reportTelemetryEvent("onboarding_skipped", { at_step: 0 })
    reportTelemetryEvent("onboarding_exited", {
      chapter: "welcome",
      reason: "not_now",
    })
    tearDown()
  }

  const finishInternal = (path?: string) => {
    const targetPath = path ?? computeLandingPath()
    const landing =
      targetPath === "/patients"
        ? "patients"
        : targetPath === "/calendar"
          ? "calendar"
          : "today"
    const chapter = snapshotRef.current[indexRef.current]
    const completedFinal = Array.from(
      new Set([...completedRef.current, ...(chapter ? [chapter.id] : [])]),
    )
    persist({
      status: "done",
      chapterId: chapter?.id ?? null,
      completed: completedFinal,
    })
    reportTelemetryEvent("onboarding_completed", { landing })
    tearDown(750)
    navigate(targetPath, { replace: true })
  }
  const finishInternalRef = React.useRef(finishInternal)
  finishInternalRef.current = finishInternal

  const finish = (path?: string) => {
    if (phaseRef.current !== "completed") return
    finishInternal(path)
  }

  // --- start / snapshot ---------------------------------------------------
  const start = (source: TourStartSource) => {
    const phase = phaseRef.current
    if (phase !== "inactive" && phase !== "exited" && source !== "replay") return
    const token = ++tokenRef.current
    cleanupStepListeners()
    setTarget(null)
    setCoachmarkRectState(null)
    advancingRef.current = false
    dispatch({ type: "start", source })
    phaseRef.current = "welcome"
    if (!startedEmittedRef.current) {
      startedEmittedRef.current = true
      reportTelemetryEvent("onboarding_started", { source })
    }

    void (async () => {
      const { userId, can } = authRef.current
      let passkeyEligible = false
      try {
        passkeyEligible =
          isPasskeySupported() && userId
            ? (await listPasskeys()).length === 0
            : false
      } catch {
        passkeyEligible = false
      }
      if (tokenRef.current !== token) return

      let chapters: ChapterDef[]
      try {
        chapters = resolveTourChapters({
          can: (cap: string) => can(cap as Capability),
          passkeyEligible,
        })
      } catch {
        // Eligibility resolution must never strand the tour: fall
        // back to the provider's chapter universe as passed.
        chapters = chaptersProp
      }
      if (tokenRef.current !== token) return
      snapshotRef.current = chapters
      dispatch({ type: "snapshot", snapshot: chapters })
      if (chapters.length === 0) {
        tearDown()
        return
      }

      let startIndex = 0
      let seed: string[] = []
      if (userId) {
        if (source === "replay") {
          clearTourState(userId)
        } else {
          const saved = getTourState(
            userId,
            chapters.map((c) => c.id),
          )
          if (saved?.status === "in_progress") {
            seed = saved.completed
            if (saved.chapterId) {
              const found = chapters.findIndex((c) => c.id === saved.chapterId)
              if (found >= 0) startIndex = found
            }
          }
        }
      }
      completedRef.current = seed
      dispatch({ type: "completed-set", ids: seed })
      startIndexRef.current = startIndex
      persist({
        status: "in_progress",
        chapterId: chapters[startIndex]?.id ?? null,
        completed: seed,
      })
      if (beginQueuedRef.current) {
        beginQueuedRef.current = false
        if (phaseRef.current === "welcome") {
          void enterRef.current(startIndexRef.current, "forward")
        }
      }
    })()
  }
  const startRef = React.useRef(start)
  startRef.current = start

  const begin = () => {
    if (phaseRef.current !== "welcome") return
    if (isOnboardingMusicEnabled()) {
      startOnboardingScore("workspace")
      triggerScoreAccent("start")
    }
    if (snapshotRef.current.length === 0) {
      beginQueuedRef.current = true
      return
    }
    void enterRef.current(startIndexRef.current, "forward")
  }

  // --- effects ------------------------------------------------------------
  // Mount: consume the start flag immediately (spec contract).
  const mountConsumedRef = React.useRef(false)
  React.useEffect(() => {
    if (mountConsumedRef.current) return
    mountConsumedRef.current = true
    const source = consumeTourStart()
    if (source) startRef.current(source)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Persistent hosts (shell layout) stay mounted across exits: listen
  // for subsequent start/replay events (replay can also restart mid-tour).
  React.useEffect(() => {
    const onTourStart = () => {
      const source = consumeTourStart()
      if (!source) return
      const phase = phaseRef.current
      if (phase !== "inactive" && phase !== "exited" && source !== "replay") return
      startedEmittedRef.current = false
      startRef.current(source)
    }
    window.addEventListener(TOUR_START_EVENT, onTourStart)
    return () => window.removeEventListener(TOUR_START_EVENT, onTourStart)
  }, [])

  // Unmount: release listeners/timers and fade out adaptive score.
  React.useEffect(
    () => () => {
      cleanupStepListeners()
      stopOnboardingScore(200)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  // Sync adaptive background music with user toggle & page visibility.
  React.useEffect(() => {
    const syncMusic = (enabled: boolean) => {
      const phase = phaseRef.current
      if (!enabled || phase === "inactive" || phase === "exited") {
        stopOnboardingScore(300)
        return
      }
      if (document.visibilityState === "visible") {
        const currentId = snapshotRef.current[indexRef.current]?.id
        startOnboardingScore(
          phase === "welcome"
            ? "welcome"
            : currentId
              ? scoreSectionForChapter(currentId)
              : "workspace",
        )
      }
    }
    const unsubscribe = subscribeOnboardingMusic(syncMusic)
    const onVisibilityAudio = () => {
      if (document.visibilityState !== "visible") {
        stopOnboardingScore(250)
      } else if (
        isOnboardingMusicEnabled() &&
        phaseRef.current !== "inactive" &&
        phaseRef.current !== "exited" &&
        phaseRef.current !== "paused"
      ) {
        const currentId = snapshotRef.current[indexRef.current]?.id
        startOnboardingScore(
          phaseRef.current === "welcome"
            ? "welcome"
            : currentId
              ? scoreSectionForChapter(currentId)
              : "workspace",
        )
      }
    }
    document.addEventListener("visibilitychange", onVisibilityAudio)
    return () => {
      unsubscribe()
      document.removeEventListener("visibilitychange", onVisibilityAudio)
    }
  }, [])

  // Anchor tracking: keep the coachmark/arrow anchored through
  // target resizes, scrolls, and viewport resizes.
  React.useEffect(() => {
    if (!targetEl) return
    let raf = 0
    let scheduled = false
    const update = () => {
      if (scheduled) return
      scheduled = true
      raf = requestAnimationFrame(() => {
        scheduled = false
        setAnchorRect(getTargetRect(targetEl))
      })
    }
    const observer =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null
    observer?.observe(targetEl)
    window.addEventListener("resize", update)
    window.addEventListener("scroll", update, true)
    update()
    return () => {
      observer?.disconnect()
      cancelAnimationFrame(raf)
      window.removeEventListener("resize", update)
      window.removeEventListener("scroll", update, true)
    }
  }, [targetEl])

  // Navigate-kind chapters also advance on a route change away from
  // the reveal route (clicking the target usually causes both; the
  // advancing guard + listener cleanup make double-advance safe).
  React.useEffect(() => {
    if (state.phase !== "awaiting-action") return
    const chapter = snapshotRef.current[indexRef.current]
    if (!chapter || chapter.actionKind !== "navigate") return
    if (completedRef.current.includes(chapter.id)) return
    const from = revealPathRef.current
    if (!from || from === location.pathname) return
    advanceRef.current(true)
  }, [location.pathname, state.phase, state.index])

  // Pause in-flight chapter entry while the tab is hidden; resume
  // by re-entering the current chapter when visible again.
  React.useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState !== "visible") {
        const phase = phaseRef.current
        if (phase === "preparing" || phase === "navigating" || phase === "waiting-target") {
          tokenRef.current += 1
          cleanupStepListeners()
          setTarget(null)
          setPhase("paused")
        }
      } else if (phaseRef.current === "paused") {
        const idx = indexRef.current
        if (idx >= 0) void enterRef.current(idx, directionRef.current)
      }
    }
    document.addEventListener("visibilitychange", onVisibility)
    return () => document.removeEventListener("visibilitychange", onVisibility)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const setCoachmarkRect = React.useCallback((rect: TargetRect | null) => {
    setCoachmarkRectState((prev) => {
      if (prev === null && rect === null) return prev
      if (prev && rect) {
        const same =
          Math.abs(prev.x - rect.x) < 1 &&
          Math.abs(prev.y - rect.y) < 1 &&
          Math.abs(prev.width - rect.width) < 1 &&
          Math.abs(prev.height - rect.height) < 1
        if (same) return prev
      }
      return rect
    })
  }, [])

  const currentChapter = state.index >= 0 ? (state.snapshot[state.index] ?? null) : null

  const value: TourContextValue = {
    userId: auth.userId ?? "",
    phase: state.phase,
    index: state.index,
    source: state.source,
    snapshot: state.snapshot,
    currentChapter,
    completedIds: state.completedIds,
    targetEl,
    anchorRect,
    coachmarkRect,
    paletteOpen,
    reduced,
    finishPath: computeLandingPath(),
    start,
    begin,
    advance,
    back,
    exitResume,
    skipTour,
    notNow,
    finish,
    setCoachmarkRect,
  }

  return <TourContext.Provider value={value}>{children}</TourContext.Provider>
}
