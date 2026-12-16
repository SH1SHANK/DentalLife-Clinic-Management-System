import { BrandLogo } from "@/shared/ui/brand"
import { Check } from "lucide-react"

// A static example keeps the sign-in form free of competing motion.
const SCHEDULE_ROWS = [
  { time: "09:00", label: "Morning hygiene", done: true },
  { time: "10:30", label: "Check-up", done: false },
  { time: "12:00", label: "Implant review", done: false },
] as const

function ScheduleComposition() {
  return (
    <div className="relative w-full max-w-sm rounded-[28px] bg-white/10 p-3 ring-1 ring-white/15">
      <div className="flex items-center justify-between px-2 pt-1 pb-2">
        <p className="text-[11px] font-semibold tracking-[0.08em] text-white/70 uppercase">Today</p>
        <p className="text-[11px] text-white/50 tabular-nums">3 appointments</p>
      </div>
      <div className="relative">
        {SCHEDULE_ROWS.map((row, index) => (
          <div
            key={row.time}
            className={`flex h-11 items-center justify-between gap-3 px-3 ${index === 1 ? "rounded-[18px] bg-white/12 ring-1 ring-white/20" : ""}`}
          >
            <span className="flex min-w-0 items-baseline gap-2.5">
              <span className="w-10 shrink-0 text-sm font-semibold text-white tabular-nums">{row.time}</span>
              <span className="truncate text-sm text-white/85">{row.label}</span>
            </span>
            {row.done ? (
              <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-emerald-400/90 text-emerald-950">
                <Check aria-hidden="true" className="size-3" strokeWidth={3} />
              </span>
            ) : index === 1 ? (
              <span className="shrink-0 rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-semibold text-white/85">
                Up next
              </span>
            ) : null}
          </div>
        ))}
      </div>
      <p className="px-2 pt-2 pb-1 text-[11px] text-white/45">
        Appointments · Patients · Clinical records — one workspace
      </p>
    </div>
  )
}

export function AuthBrandPanel() {
  return (
    <div className="relative hidden overflow-hidden bg-auth-panel text-white lg:flex lg:flex-col" aria-hidden="true">
      {/* Static background */}
      <div className="pointer-events-none absolute inset-0">
        <div
          className="absolute -top-32 -left-24 size-[480px] rounded-full bg-primary/35 blur-3xl"
        />
        <div className="absolute -right-32 -bottom-40 size-[520px] rounded-full bg-primary/20 blur-3xl" />
        <div
          className="absolute inset-0 opacity-[0.55]"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(255,255,255,0.045) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.045) 1px, transparent 1px)",
            backgroundSize: "44px 44px",
            maskImage: "radial-gradient(ellipse 90% 70% at 30% 20%, black 30%, transparent 75%)",
            WebkitMaskImage: "radial-gradient(ellipse 90% 70% at 30% 20%, black 30%, transparent 75%)",
          }}
        />
        <svg
          className="absolute -right-24 -bottom-24 size-[420px] text-white/10"
          viewBox="0 0 200 200"
          fill="none"
          aria-hidden="true"
        >
          <circle cx="100" cy="100" r="96" stroke="currentColor" strokeWidth="1" />
          <circle cx="100" cy="100" r="68" stroke="currentColor" strokeWidth="1" />
          <circle cx="100" cy="100" r="40" stroke="currentColor" strokeWidth="1" />
        </svg>
      </div>

      <div className="relative px-10 pt-9">
        <BrandLogo variant="full" theme="dark" decorative className="block w-full max-w-[30rem]" />
      </div>

      <div className="relative flex flex-1 flex-col justify-center px-10 py-12">
        <h2 className="max-w-md font-heading text-[40px] leading-[1.08] font-semibold tracking-[-0.03em] text-balance text-white">
          Better care begins with a better workspace.
        </h2>
        <p className="mt-4 max-w-md text-[15px] leading-relaxed text-white/70">
          Manage your clinic, coordinate appointments and keep patient care organised in one
          connected workspace.
        </p>
        <div className="mt-10">
          <ScheduleComposition />
        </div>
      </div>

      <p className="relative px-10 pb-8 text-xs text-white/45">
        For authorized clinic staff only.
      </p>
    </div>
  )
}

export function AuthMobileHeader() {
  return (
    <div className="relative px-5 pt-6 pb-2 lg:hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-36 bg-gradient-to-b from-primary/12 to-transparent"
      />
      <BrandLogo variant="compact" className="relative block w-44 max-w-full" />
    </div>
  )
}
