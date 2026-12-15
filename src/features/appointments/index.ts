export {
  listAppointmentsForPatient,
  normalizeAppointmentRow,
  supabaseAppointmentAdapter,
  transitionAppointmentStatus,
} from "./api/appointments.ts"
export { AppointmentResolveDialog } from "./components/AppointmentResolveDialog"
export { AppointmentDetailsContent, TimeGrid } from "./components/CalendarViews"
export type {
  AppointmentSlotSettings,
  AppointmentStatus,
  CalendarApptRow,
  NormalizedAppointment,
} from "./api/appointments.ts"
export {
  APPOINTMENT_STATUS,
  APPOINTMENT_STATUS_ORDER,
  getStatusMeta,
  isPastDueAppointment,
} from "./api/status.ts"
export type { AppointmentStatusMeta } from "./api/status.ts"
export {
  AppointmentDialog,
  type AppointmentPatientOption,
  type SavedAppointmentInfo,
} from "./components/AppointmentDialog"
export { appointmentsKeys, appointmentsPolicy } from "./api/query-keys"

// Pure drag geometry/validation helpers (no mutation surface) —
// exported for the onboarding demonstration's presentation-only reuse.
export {
  DRAG_ACTIVATION_PX,
  TOUCH_HOLD_MS,
  clampMinutes,
  formatDragDuration,
  hasPassedThreshold,
  minutesToTime24,
  resolveMoveRange,
  slotStartMinutes,
  snapMinutesToInterval,
  validateDragRange,
  type DragInvalidReason,
  type DragRangeAppointment,
} from "./components/calendar-drag.ts"
