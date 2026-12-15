import * as React from "react"
import { Check, Clock3, Move, TriangleAlert } from "lucide-react"
import { getStatusMeta } from "@/features/appointments"
import {
  DRAG_ACTIVATION_PX,
  TOUCH_HOLD_MS,
  clampMinutes,
  formatDragDuration,
  hasPassedThreshold,
  resolveMoveRange,
  snapMinutesToInterval,
  validateDragRange,
  type DragInvalidReason,
  type DragRangeAppointment,
} from "@/features/appointments"
import {
  CLINIC_TIMEZONE,
  formatDateIN,
  formatMinutes12h,
} from "@/shared/lib/date"
import { useSpringValue } from "@/shared/lib/spring"
import { cn } from "@/shared/lib/utils"
import { Badge } from "@/shared/ui/primitives/badge"
import { Button } from "@/shared/ui/primitives/button"
import {
  DEMO_DAY_CLOSE_MINUTES,
  DEMO_DAY_DURATION_MINUTES,
  DEMO_DAY_OPEN_MINUTES,
  DEMO_DAY_SLOT_MINUTES,
  DEMO_DRAG_FIXED,
  DEMO_DRAG_FIXED_ID,
  DEMO_DRAG_TARGET,
  DEMO_DRAG_TARGET_ID,
  DEMO_EXAMPLE_DAY_LABEL,
  DEMO_LABEL,
  DEMO_NOW_MINUTES,
  DEMO_TODAY_KEY,
} from "./demo-data"

/**
 * Chapter 5 — signature drag moment (simplified single day column).
 *
 * Reproduces the production TimeGrid move grammar with the real pure
 * helpers/constants from calendar-drag.ts (DRAG_ACTIVATION_PX,
 * TOUCH_HOLD_MS, resolveMoveRange, snapMinutesToInterval,
 * validateDragRange, formatDragDuration): 4px mouse activation, 220ms
 * touch hold, origin placeholder, snapped destination outline with a
 * live tabular range label, destructive invalid state, Escape /
 * pointercancel / blur snap-back, and a 150ms settling transition
 * (instant under reduced motion). Practice hours are 09:00–18:00.
 *
 * Safety: this file imports NO save/update/mutation functions, no
 * supabase client and no query client. A successful demo move only
 * updates local useState (movedStart); it is structurally incapable of
 * calling production mutations. All appointments are fictional samples.
 */

const OPEN_MINUTES = DEMO_DAY_OPEN_MINUTES
const CLOSE_MINUTES = DEMO_DAY_CLOSE_MINUTES
const SLOT_MINUTES = DEMO_DAY_SLOT_MINUTES
const DURATION_MINUTES = DEMO_DAY_DURATION_MINUTES
const GRID_MINUTES = CLOSE_MINUTES - OPEN_MINUTES
const INITIAL_START = DEMO_DRAG_TARGET.startMinutes
/** Desktop mirrors production PIXELS_PER_MINUTE (1.6); mobile is larger. */
const DESKTOP_PPM = 1.6
const MOBILE_PPM = 2.0

const DEMO_WEEKDAY_LABEL = new Intl.DateTimeFormat("en-IN", {
  timeZone: CLINIC_TIMEZONE,
  weekday: "long",
}).format(new Date(`${DEMO_TODAY_KEY}T12:00:00+05:30`))

function pixelsPerMinuteForWidth(width: number): number {
  return width < 640 ? MOBILE_PPM : DESKTOP_PPM
}

function initialPpm(): number {
  return typeof window !== "undefined"
    ? pixelsPerMinuteForWidth(window.innerWidth)
    : DESKTOP_PPM
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  )
}

function shortInvalidLabel(reason: DragInvalidReason | null): string {
  switch (reason) {
    case "past":
      return "In the past"
    case "overlap":
      return "Overlaps another appointment"
    case "outside-hours":
      return "Outside clinic hours"
    case "too-short":
      return "Too short"
    case "cross-midnight":
      return "Past midnight"
    default:
      return "Unavailable"
  }
}

function rangeLabel(startMinutes: number): string {
  return `${formatMinutes12h(startMinutes)}–${formatMinutes12h(startMinutes + DURATION_MINUTES)}`
}

type DemoDragPhase = "pending" | "active" | "settling" | "snapback"

interface DemoDragState {
  pointerId: number
  pointerType: string
  phase: DemoDragPhase
  activated: boolean
  captureEl: HTMLElement | null
  originStart: number
  grabOffsetMinutes: number
  startX: number
  startY: number
  lastX: number
  lastY: number
  targetStart: number
  targetEnd: number
  valid: boolean
  invalidReason: DragInvalidReason | null
  invalidMessage: string | null
}

export function AppointmentDragDemo() {
  const uid = React.useId().replace(/:/g, "")
  const statusMeta = getStatusMeta("scheduled")

  const [movedStart, setMovedStart] = React.useState(INITIAL_START)
  const [selected, setSelected] = React.useState(false)
  const [success, setSuccess] = React.useState(false)
  const [invalidMessage, setInvalidMessage] = React.useState<string | null>(
    null,
  )
  const [announcement, setAnnouncement] = React.useState("")
  const [drag, setDrag] = React.useState<DemoDragState | null>(null)
  const [ppm, setPpm] = React.useState(initialPpm)
  const [pickerOpen, setPickerOpen] = React.useState(false)
  const [pickerStart, setPickerStart] = React.useState(INITIAL_START)
  const [checkScale, setCheckScaleTarget] = useSpringValue(0, "pop")

  const movedStartRef = React.useRef(INITIAL_START)
  const dragRef = React.useRef<DemoDragState | null>(null)
  const ppmRef = React.useRef(ppm)
  const announcementAltRef = React.useRef(false)
  const columnRef = React.useRef<HTMLDivElement | null>(null)
  const scrollRef = React.useRef<HTMLDivElement | null>(null)
  const pillRef = React.useRef<HTMLButtonElement | null>(null)
  const pickerSelectRef = React.useRef<HTMLSelectElement | null>(null)
  const holdTimerRef = React.useRef<number | null>(null)
  const settleTimerRef = React.useRef<number | null>(null)
  const suppressTimerRef = React.useRef<number | null>(null)
  const suppressClickRef = React.useRef(false)

  const announce = React.useCallback((message: string) => {
    announcementAltRef.current = !announcementAltRef.current
    setAnnouncement(
      announcementAltRef.current ? `${message}\u00A0` : message,
    )
  }, [])

  const setDragBoth = React.useCallback((next: DemoDragState | null) => {
    dragRef.current = next
    setDrag(next)
  }, [])

  const clearHoldTimer = React.useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current)
      holdTimerRef.current = null
    }
  }, [])

  const clearSettleTimer = React.useCallback(() => {
    if (settleTimerRef.current !== null) {
      window.clearTimeout(settleTimerRef.current)
      settleTimerRef.current = null
    }
  }, [])

  const suppressNextClick = React.useCallback(() => {
    suppressClickRef.current = true
    if (suppressTimerRef.current !== null) {
      window.clearTimeout(suppressTimerRef.current)
    }
    suppressTimerRef.current = window.setTimeout(() => {
      suppressClickRef.current = false
      suppressTimerRef.current = null
    }, 700)
  }, [])

  const releaseDragCapture = React.useCallback((state: DemoDragState) => {
    try {
      const el = state.captureEl
      if (el && el.hasPointerCapture(state.pointerId)) {
        el.releasePointerCapture(state.pointerId)
      }
    } catch {
      // Pointer already released (e.g. pointerup retargeting).
    }
  }, [])

  /** Unmount: no timers leak; any in-flight drag state is dropped. */
  React.useEffect(() => {
    return () => {
      clearHoldTimer()
      clearSettleTimer()
      if (suppressTimerRef.current !== null) {
        window.clearTimeout(suppressTimerRef.current)
        suppressTimerRef.current = null
      }
      dragRef.current = null
      suppressClickRef.current = false
    }
  }, [clearHoldTimer, clearSettleTimer])

  const dayRanges = React.useCallback((): DragRangeAppointment[] => [
    {
      id: DEMO_DRAG_FIXED_ID,
      startMinutes: DEMO_DRAG_FIXED.startMinutes,
      endMinutes: DEMO_DRAG_FIXED.endMinutes,
      status: "scheduled",
      label: DEMO_DRAG_FIXED.patientName,
    },
    {
      id: DEMO_DRAG_TARGET_ID,
      startMinutes: movedStartRef.current,
      endMinutes: movedStartRef.current + DURATION_MINUTES,
      status: "scheduled",
      label: DEMO_DRAG_TARGET.patientName,
    },
  ], [])

  const validateCandidate = React.useCallback(
    (startMinutes: number) =>
      validateDragRange({
        date: DEMO_TODAY_KEY,
        startMinutes,
        endMinutes: startMinutes + DURATION_MINUTES,
        openingMinutes: OPEN_MINUTES,
        closingMinutes: CLOSE_MINUTES,
        minDurationMinutes: SLOT_MINUTES,
        todayStr: DEMO_TODAY_KEY,
        // Practice day is clock-independent by design: the past-rule is
        // neutralised (now = midnight) so only hours/overlap are taught.
        nowMinutes: 0,
        dayAppointments: dayRanges(),
        excludeAppointmentId: DEMO_DRAG_TARGET_ID,
      }),
    [dayRanges],
  )

  const pointerMinutesAt = React.useCallback((clientY: number): number => {
    const column = columnRef.current
    if (!column) return OPEN_MINUTES
    const rect = column.getBoundingClientRect()
    return OPEN_MINUTES + (clientY - rect.top) / ppmRef.current
  }, [])

  const computeDragTarget = React.useCallback(
    (clientY: number, grabOffsetMinutes: number) => {
      const pointerMinutes = pointerMinutesAt(clientY)
      const rawStart = pointerMinutes - grabOffsetMinutes
      let range: { startMinutes: number; endMinutes: number }
      if (
        rawStart >= OPEN_MINUTES &&
        rawStart + DURATION_MINUTES <= CLOSE_MINUTES
      ) {
        range = resolveMoveRange({
          pointerMinutes,
          grabOffsetMinutes,
          durationMinutes: DURATION_MINUTES,
          intervalMinutes: SLOT_MINUTES,
          openingMinutes: OPEN_MINUTES,
          closingMinutes: CLOSE_MINUTES,
        })
      } else {
        // Pointer beyond the practice hours: keep the snapped (unclamped)
        // candidate so validateDragRange can teach the outside-hours rule,
        // exactly like the production destination outline does for resize.
        const start = snapMinutesToInterval(
          rawStart,
          SLOT_MINUTES,
          OPEN_MINUTES,
        )
        range = { startMinutes: start, endMinutes: start + DURATION_MINUTES }
      }
      const validation = validateCandidate(range.startMinutes)
      return {
        targetStart: range.startMinutes,
        targetEnd: range.endMinutes,
        valid: validation.valid,
        invalidReason: validation.reason,
        invalidMessage: validation.message,
      }
    },
    [pointerMinutesAt, validateCandidate],
  )

  /** Local-only commit: updates demo state. No mutation, no callbacks. */
  const finalizeMove = React.useCallback(
    (startMinutes: number) => {
      movedStartRef.current = startMinutes
      setMovedStart(startMinutes)
      setSelected(false)
      setInvalidMessage(null)
      setPickerOpen(false)
      setSuccess(true)
      setCheckScaleTarget(1)
      announce(
        `Moved to ${rangeLabel(startMinutes)}. In Calendar, this keeps the same length and checks that the new time is free.`,
      )
    },
    [announce, setCheckScaleTarget],
  )

  const startSnapback = React.useCallback(
    (state: DemoDragState) => {
      setDragBoth({ ...state, phase: "snapback" })
      clearSettleTimer()
      const delay = prefersReducedMotion() ? 0 : 150
      settleTimerRef.current = window.setTimeout(() => {
        settleTimerRef.current = null
        if (dragRef.current?.pointerId === state.pointerId) setDragBoth(null)
      }, delay)
    },
    [clearSettleTimer, setDragBoth],
  )

  const cancelDrag = React.useCallback(() => {
    const state = dragRef.current
    if (!state || state.phase === "settling" || state.phase === "snapback") {
      return
    }
    clearHoldTimer()
    if (!state.activated) {
      setDragBoth(null)
      return
    }
    suppressNextClick()
    releaseDragCapture(state)
    announce("Move cancelled. Nothing changed.")
    startSnapback(state)
  }, [
    announce,
    clearHoldTimer,
    releaseDragCapture,
    startSnapback,
    suppressNextClick,
    setDragBoth,
  ])

  const handleDrop = React.useCallback(
    (pointerId: number) => {
      const state = dragRef.current
      if (!state || state.pointerId !== pointerId) return
      if (state.phase === "settling" || state.phase === "snapback") return
      clearHoldTimer()
      if (!state.activated) {
        setDragBoth(null)
        return
      }
      suppressNextClick()
      releaseDragCapture(state)
      if (!state.valid) {
        setInvalidMessage(
          state.invalidMessage ?? "That time is not available.",
        )
        announce(
          `${shortInvalidLabel(state.invalidReason)}. Move cancelled. Nothing changed.`,
        )
        startSnapback(state)
        return
      }
      if (state.targetStart === state.originStart) {
        announce("Move cancelled. Nothing changed.")
        startSnapback(state)
        return
      }
      setDragBoth({ ...state, phase: "settling" })
      clearSettleTimer()
      const delay = prefersReducedMotion() ? 0 : 150
      const targetStart = state.targetStart
      settleTimerRef.current = window.setTimeout(() => {
        settleTimerRef.current = null
        if (dragRef.current?.pointerId !== pointerId) return
        finalizeMove(targetStart)
        setDragBoth(null)
      }, delay)
    },
    [
      announce,
      clearHoldTimer,
      clearSettleTimer,
      finalizeMove,
      releaseDragCapture,
      setDragBoth,
      startSnapback,
      suppressNextClick,
    ],
  )

  const activateDrag = React.useCallback(
    (pointerId: number) => {
      const state = dragRef.current
      if (!state || state.activated || state.pointerId !== pointerId) return
      try {
        state.captureEl?.setPointerCapture(pointerId)
      } catch {
        // Pointer already gone; window pointerup fallback still ends it.
      }
      setDragBoth({ ...state, activated: true, phase: "active" })
      const target = computeDragTarget(state.lastY, state.grabOffsetMinutes)
      const current = dragRef.current
      if (current && target) {
        setDragBoth({ ...current, ...target })
      }
    },
    [computeDragTarget, setDragBoth],
  )

  // Escape / pointercancel / blur / stray pointerup while a drag is
  // pending or active (production TimeGrid fallback pattern).
  const dragPhase = drag?.phase
  React.useEffect(() => {
    if (dragPhase !== "pending" && dragPhase !== "active") return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return
      const state = dragRef.current
      if (!state || (state.phase !== "pending" && state.phase !== "active")) {
        return
      }
      event.preventDefault()
      cancelDrag()
    }
    const onWindowPointerUp = (event: PointerEvent) => {
      const state = dragRef.current
      if (!state || event.pointerId !== state.pointerId) return
      if (state.phase !== "pending" && state.phase !== "active") return
      handleDrop(event.pointerId)
    }
    const onWindowPointerCancel = (event: PointerEvent) => {
      const state = dragRef.current
      if (!state || event.pointerId !== state.pointerId) return
      if (state.phase !== "pending" && state.phase !== "active") return
      cancelDrag()
    }
    const onWindowBlur = () => {
      const state = dragRef.current
      if (!state || (state.phase !== "pending" && state.phase !== "active")) {
        return
      }
      cancelDrag()
    }
    window.addEventListener("keydown", onKeyDown)
    window.addEventListener("pointerup", onWindowPointerUp)
    window.addEventListener("pointercancel", onWindowPointerCancel)
    window.addEventListener("blur", onWindowBlur)
    return () => {
      window.removeEventListener("keydown", onKeyDown)
      window.removeEventListener("pointerup", onWindowPointerUp)
      window.removeEventListener("pointercancel", onWindowPointerCancel)
      window.removeEventListener("blur", onWindowBlur)
    }
  }, [cancelDrag, dragPhase, handleDrop])

  // Responsive demo grid: larger px-per-hour on small screens so the
  // 30-minute pill stays >= 44px tall (2.0 * 30 = 60px mobile).
  React.useEffect(() => {
    const onResize = () => {
      const next = pixelsPerMinuteForWidth(window.innerWidth)
      if (next === ppmRef.current) return
      ppmRef.current = next
      setPpm(next)
      if (dragRef.current?.activated) {
        cancelDrag()
      } else if (dragRef.current) {
        clearHoldTimer()
        setDragBoth(null)
      }
    }
    window.addEventListener("resize", onResize)
    return () => window.removeEventListener("resize", onResize)
  }, [cancelDrag, clearHoldTimer, setDragBoth])

  // Initial scroll: show the draggable pill near the top (production
  // TimeGrid scrolls so the current time is visible; demo anchors the pill).
  React.useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    el.scrollTop = Math.max(
      0,
      (INITIAL_START - OPEN_MINUTES - 60) * ppmRef.current,
    )
  }, [ppm])

  // Move focus into the picker when it opens.
  React.useEffect(() => {
    if (pickerOpen) pickerSelectRef.current?.focus()
  }, [pickerOpen])

  const handlePointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return
    if (dragRef.current) {
      // A fresh grab interrupts a snapback (the pill is visually returning
      // to its unchanged origin, so starting over is safe); a settling
      // commit is never interrupted.
      if (dragRef.current.phase !== "snapback") return
      clearSettleTimer()
      if (suppressTimerRef.current !== null) {
        window.clearTimeout(suppressTimerRef.current)
        suppressTimerRef.current = null
      }
      suppressClickRef.current = false
      setDragBoth(null)
    }
    const originStart = movedStartRef.current
    const pointerMinutes = pointerMinutesAt(event.clientY)
    const grabOffsetMinutes = clampMinutes(
      pointerMinutes - originStart,
      0,
      DURATION_MINUTES,
    )
    const state: DemoDragState = {
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      phase: "pending",
      activated: false,
      captureEl: event.currentTarget,
      originStart,
      grabOffsetMinutes,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      targetStart: originStart,
      targetEnd: originStart + DURATION_MINUTES,
      valid: true,
      invalidReason: null,
      invalidMessage: null,
    }
    setDragBoth(state)
    if (event.pointerType === "touch") {
      clearHoldTimer()
      holdTimerRef.current = window.setTimeout(() => {
        holdTimerRef.current = null
        activateDrag(event.pointerId)
      }, TOUCH_HOLD_MS)
    }
  }

  const handlePointerMove = (event: React.PointerEvent<HTMLButtonElement>) => {
    const state = dragRef.current
    if (!state || event.pointerId !== state.pointerId) return
    state.lastX = event.clientX
    state.lastY = event.clientY
    if (!state.activated) {
      if (state.pointerType === "touch") {
        // Moving before the hold means scroll intent (production rule).
        if (
          hasPassedThreshold(state.startX, state.startY, event.clientX, event.clientY, 10)
        ) {
          clearHoldTimer()
          setDragBoth(null)
        }
        return
      }
      if (
        !hasPassedThreshold(
          state.startX,
          state.startY,
          event.clientX,
          event.clientY,
          DRAG_ACTIVATION_PX,
        )
      ) {
        return
      }
      activateDrag(event.pointerId)
    }
    const current = dragRef.current
    if (!current?.activated || current.phase !== "active") return
    if (event.cancelable) event.preventDefault()
    const dy = event.clientY - current.startY
    if (pillRef.current) {
      pillRef.current.style.transform = `translateY(${dy}px)`
    }
    const target = computeDragTarget(event.clientY, current.grabOffsetMinutes)
    if (
      target.targetStart === current.targetStart &&
      target.targetEnd === current.targetEnd &&
      target.valid === current.valid &&
      target.invalidReason === current.invalidReason
    ) {
      return
    }
    setDragBoth({ ...current, ...target })
  }

  const handlePointerUp = (event: React.PointerEvent<HTMLButtonElement>) => {
    handleDrop(event.pointerId)
  }

  const handlePointerCancel = (
    event: React.PointerEvent<HTMLButtonElement>,
  ) => {
    const state = dragRef.current
    if (!state || event.pointerId !== state.pointerId) return
    if (state.phase === "settling" || state.phase === "snapback") return
    cancelDrag()
  }

  const handlePillClick = () => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false
      return
    }
    if (dragRef.current && !dragRef.current.activated) {
      clearHoldTimer()
      setDragBoth(null)
    }
    setSelected(true)
    setInvalidMessage(null)
    announce(
      "Drag me to a new time. Or use the arrow keys to move by 30 minutes, or the Move later button.",
    )
  }

  /** Shared move logic for the keyboard arrows and the inline picker. */
  const attemptMove = React.useCallback(
    (candidateStart: number): boolean => {
      if (candidateStart === movedStartRef.current) {
        announce(
          `Already at ${rangeLabel(candidateStart)}. Nothing changed.`,
        )
        return false
      }
      const validation = validateCandidate(candidateStart)
      if (!validation.valid) {
        const message =
          validation.message ?? "That time is not available."
        setInvalidMessage(message)
        announce(
          `${shortInvalidLabel(validation.reason)}: ${message}\u00A0Nothing changed.`,
        )
        return false
      }
      finalizeMove(candidateStart)
      return true
    },
    [announce, finalizeMove, validateCandidate],
  )

  const handlePillKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    const delta =
      event.key === "ArrowRight" || event.key === "ArrowDown"
        ? SLOT_MINUTES
        : event.key === "ArrowLeft" || event.key === "ArrowUp"
          ? -SLOT_MINUTES
          : null
    if (delta === null) return
    event.preventDefault()
    if (dragRef.current) return
    const candidate = movedStartRef.current + delta
    if (candidate < OPEN_MINUTES) {
      announce(
        `Already at the earliest practice time, ${formatMinutes12h(OPEN_MINUTES)}. Nothing changed.`,
      )
      return
    }
    if (candidate + DURATION_MINUTES > CLOSE_MINUTES) {
      announce(
        `Already at the latest practice time, ${rangeLabel(movedStartRef.current)}. Nothing changed.`,
      )
      return
    }
    attemptMove(candidate)
  }

  const handleTogglePicker = () => {
    if (!pickerOpen) setPickerStart(movedStartRef.current)
    setPickerOpen((open) => !open)
  }

  const handleApplyPicker = () => {
    const applied = attemptMove(pickerStart)
    if (applied) pillRef.current?.focus()
  }

  const handleCancelPicker = () => {
    setPickerOpen(false)
    announce("Move cancelled. Nothing changed.")
    pillRef.current?.focus()
  }

  const handleReset = () => {
    if (dragRef.current) return
    movedStartRef.current = INITIAL_START
    setMovedStart(INITIAL_START)
    setSuccess(false)
    setSelected(false)
    setInvalidMessage(null)
    setCheckScaleTarget(0)
    announce(
      `Practice time reset to ${rangeLabel(INITIAL_START)}. Nothing real changed.`,
    )
  }

  const pickerOptions = React.useMemo(() => {
    const options: number[] = []
    for (
      let start = OPEN_MINUTES;
      start + DURATION_MINUTES <= CLOSE_MINUTES;
      start += SLOT_MINUTES
    ) {
      options.push(start)
    }
    return options
  }, [])

  const displayStart = drag ? drag.originStart : movedStart
  const pillTop = (displayStart - OPEN_MINUTES) * ppm
  const pillHeight = DURATION_MINUTES * ppm

  // During "active" the transform is written straight to the DOM node in
  // the pointermove handler (production TimeGrid does the same), so React
  // re-renders at snap-step granularity never fight the continuous drag.
  let pillTransform: string | undefined
  if (drag?.phase === "settling") {
    pillTransform = `translateY(${(drag.targetStart - drag.originStart) * ppm}px)`
  } else if (drag?.phase === "snapback") {
    pillTransform = "translateY(0px)"
  }

  const showDestination =
    drag !== null && (drag.phase === "active" || drag.phase === "settling")
  const showOriginPlaceholder = drag !== null && drag.phase !== "pending"
  const activeInvalidMessage =
    drag?.phase === "active" && !drag.valid
      ? (drag.invalidMessage ?? "That time is not available.")
      : null

  const nowDisplayMinutes = clampMinutes(
    DEMO_NOW_MINUTES,
    OPEN_MINUTES,
    CLOSE_MINUTES,
  )

  const hourMarks = React.useMemo(() => {
    const hours: number[] = []
    for (let hour = OPEN_MINUTES / 60; hour < CLOSE_MINUTES / 60; hour++) {
      hours.push(hour)
    }
    return hours
  }, [])

  const fixedMeta = statusMeta

  return (
    <div
      className="flex flex-col gap-3"
      // While a drag is actually active, Escape belongs to this demo
      // (it cancels the drag); the layout checks this marker and
      // defers instead of skipping the tour. Idle Escape skips.
      data-onboarding-drag-active={
        drag?.activated && drag.phase === "active" ? "true" : undefined
      }
    >
      <h1
        data-onboarding-heading
        tabIndex={-1}
        className="font-heading text-xl leading-tight font-semibold tracking-[-0.01em] text-foreground focus:outline-none sm:text-2xl"
      >
        Drag to reschedule
      </h1>
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center rounded-full bg-primary-soft px-2.5 py-1 text-xs font-semibold text-primary-hover ring-1 ring-primary/25 ring-inset">
          {DEMO_EXAMPLE_DAY_LABEL}
        </span>
        <Badge variant="secondary" dot>
          {DEMO_LABEL}
        </Badge>
      </div>

      <p className="text-sm leading-5 text-text-muted">
        Drag the {DEMO_DRAG_TARGET.patientName} practice appointment to a
        new time. Nothing real changes.
      </p>

      <div className="overflow-hidden rounded-lg border border-border bg-surface">
        <div className="grid grid-cols-[64px_minmax(0,1fr)] border-b border-border bg-surface">
          <div className="border-r border-border bg-surface" />
          <div className="flex h-[58px] items-center justify-center gap-2 border-r border-border bg-primary/[0.035]">
            <span className="text-[11px] font-medium tracking-wide text-text-muted uppercase">
              {DEMO_WEEKDAY_LABEL}
            </span>
            <span className="flex size-8 items-center justify-center rounded-full bg-primary text-section font-semibold text-on-primary tabular-nums">
              {Number(DEMO_TODAY_KEY.split("-")[2] ?? 0)}
            </span>
            <span className="text-xs text-text-muted tabular-nums">
              {formatDateIN(DEMO_TODAY_KEY)}
            </span>
          </div>
        </div>

        <div
          ref={scrollRef}
          role="region"
          aria-label="Practice day timeline (scrollable)"
          tabIndex={0}
          className="calendar-time-scroll max-h-[440px] overflow-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <div className="relative flex" style={{ height: GRID_MINUTES * ppm }}>
            <div className="relative w-16 shrink-0 border-r border-border bg-surface">
              {hourMarks.map((hour) => (
                <div
                  key={hour}
                  aria-hidden="true"
                  className="absolute inset-x-0 border-b border-border/45"
                  style={{
                    top: (hour * 60 - OPEN_MINUTES) * ppm,
                    height: 60 * ppm,
                  }}
                >
                  <span className="absolute top-1 right-1.5 px-0.5 text-[10px] whitespace-nowrap text-muted-foreground tabular-nums sm:text-kicker">
                    {formatMinutes12h(hour * 60)}
                  </span>
                </div>
              ))}
            </div>

            <div
              ref={columnRef}
              data-demo-date={DEMO_TODAY_KEY}
              className="relative flex-1 bg-primary/[0.025]"
            >
              {pickerOptions.map((start) => (
                <div
                  key={start}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 border-b border-dashed border-border/40"
                  style={{
                    top: (start - OPEN_MINUTES) * ppm,
                    height: SLOT_MINUTES * ppm,
                  }}
                />
              ))}
              {hourMarks.slice(1).map((hour) => (
                <div
                  key={hour}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 border-t border-border/55"
                  style={{ top: (hour * 60 - OPEN_MINUTES) * ppm }}
                />
              ))}

              <div
                aria-hidden="true"
                className="pointer-events-none absolute right-0 left-0 z-[5] border-t-2 border-primary"
                style={{ top: (nowDisplayMinutes - OPEN_MINUTES) * ppm }}
              >
                <span className="absolute -top-[5px] -left-1 size-2 rounded-full bg-primary" />
              </div>

              <span className="sr-only">
                Practice day, {formatDateIN(DEMO_TODAY_KEY)}.{" "}
                {DEMO_DRAG_FIXED.patientName},{" "}
                {rangeLabel(DEMO_DRAG_FIXED.startMinutes)},{" "}
                {DEMO_DRAG_FIXED.reason}. {DEMO_DRAG_TARGET.patientName} is
                draggable.
              </span>

              {showOriginPlaceholder && drag && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute z-[15] rounded-md border border-dashed border-border-strong bg-muted/50"
                  style={{
                    top: (drag.originStart - OPEN_MINUTES) * ppm,
                    height: pillHeight,
                    left: "3px",
                    right: "6px",
                  }}
                />
              )}

              {showDestination && drag && (
                <div
                  aria-hidden="true"
                  className={cn(
                    "pointer-events-none absolute right-1.5 left-1.5 z-20 rounded-md border border-dashed",
                    drag.valid
                      ? "border-primary bg-primary/10"
                      : "border-destructive bg-destructive/10",
                  )}
                  style={{
                    top: (drag.targetStart - OPEN_MINUTES) * ppm + 2,
                    height: Math.max(18, pillHeight - 4),
                  }}
                >
                  <span
                    className={cn(
                      "absolute top-1 left-1.5 flex flex-wrap gap-x-1 text-[10px] font-semibold tabular-nums",
                      !drag.valid && "text-destructive",
                    )}
                  >
                    {formatMinutes12h(drag.targetStart)}–
                    {formatMinutes12h(drag.targetEnd)} ·{" "}
                    {formatDragDuration(
                      drag.targetEnd - drag.targetStart,
                    )}
                    {!drag.valid && (
                      <span>
                        · {shortInvalidLabel(drag.invalidReason)}
                      </span>
                    )}
                  </span>
                </div>
              )}

              <div
                aria-hidden="true"
                className={cn(
                  "absolute z-10 flex flex-col items-start overflow-hidden rounded-md border-l-[3px] px-2 py-1 text-left text-xs leading-tight select-none",
                  fixedMeta.tone,
                )}
                style={{
                  top: (DEMO_DRAG_FIXED.startMinutes - OPEN_MINUTES) * ppm,
                  height: pillHeight,
                  left: "3px",
                  right: "6px",
                  borderLeftColor: fixedMeta.fg,
                  boxShadow: `0 1px 1px rgb(39 45 53 / 0.08), inset 0 0 0 1px color-mix(in srgb, ${fixedMeta.fg} 32%, transparent)`,
                }}
              >
                <span className="flex w-full items-center gap-1.5 font-semibold">
                  <span
                    className="size-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: fixedMeta.fg }}
                  />
                  <span className="truncate">
                    {DEMO_DRAG_FIXED.patientName}
                  </span>
                </span>
                <span className="w-full truncate text-[10px] tabular-nums opacity-80">
                  {rangeLabel(DEMO_DRAG_FIXED.startMinutes)} · OP{" "}
                  {DEMO_DRAG_FIXED.patientOp} · {DEMO_DRAG_FIXED.reason}
                </span>
              </div>

              <button
                ref={pillRef}
                type="button"
                data-demo-draggable={DEMO_DRAG_TARGET_ID}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerCancel}
                onClick={handlePillClick}
                onKeyDown={handlePillKeyDown}
                aria-label={`${DEMO_DRAG_TARGET.patientName}, ${formatMinutes12h(displayStart)} to ${formatMinutes12h(displayStart + DURATION_MINUTES)}, Scheduled, ${DEMO_LABEL}. Drag to a new time, or use the arrow keys to move by 30 minutes.`}
                aria-describedby={`${uid}-status`}
                aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
                className={cn(
                  "group absolute z-10 flex flex-col items-start overflow-hidden rounded-md border-l-[3px] px-2 py-1 text-left text-xs leading-tight shadow-elev-1 transition-[background-color,box-shadow] duration-150 ease-[var(--ease-out)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
                  statusMeta.tone,
                  selected && "ring-2 ring-primary ring-offset-1",
                  drag?.activated
                    ? "z-30 shadow-elev-3"
                    : "cursor-grab touch-pan-y select-none",
                  drag?.phase === "active" && "touch-none cursor-grabbing",
                  (drag?.phase === "settling" || drag?.phase === "snapback") &&
                    "transition-transform duration-150 ease-[var(--ease-out)] motion-reduce:transition-none",
                  drag?.phase === "active" &&
                    !drag.valid &&
                    "ring-2 ring-destructive ring-offset-1",
                )}
                style={{
                  top: pillTop,
                  height: pillHeight,
                  left: "3px",
                  right: "6px",
                  borderLeftColor: statusMeta.fg,
                  boxShadow: `0 1px 1px rgb(39 45 53 / 0.08), inset 0 0 0 1px color-mix(in srgb, ${statusMeta.fg} 32%, transparent)`,
                  ...(pillTransform ? { transform: pillTransform } : {}),
                  ...(drag?.phase === "active"
                    ? { transition: "none" }
                    : {}),
                }}
              >
                <span className="flex w-full items-center gap-1.5 font-semibold">
                  <span
                    aria-hidden="true"
                    className="size-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: statusMeta.fg }}
                  />
                  <span className="truncate">
                    {DEMO_DRAG_TARGET.patientName}
                  </span>
                </span>
                <span className="w-full truncate text-[10px] tabular-nums opacity-80">
                  {rangeLabel(displayStart)} · OP {DEMO_DRAG_TARGET.patientOp}{" "}
                  · {DEMO_DRAG_TARGET.reason}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <div
        id={`${uid}-status`}
        className="flex min-h-[52px] items-start gap-2.5"
      >
        {(activeInvalidMessage ?? invalidMessage) ? (
          <>
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-danger-soft text-danger-text">
              <TriangleAlert aria-hidden="true" className="size-5" />
            </span>
            <div className="min-w-0">
              <p className="text-sm leading-5 font-medium text-danger-text">
                {activeInvalidMessage ?? invalidMessage}
              </p>
              <p className="text-xs leading-4 text-text-muted">
                That slot stays unchanged — release back, or pick another
                time.
              </p>
            </div>
          </>
        ) : drag?.phase === "active" ? (
          <>
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary-hover">
              <Move aria-hidden="true" className="size-5" />
            </span>
            <p className="text-sm leading-5 text-foreground tabular-nums">
              {formatMinutes12h(drag.targetStart)}–
              {formatMinutes12h(drag.targetEnd)} ·{" "}
              {formatDragDuration(drag.targetEnd - drag.targetStart)}
            </p>
          </>
        ) : success ? (
          <>
            <span
              aria-hidden="true"
              className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-success-soft text-success-text"
              style={{
                transform: `scale(${Math.max(0, checkScale)})`,
                opacity: Math.min(1, Math.max(0, checkScale)),
              }}
            >
              <Check className="size-5" />
            </span>
            <div className="min-w-0">
              <p className="text-sm leading-5 font-semibold text-foreground tabular-nums">
                {rangeLabel(movedStart)}
              </p>
              <p className="text-sm leading-5 text-text-muted">
                Moved. In Calendar, this keeps the same length and checks
                that the new time is free.
              </p>
            </div>
          </>
        ) : selected ? (
          <>
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary-hover">
              <Move aria-hidden="true" className="size-5" />
            </span>
            <div className="min-w-0">
              <p className="text-sm leading-5 font-medium text-foreground">
                Drag me to a new time
              </p>
              <p className="text-xs leading-4 text-text-muted">
                Or focus me and use the arrow keys, or use Move later below.
              </p>
            </div>
          </>
        ) : (
          <>
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface-low text-text-muted">
              <Clock3 aria-hidden="true" className="size-5" />
            </span>
            <p className="text-sm leading-5 text-text-muted">
              Try dragging {DEMO_DRAG_TARGET.patientName} onto{" "}
              {DEMO_DRAG_FIXED.patientName} to see how Calendar blocks an
              overlap.
            </p>
          </>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          aria-expanded={pickerOpen}
          aria-controls={`${uid}-picker`}
          onClick={handleTogglePicker}
        >
          Move later
        </Button>
        {movedStart !== INITIAL_START && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleReset}
          >
            Reset practice time
          </Button>
        )}
        <p className="w-full text-xs leading-4 text-text-muted sm:w-auto sm:flex-1">
          Keyboard: focus the appointment, then use ←, →, ↑ or ↓ to move by
          30 minutes.
        </p>
      </div>

      {pickerOpen && (
        <div
          id={`${uid}-picker`}
          className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-3.5 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-200"
        >
          <div>
            <label
              htmlFor={`${uid}-picker-select`}
              className="text-sm font-medium text-foreground"
            >
              New practice time for {DEMO_DRAG_TARGET.patientName}
            </label>
            <select
              id={`${uid}-picker-select`}
              ref={pickerSelectRef}
              value={pickerStart}
              onChange={(event) =>
                setPickerStart(Number(event.currentTarget.value))
              }
              className="mt-1.5 h-11 w-full rounded-md border border-border-standard bg-surface px-2.5 text-sm text-foreground tabular-nums focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none pointer-coarse:min-h-11"
            >
              {pickerOptions.map((start) => (
                <option key={start} value={start}>
                  {rangeLabel(start)}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" onClick={handleApplyPicker}>
              Apply move
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleCancelPicker}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}

      <span aria-live="polite" className="sr-only">
        {announcement}
      </span>
    </div>
  )
}
