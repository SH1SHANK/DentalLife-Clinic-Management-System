import { Link } from "react-router"
import type { DashboardSnapshot } from "@/features/dashboard/api/dashboard"
import {
  OPD_END_HOUR,
  OPD_START_HOUR,
  isoToKolkataParts,
  parseTimeToMinutes,
} from "@/shared/lib/date"
import { getStatusMeta } from "@/features/appointments"

const DAY_START_MIN = OPD_START_HOUR * 60
const DAY_END_MIN = OPD_END_HOUR * 60
const DAY_SPAN_MIN = DAY_END_MIN - DAY_START_MIN

export function DayTrack({
  appointments,
  nowMinutes,
}: {
  appointments: DashboardSnapshot["today"]
  nowMinutes: number
}) {
  const laneEnds: number[] = []
  const blocks = appointments.map((appt) => {
    const start = Math.max(
      DAY_START_MIN,
      parseTimeToMinutes(isoToKolkataParts(appt.start_at).time24),
    )
    const end = Math.min(
      DAY_END_MIN,
      Math.max(
        parseTimeToMinutes(isoToKolkataParts(appt.end_at).time24),
        start + 5,
      ),
    )
    let lane = laneEnds.findIndex((laneEnd) => laneEnd <= start)
    if (lane === -1) {
      lane = laneEnds.length
      laneEnds.push(end)
    } else {
      laneEnds[lane] = end
    }
    return {
      appt,
      lane,
      left: ((start - DAY_START_MIN) / DAY_SPAN_MIN) * 100,
      width: Math.max(0.7, ((end - start) / DAY_SPAN_MIN) * 100),
    }
  })
  const laneCount = Math.max(1, Math.min(4, laneEnds.length))
  const showNow = nowMinutes >= DAY_START_MIN && nowMinutes <= DAY_END_MIN
  const nowLeft = ((nowMinutes - DAY_START_MIN) / DAY_SPAN_MIN) * 100

  return (
    <div>
      <div
        className="relative mt-3"
        style={{ height: 12 + laneCount * 15 }}
        role="img"
        aria-label={`Day timeline, ${appointments.length} appointments from ${OPD_START_HOUR}:00 to ${OPD_END_HOUR}:00`}
      >
        <div
          aria-hidden="true"
          className="absolute inset-0 rounded-sm bg-[var(--color-surface-low)]"
        />
        {[10, 12, 14, 16, 18].map((hour) => (
          <span
            key={hour}
            aria-hidden="true"
            className="absolute inset-y-0 w-px bg-[var(--color-outline-light)] opacity-60"
            style={{
              left: `${((hour * 60 - DAY_START_MIN) / DAY_SPAN_MIN) * 100}%`,
            }}
          />
        ))}
        {blocks.map(({ appt, lane, left, width }) => {
          const style = getStatusMeta(appt.status as any)
          return (
            <Link
              key={appt.id}
              to={`/patients/${appt.patient_id}`}
              title={`${appt.patient_name} · ${appt.timeLabel}–${appt.endLabel}`}
              aria-label={`${appt.patient_name}, ${appt.timeLabel} to ${appt.endLabel}, ${style.label}`}
              className="absolute rounded-[3px] shadow-(--shadow-elev-1) transition-[filter] hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              style={{
                left: `${left}%`,
                width: `${width}%`,
                top: 5 + lane * 15,
                height: 12,
                backgroundColor: `color-mix(in srgb, ${style.fg} 30%, transparent)`,
                boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${style.fg} 55%, transparent)`,
              }}
            />
          )
        })}
        {showNow && (
          <span
            aria-hidden="true"
            className="absolute z-[2] w-[2px] bg-[var(--color-primary)]"
            style={{ left: `${nowLeft}%`, top: 0, bottom: 0 }}
          />
        )}
      </div>
      <div
        aria-hidden="true"
        className="mt-1.5 flex justify-between text-kicker tabular-nums text-muted-foreground"
      >
        <span>9 AM</span>
        <span>12 PM</span>
        <span>3 PM</span>
        <span>6 PM</span>
        <span>8 PM</span>
      </div>
    </div>
  )
}
