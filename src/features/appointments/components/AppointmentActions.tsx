import * as React from "react"
import { Link } from "react-router"
import {
  Ban,
  CalendarClock,
  CalendarPlus,
  CheckCircle2,
  Clock3,
  Ellipsis,
  Eye,
  Flag,
  Pencil,
  RotateCcw,
  Stethoscope,
  UserRound,
  UserX,
  type LucideIcon,
} from "lucide-react"
import {
  ConfirmDialog,
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
} from "@/shared/ui/composites"
import { Button } from "@/shared/ui/primitives/button"
import { currentEpochMs } from "@/shared/lib/date"
import { cn } from "@/shared/lib/utils"
import {
  isValidInviteEmail,
  type AppointmentStatus,
  type NormalizedAppointment as CalendarAppointment,
} from "@/features/appointments/api/appointments"
import { getStatusMeta } from "@/features/appointments/api/status"
import {
  appointmentRangeMinutes,
  formatDragDuration,
  isCalendarAppointmentDraggable,
} from "./calendar-drag"

/**
 * Shared appointment actions (single source of truth) for the calendar
 * hover card, overflow (touch/keyboard) menu and context menu.
 *
 * Every action delegates to an EXISTING CalendarPage handler passed in
 * `caps` — this module introduces no new mutation paths. Eligibility
 * mirrors AppointmentDetailsContent exactly:
 * - startVisit: scheduled, not past-due, canStartVisit (the details dialog
 *   splits this into a primary button for today and a secondary one for
 *   other days; the union is the same condition).
 * - recordVisit: completed, no linked visit, canStartVisit.
 * - resolve: scheduled and past-due.
 * - complete / markNoShow / cancel: scheduled and not past-due.
 * - bookFollowUp: the details dialog's follow-up booking (completed →
 *   "Book follow-up", cancelled → "Book again", no_show →
 *   "Reschedule"), via the same prefilled-dialog handler.
 * - retryInvitation: invitation failed/pending for a scheduled/cancelled
 *   appointment with a valid email, plus the details dialog's
 *   send-invitation case (scheduled, not_sent, valid email) — same
 *   handler, labelled "Send invitation".
 * Backend verdicts are honoured: completed is terminal and cancelled /
 * no_show reinstatement is unsupported, so no reinstate actions exist.
 */

export type AppointmentActionId =
  | "viewDetails"
  | "edit"
  | "reschedule"
  | "startVisit"
  | "recordVisit"
  | "resolve"
  | "complete"
  | "markNoShow"
  | "cancel"
  | "retryInvitation"
  | "openPatient"
  | "bookFollowUp"

export interface AppointmentAction {
  id: AppointmentActionId
  label: string
  icon: LucideIcon
  tone?: "danger"
  visible: boolean
  disabled?: boolean
  /** Present for openPatient, which renders as a router Link. */
  href?: string
  run?: () => void
}

export interface AppointmentActionCaps {
  /** Opens the appointment details (existing onSelect). */
  onSelect?: (appointment: CalendarAppointment) => void
  /** Opens the existing edit/reschedule dialog. */
  onEdit?: (appointment: CalendarAppointment) => void
  /** Opens the consultation workspace (existing onStartVisit). */
  onStartVisit?: (appointment: CalendarAppointment) => void
  /** Opens past-due resolution options (existing onResolve). */
  onResolve?: (appointment: CalendarAppointment) => void
  /** Applies a status transition for a specific appointment. */
  onStatusChange?: (appointment: CalendarAppointment, status: AppointmentStatus) => void
  /** Retries/sends the calendar invitation for a specific appointment. */
  onRetryInvitation?: (appointment: CalendarAppointment) => void
  /** Opens the prefilled follow-up/rebooking dialog (details-dialog parity). */
  onBookFollowUp?: (appointment: CalendarAppointment) => void
  canStartVisit?: boolean
  canViewPatients?: boolean
  /** A status transition is in flight; status actions render disabled. */
  saving?: boolean
  /** An invitation retry is in flight; the retry action renders disabled. */
  retryingInvitation?: boolean
}

function isPastDue(appointment: CalendarAppointment, nowMs: number): boolean {
  return (
    appointment.status === "scheduled" &&
    new Date(appointment.end_at).getTime() <= nowMs
  )
}

export function getAppointmentActions(
  appointment: CalendarAppointment,
  caps: AppointmentActionCaps,
  nowMs: number = currentEpochMs(),
): AppointmentAction[] {
  const pastDue = isPastDue(appointment, nowMs)
  const scheduled = appointment.status === "scheduled"
  const draggable = isCalendarAppointmentDraggable(appointment, nowMs)
  const validEmail = isValidInviteEmail(appointment.patient_email)
  const canRetryInvitation =
    validEmail &&
    (appointment.status === "scheduled" || appointment.status === "cancelled") &&
    (appointment.invitation_status === "failed" ||
      appointment.invitation_status === "pending")
  // Details-dialog parity: a scheduled appointment whose invitation
  // was never sent offers "Send invitation" there; the overflow menu
  // must not come up short against the dialog it duplicates.
  const canSendInvitation =
    validEmail &&
    scheduled &&
    appointment.invitation_status === "not_sent"
  const saving = Boolean(caps.saving)

  return [
    {
      id: "viewDetails",
      label: "View details",
      icon: Eye,
      visible: Boolean(caps.onSelect),
      run: () => caps.onSelect?.(appointment),
    },
    {
      id: "startVisit",
      label: "Start visit",
      icon: Stethoscope,
      visible:
        scheduled &&
        !pastDue &&
        Boolean(caps.canStartVisit) &&
        Boolean(caps.onStartVisit),
      run: () => caps.onStartVisit?.(appointment),
    },
    {
      id: "recordVisit",
      label: "Record visit",
      icon: Stethoscope,
      visible:
        appointment.status === "completed" &&
        !appointment.visit_id &&
        Boolean(caps.canStartVisit) &&
        Boolean(caps.onStartVisit),
      run: () => caps.onStartVisit?.(appointment),
    },
    {
      id: "resolve",
      label: "Resolve",
      icon: Flag,
      visible: scheduled && pastDue && Boolean(caps.onResolve),
      run: () => caps.onResolve?.(appointment),
    },
    {
      // Same edit dialog as `edit`; labelled Reschedule when the
      // appointment is draggable (scheduled, no visit, not yet ended).
      id: "reschedule",
      label: "Reschedule",
      icon: CalendarClock,
      visible: draggable && Boolean(caps.onEdit),
      run: () => caps.onEdit?.(appointment),
    },
    {
      // Merged with reschedule above: exactly one of edit/reschedule is
      // visible, since both open the same dialog. Edit covers scheduled
      // appointments the drag predicate excludes (past-due, visit-linked).
      id: "edit",
      label: "Edit",
      icon: Pencil,
      visible: scheduled && !draggable && Boolean(caps.onEdit),
      run: () => caps.onEdit?.(appointment),
    },
    {
      id: "complete",
      label: "Complete without visit",
      icon: CheckCircle2,
      visible: scheduled && !pastDue && Boolean(caps.onStatusChange),
      disabled: saving,
      run: () => {
        if (!saving) caps.onStatusChange?.(appointment, "completed")
      },
    },
    {
      id: "retryInvitation",
      label:
        appointment.status === "cancelled"
          ? "Retry cancellation"
          : appointment.invitation_status === "not_sent"
            ? "Send invitation"
            : "Retry invitation",
      icon: RotateCcw,
      visible:
        (canRetryInvitation || canSendInvitation) &&
        Boolean(caps.onRetryInvitation),
      disabled: Boolean(caps.retryingInvitation) || saving,
      run: () => {
        if (!caps.retryingInvitation && !saving)
          caps.onRetryInvitation?.(appointment)
      },
    },
    {
      id: "markNoShow",
      label: "Mark no-show",
      icon: UserX,
      visible: scheduled && !pastDue && Boolean(caps.onStatusChange),
      disabled: saving,
      run: () => {
        if (!saving) caps.onStatusChange?.(appointment, "no_show")
      },
    },
    {
      id: "openPatient",
      label: "View patient",
      icon: UserRound,
      visible: Boolean(caps.canViewPatients) && Boolean(appointment.patient_id),
      href: `/patients/${appointment.patient_id}`,
    },
    {
      // Details-dialog parity (labels mirror AppointmentDetailsContent):
      // completed → Book follow-up, cancelled → Book again,
      // no_show → Reschedule. Deliberately absent from the hover-card
      // PRIMARY priority — in the dialog it is never the primary verb.
      id: "bookFollowUp",
      label:
        appointment.status === "cancelled"
          ? "Book again"
          : appointment.status === "no_show"
            ? "Reschedule"
            : "Book follow-up",
      icon: CalendarPlus,
      visible:
        (appointment.status === "completed" ||
          appointment.status === "cancelled" ||
          appointment.status === "no_show") &&
        Boolean(caps.onBookFollowUp),
      run: () => caps.onBookFollowUp?.(appointment),
    },
    {
      id: "cancel",
      label: "Cancel appointment",
      icon: Ban,
      tone: "danger",
      visible: scheduled && !pastDue && Boolean(caps.onStatusChange),
      disabled: saving,
      // Renderers route this through a confirmation (mirroring the
      // details dialog) instead of calling run() directly.
      run: () => caps.onStatusChange?.(appointment, "cancelled"),
    },
  ]
}

/** Priority order for the single contextual (primary) action. */
const PRIMARY_ACTION_PRIORITY: AppointmentActionId[] = [
  "recordVisit",
  "startVisit",
  "resolve",
  "reschedule",
  "edit",
  "retryInvitation",
  "viewDetails",
  "openPatient",
  "complete",
  "markNoShow",
]

export function getPrimaryAppointmentAction(
  appointment: CalendarAppointment,
  caps: AppointmentActionCaps,
  nowMs: number = currentEpochMs(),
): AppointmentAction | null {
  const actions = getAppointmentActions(appointment, caps, nowMs)
  for (const id of PRIMARY_ACTION_PRIORITY) {
    const action = actions.find((item) => item.id === id && item.visible)
    if (action) return action
  }
  return null
}

function invitationCardText(appointment: CalendarAppointment): string | null {
  switch (appointment.invitation_status) {
    case "sent":
      return "Invitation sent"
    case "pending":
      return "Invitation pending"
    case "failed":
      return "Invitation failed"
    default:
      return null
  }
}

/**
 * Menu items for every visible action. `onRequestCancel` intercepts the
 * cancel action so the host wrapper can confirm first (the details
 * dialog confirms cancellation instead of cancelling immediately).
 */
function AppointmentActionMenuItems({
  appointment,
  caps,
  nowMs,
  onRequestCancel,
}: {
  appointment: CalendarAppointment
  caps: AppointmentActionCaps
  nowMs?: number
  onRequestCancel: () => void
}) {
  const actions = getAppointmentActions(appointment, caps, nowMs).filter(
    (action) => action.visible,
  )
  const cancelIndex = actions.findIndex((action) => action.id === "cancel")
  return (
    <>
      {actions.map((action, index) => {
        const Icon = action.icon
        const item = action.href ? (
          <MenuItem asChild className="min-h-10 pointer-coarse:min-h-11">
            <Link to={action.href}>
              <Icon aria-hidden="true" />
              {action.label}
            </Link>
          </MenuItem>
        ) : (
          <MenuItem
            className={cn(
              "min-h-10 pointer-coarse:min-h-11",
              action.tone === "danger" &&
                "text-destructive data-[highlighted]:text-destructive",
            )}
            disabled={action.disabled}
            onSelect={() => {
              if (action.id === "cancel") onRequestCancel()
              else action.run?.()
            }}
          >
            <Icon aria-hidden="true" />
            {action.label}
          </MenuItem>
        )
        return (
          <React.Fragment key={action.id}>
            {index === cancelIndex && cancelIndex > 0 && <MenuSeparator />}
            {item}
          </React.Fragment>
        )
      })}
    </>
  )
}

/**
 * Ellipsis overflow button opening the shared action list as a Menu.
 * Used for touch (always visible on coarse pointers) and keyboard
 * access (focusable; revealed on hover/focus for fine pointers).
 */
export function AppointmentOverflowMenu({
  appointment,
  caps,
  nowMs,
  onRequestCancel,
  triggerClassName,
  onOpenChange,
}: {
  appointment: CalendarAppointment
  caps: AppointmentActionCaps
  nowMs?: number
  onRequestCancel: () => void
  triggerClassName?: string
  onOpenChange?: (open: boolean) => void
}) {
  const label = `More actions for ${appointment.patient_name}`
  return (
    <Menu onOpenChange={onOpenChange}>
      <MenuTrigger asChild>
        <button
          type="button"
          aria-label={label}
          title={label}
          // Never let menu interaction start a drag/resize on the event.
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
          className={cn(
            "flex items-center justify-center rounded-md text-text-muted transition-colors hover:bg-hover-subtle hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            triggerClassName,
          )}
        >
          <Ellipsis aria-hidden="true" className="size-4" />
        </button>
      </MenuTrigger>
      <MenuContent align="end" className="w-56">
        <AppointmentActionMenuItems
          appointment={appointment}
          caps={caps}
          nowMs={nowMs}
          onRequestCancel={onRequestCancel}
        />
      </MenuContent>
    </Menu>
  )
}

/**
 * Hover/focus card: appointment facts from the appointment object only
 * (no notes, no contact details, no extra fetches) plus a footer with
 * the primary contextual action and icon shortcuts. Visibility is
 * driven by the surrounding `group` wrapper: ~300ms delay on hover-in
 * only (never on leave), immediate on focus-within, hidden when focus
 * leaves. The container is pointer-events-none except footer buttons
 * (and the bridge strip) so the card never blocks the grid/slots.
 * Hidden state uses visibility:hidden, which also removes the card's
 * buttons from the tab order until the group gains focus/hover.
 */
export function AppointmentHoverCard({
  appointment,
  caps,
  nowMs,
  onRequestCancel,
  alignEnd = false,
  placement = "above",
}: {
  appointment: CalendarAppointment
  caps: AppointmentActionCaps
  nowMs?: number
  onRequestCancel: () => void
  /**
   * Anchor the card's right edge to the event instead of its left.
   * Used for the last week columns, where a left-anchored fixed-width
   * card would be clipped by the scroll container's right edge.
   */
  alignEnd?: boolean
  /**
   * "above" (default) hangs the card over the event's top edge;
   * "below" hangs it under the bottom edge. Used for events near the
   * grid's opening edge, where the above-placement would extend past
   * the scroll content's top and be clipped away entirely.
   */
  placement?: "above" | "below"
}) {
  const resolvedNow = nowMs ?? currentEpochMs()
  const [menuOpen, setMenuOpen] = React.useState(false)
  const status = getStatusMeta(appointment.status)
  const { startMinutes, endMinutes } = appointmentRangeMinutes(appointment)
  const duration = formatDragDuration(endMinutes - startMinutes)
  const invitationText = invitationCardText(appointment)
  const primary = getPrimaryAppointmentAction(appointment, caps, resolvedNow)
  const actions = getAppointmentActions(appointment, caps, resolvedNow)
  const editAction = actions.find(
    (action) =>
      action.visible &&
      (action.id === "edit" || action.id === "reschedule") &&
      action.id !== primary?.id,
  )
  const patientAction = actions.find(
    (action) =>
      action.id === "openPatient" && action.visible && action.id !== primary?.id,
  )
  const stopPointerDown = (event: React.PointerEvent) => {
    event.stopPropagation()
  }
  const PrimaryIcon = primary?.icon

  const bridge = (
    // Hover bridge: the full 16px gap between card and event is
    // pointer-events-auto so group-hover survives the whole pointer
    // trip (a pointer-events-none padding strip here would drop
    // hover mid-travel and re-trigger the 300ms hover-in delay).
    <div aria-hidden="true" className="pointer-events-auto h-4 w-full" />
  )

  return (
    <div
      style={{ visibility: menuOpen ? "hidden" : undefined }}
      className={cn(
        "pointer-events-none absolute left-0 z-30 w-56 max-w-[calc(100vw-2rem)] invisible translate-y-1 scale-[0.98] opacity-0 transition-[opacity,visibility,transform] duration-200 ease-[var(--ease-out)] group-hover:visible group-hover:translate-y-0 group-hover:scale-100 group-hover:opacity-100 group-hover:delay-300 group-focus-within:visible group-focus-within:translate-y-0 group-focus-within:scale-100 group-focus-within:opacity-100 group-focus-within:delay-0 motion-reduce:transition-none",
        menuOpen && "opacity-0",
        placement === "below" ? "top-full" : "bottom-full",
        alignEnd && "right-0 left-auto",
      )}
    >
      {placement === "below" && bridge}
      <div className="rounded-2xl border border-border bg-surface p-3.5 shadow-elev-3">
        <p className="truncate text-[15px] leading-snug font-semibold text-foreground">
          {appointment.patient_name}
        </p>
        <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs text-text-muted tabular-nums">
          <Clock3 aria-hidden="true" className="size-3.5 shrink-0" />
          <span>
            {appointment.timeLabel}–{appointment.endLabel}
          </span>
          <span aria-hidden="true">·</span>
          <span>{duration}</span>
        </p>
        {appointment.reason && (
          <p className="mt-1 line-clamp-2 text-xs text-text-muted">
            {appointment.reason}
          </p>
        )}
        <p className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <span
            className={cn(
              "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset",
              status.tone,
            )}
          >
            {status.label}
          </span>
          {invitationText && (
            <span
              className={cn(
                "text-[11px]",
                appointment.invitation_status === "failed"
                  ? "font-semibold text-warning-text"
                  : "text-text-muted",
              )}
            >
              {invitationText}
            </span>
          )}
        </p>
        <div className="mt-2.5 flex flex-wrap items-center gap-1 border-t border-border pt-2.5">
          {primary &&
            (primary.href ? (
              <Button
                asChild
                variant="primary"
                size="sm"
                className="pointer-events-auto min-h-9 min-w-0 whitespace-normal rounded-full px-4"
              >
                <Link
                  to={primary.href}
                  onPointerDown={stopPointerDown}
                  title={primary.label}
                >
                  {PrimaryIcon && <PrimaryIcon aria-hidden="true" />}
                  {primary.label}
                </Link>
              </Button>
            ) : (
              <Button
                type="button"
                variant="primary"
                size="sm"
                className="pointer-events-auto min-h-9 min-w-0 whitespace-normal rounded-full px-4"
                disabled={primary.disabled}
                onPointerDown={stopPointerDown}
                onClick={(event) => {
                  event.stopPropagation()
                  if (primary.id === "cancel") onRequestCancel()
                  else primary.run?.()
                }}
                title={primary.label}
                aria-label={primary.label}
              >
                {PrimaryIcon && <PrimaryIcon aria-hidden="true" />}
                {primary.label}
              </Button>
            ))}
          {editAction && (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="pointer-events-auto ml-auto rounded-full"
              disabled={editAction.disabled}
              onPointerDown={stopPointerDown}
              onClick={(event) => {
                event.stopPropagation()
                editAction.run?.()
              }}
              aria-label={editAction.label}
              title={editAction.label}
            >
              <editAction.icon aria-hidden="true" className="size-4" />
            </Button>
          )}
          {patientAction?.href && (
            <Button
              asChild
              variant="ghost"
              size="icon-sm"
              className={cn("pointer-events-auto rounded-full", !editAction && "ml-auto")}
            >
              <Link
                to={patientAction.href}
                onPointerDown={stopPointerDown}
                aria-label={patientAction.label}
                title={patientAction.label}
              >
                <UserRound aria-hidden="true" className="size-4" />
              </Link>
            </Button>
          )}
          <AppointmentOverflowMenu
            appointment={appointment}
            caps={caps}
            nowMs={resolvedNow}
            onRequestCancel={onRequestCancel}
            onOpenChange={setMenuOpen}
            triggerClassName={cn(
              "pointer-events-auto size-8 shrink-0 rounded-full pointer-coarse:size-11",
              !editAction && !patientAction && !primary && "ml-auto",
              !editAction && !patientAction && primary && "ml-auto",
            )}
          />
        </div>
      </div>
      {placement !== "below" && bridge}
    </div>
  )
}

/**
 * Group wrapper for a calendar event: owns the hover card, the touch /
 * keyboard overflow button, the cursor-anchored context menu (right-click
 * or the keyboard ContextMenu key) and the cancel confirmation. The
 * overflow button is the keyboard path to the same actions, so no
 * separate keyboard context-menu invocation is required.
 */
export function AppointmentEventActions({
  appointment,
  caps,
  children,
  className,
  style,
  showHoverCard = true,
  hideChrome = false,
  overflowClassName,
  hoverCardAlignEnd = false,
  hoverCardPlacement = "above",
  nowMs,
}: {
  appointment: CalendarAppointment
  caps: AppointmentActionCaps
  children: React.ReactNode
  className?: string
  style?: React.CSSProperties
  showHoverCard?: boolean
  /** Hides card + overflow while the event itself is being dragged. */
  hideChrome?: boolean
  overflowClassName?: string
  /** Right-aligns the hover card (last week columns; see AppointmentHoverCard). */
  hoverCardAlignEnd?: boolean
  /** Above (default) or below the event (grid-top events; see AppointmentHoverCard). */
  hoverCardPlacement?: "above" | "below"
  nowMs?: number
}) {
  const [contextAnchor, setContextAnchor] = React.useState<{
    x: number
    y: number
  } | null>(null)
  const [cancelRequested, setCancelRequested] = React.useState(false)
  // A touch/pen pointer still down on the event is a hold-to-drag (or a
  // scroll attempt), not a context-menu request: browsers fire
  // `contextmenu` on long-press while the pointer is down, and opening the
  // menu then would steal the drag. Track the active non-mouse pointer
  // (capture phase, so resize handles that stop propagation are seen too)
  // and suppress the custom menu until it lifts. Mouse right-click and
  // keyboard Shift+F10/ContextMenu have no active touch pointer, so they
  // still open it. Touch users keep the always-visible overflow button.
  const activeTouchPointerRef = React.useRef<{
    id: number
    startedAt: number
  } | null>(null)
  const resolvedNow = nowMs ?? currentEpochMs()
  const requestCancel = React.useCallback(() => setCancelRequested(true), [])
  const hasVisibleActions = getAppointmentActions(
    appointment,
    caps,
    resolvedNow,
  ).some((action) => action.visible)

  const openContextMenu = (clientX: number, clientY: number) => {
    setContextAnchor({ x: clientX, y: clientY })
  }

  return (
    <div
      className={cn("group relative", className)}
      style={style}
      onPointerDownCapture={(event) => {
        if (event.pointerType !== "mouse") {
          activeTouchPointerRef.current = {
            id: event.pointerId,
            startedAt: Date.now(),
          }
        }
      }}
      onPointerUpCapture={(event) => {
        if (activeTouchPointerRef.current?.id === event.pointerId) {
          activeTouchPointerRef.current = null
        }
      }}
      onPointerCancelCapture={(event) => {
        if (activeTouchPointerRef.current?.id === event.pointerId) {
          activeTouchPointerRef.current = null
        }
      }}
      onContextMenu={
        hasVisibleActions
          ? (event) => {
              event.preventDefault()
              const activePointer = activeTouchPointerRef.current
              // While a touch/pen pointer is down (long-press), suppress
              // the native callout/menu without opening ours so the
              // hold-to-drag gesture keeps the pointer. The timestamp
              // bounds staleness if a pointerup was ever missed.
              if (
                activePointer &&
                Date.now() - activePointer.startedAt < 5000
              ) {
                return
              }
              // Keyboard contextmenu (Shift+F10) reports 0,0 in Chromium;
              // anchor to the event like the ContextMenu-key path below
              // instead of opening the menu in the viewport corner.
              if (event.clientX === 0 && event.clientY === 0) {
                const rect = event.currentTarget.getBoundingClientRect()
                openContextMenu(rect.left + 12, rect.top + 12)
                return
              }
              openContextMenu(event.clientX, event.clientY)
            }
          : undefined
      }
      onKeyDown={
        hasVisibleActions
          ? (event) => {
              if (event.key !== "ContextMenu") return
              event.preventDefault()
              const rect = event.currentTarget.getBoundingClientRect()
              openContextMenu(rect.left + 12, rect.top + 12)
            }
          : undefined
      }
    >
      {children}
      {!hideChrome && showHoverCard && (
        <AppointmentHoverCard
          appointment={appointment}
          caps={caps}
          nowMs={resolvedNow}
          onRequestCancel={requestCancel}
          alignEnd={hoverCardAlignEnd}
          placement={hoverCardPlacement}
        />
      )}
      {!hideChrome && (
        <AppointmentOverflowMenu
          appointment={appointment}
          caps={caps}
          nowMs={resolvedNow}
          onRequestCancel={requestCancel}
          triggerClassName={cn(
            "pointer-events-none absolute top-1 right-1 z-20 size-8 opacity-0 transition-opacity duration-150 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100 focus-visible:pointer-events-auto focus-visible:opacity-100 pointer-coarse:pointer-events-auto pointer-coarse:size-11 pointer-coarse:opacity-100 motion-reduce:transition-none",
            overflowClassName,
          )}
        />
      )}
      {/* Cursor-anchored context menu: a fixed, invisible trigger at the
          pointer coordinates with a controlled Menu. */}
      {hasVisibleActions && (
      <Menu
        open={contextAnchor !== null}
        onOpenChange={(open) => {
          if (!open) setContextAnchor(null)
        }}
      >
        <MenuTrigger asChild>
          <span
            aria-hidden="true"
            className="fixed z-40 size-px"
            style={{
              left: contextAnchor?.x ?? -9999,
              top: contextAnchor?.y ?? -9999,
            }}
          />
        </MenuTrigger>
        {contextAnchor !== null && (
          <MenuContent align="start" sideOffset={4} className="w-56">
            <AppointmentActionMenuItems
              appointment={appointment}
              caps={caps}
              nowMs={resolvedNow}
              onRequestCancel={requestCancel}
            />
          </MenuContent>
        )}
      </Menu>
      )}
      <ConfirmDialog
        open={cancelRequested}
        onOpenChange={setCancelRequested}
        title="Cancel appointment?"
        description={`This will cancel the appointment for ${appointment.patient_name}.`}
        confirmLabel="Cancel appointment"
        cancelLabel="Keep appointment"
        tone="danger"
        onConfirm={() => caps.onStatusChange?.(appointment, "cancelled")}
      />
    </div>
  )
}
