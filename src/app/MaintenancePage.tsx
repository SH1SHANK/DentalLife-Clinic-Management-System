import { Clock3, Plus, RefreshCw, ShieldCheck, Sparkles, Wrench } from "lucide-react"
import { Button } from "@/shared/ui/primitives/button"
import {
  AnimatedGear,
  AnimatedIconImage,
} from "@/shared/ui/composites/animated-error-icons"
import { maintenanceMessage } from "./maintenance"
import { cn } from "@/shared/lib/utils"

const ENTER_CLASS =
  "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2 motion-safe:duration-[var(--motion-dialog)] motion-safe:ease-[var(--ease-out)] motion-safe:[animation-fill-mode:backwards]"

function enterDelay(ms: number): React.CSSProperties {
  return { animationDelay: `${ms}ms` }
}

/**
 * Developer-triggered maintenance holding page (see ./maintenance.ts
 * for the switch: build-time `VITE_MAINTENANCE_MODE` plus per-device
 * preview/bypass overrides). Hero is the Flaticon animated icon
 * (`public/animated-icons/maintenance.webp`, static twin under
 * reduced motion, SVG gear fallback) over drifting brand blobs
 * with a rocking wrench badge. Nothing here reads app state; it
 * renders signed-out and self-contained.
 */
export function MaintenancePage() {
  const message = maintenanceMessage()

  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden bg-background">
      {/* Ambient colour fields */}
      <div
        aria-hidden="true"
        className="err-drift pointer-events-none absolute -top-36 -left-36 size-96 rounded-full bg-primary-soft opacity-70 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="err-drift pointer-events-none absolute -right-36 -bottom-36 size-96 rounded-full bg-cat-violet-soft opacity-70 blur-3xl"
        style={{ animationDelay: "-9s" }}
      />

      <header className="relative flex items-center gap-2.5 px-5 py-4 sm:px-8">
        <img
          src="/brand-assets/logo-no-bg.webp"
          alt=""
          width={32}
          height={32}
          className="size-8 object-contain"
        />
        <span className="font-heading text-lg font-bold tracking-[-0.01em] text-foreground">
          DentalLife
        </span>
      </header>

      <main className="relative grid flex-1 place-items-center px-4 pb-16">
        <div className="flex w-full max-w-xl flex-col items-center text-center">
          {/* Hero scene */}
          <div style={enterDelay(0)} className={cn("relative size-60 sm:size-72", ENTER_CLASS)}>
            <div
              aria-hidden="true"
              className="err-drift absolute inset-0 rounded-[42%_58%_55%_45%/48%_44%_56%_52%] border border-border-subtle/60 bg-gradient-to-br from-primary-soft via-cat-violet-soft to-warning-soft"
            />
            <span
              aria-hidden="true"
              className="absolute top-1/2 left-1/2 size-48 -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-[2rem] bg-white shadow-elev-4 ring-1 ring-border sm:size-56"
            >
              <AnimatedIconImage
                name="maintenance"
                className="size-full object-cover"
                fallback={<AnimatedGear className="size-full p-8 text-primary" />}
              />
            </span>
            <span
              aria-hidden="true"
              className="err-rock absolute right-3 bottom-7 flex size-16 items-center justify-center rounded-full bg-warning-soft text-warning-text shadow-elev-3 ring-1 ring-warning/30 sm:right-8"
            >
              <Wrench className="size-8" strokeWidth={2.1} />
            </span>
            <span
              aria-hidden="true"
              className="err-float absolute top-5 left-5 flex size-9 items-center justify-center rounded-full bg-success-soft text-success-text ring-1 ring-success/25"
              style={{ animationDelay: "0.4s" }}
            >
              <Plus className="size-5" strokeWidth={2.6} />
            </span>
            <span
              aria-hidden="true"
              className="err-float absolute bottom-10 left-2 flex size-8 items-center justify-center rounded-full bg-cat-teal-soft text-cat-teal ring-1 ring-cat-teal/25"
              style={{ animationDelay: "1.15s" }}
            >
              <Plus className="size-4.5" strokeWidth={2.6} />
            </span>
            <Sparkles
              aria-hidden="true"
              className="err-float absolute top-8 right-8 size-7 text-brand-tertiary"
              style={{ animationDelay: "0.8s" }}
            />
            <span
              aria-hidden="true"
              className="err-float absolute top-16 left-10 size-2.5 rounded-full bg-primary/50"
              style={{ animationDelay: "1.6s" }}
            />
            <span
              aria-hidden="true"
              className="err-float absolute right-14 bottom-24 size-2 rounded-full bg-warning/60"
              style={{ animationDelay: "2s" }}
            />
          </div>

          <h1
            style={enterDelay(90)}
            className={cn(
              "mt-8 font-heading text-[28px] leading-tight font-bold tracking-[-0.02em] text-foreground sm:text-4xl",
              ENTER_CLASS,
            )}
          >
            We’re tightening a few screws
          </h1>

          <p
            style={enterDelay(170)}
            className={cn("mt-3 max-w-md text-base leading-relaxed text-text-muted", ENTER_CLASS)}
          >
            DentalLife is briefly away for scheduled maintenance. Your clinic data is safe and
            nothing is lost — we’ll be back shortly.
          </p>

          {message ? (
            <p
              style={enterDelay(230)}
              className={cn(
                "mt-4 inline-flex items-center rounded-full bg-primary-soft px-4 py-1.5 text-sm font-medium text-primary-hover ring-1 ring-primary/25 ring-inset",
                ENTER_CLASS,
              )}
            >
              {message}
            </p>
          ) : null}

          <div
            aria-hidden="true"
            style={enterDelay(260)}
            className={cn("mt-7 h-1.5 w-52 overflow-hidden rounded-full bg-primary-soft", ENTER_CLASS)}
          >
            <div className="err-shimmer h-full w-1/3 rounded-full bg-primary" />
          </div>

          <div
            style={enterDelay(320)}
            className={cn(
              "mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 text-sm text-text-muted",
              ENTER_CLASS,
            )}
          >
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck aria-hidden="true" className="size-4 text-success-text" />
              Your clinic data is safe
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Clock3 aria-hidden="true" className="size-4 text-primary-hover" />
              We reopen automatically
            </span>
          </div>

          <div style={enterDelay(390)} className={cn("mt-8", ENTER_CLASS)}>
            <Button
              type="button"
              className="min-h-11 rounded-full px-7"
              onClick={() => window.location.reload()}
            >
              <RefreshCw aria-hidden="true" className="size-4" />
              Check again
            </Button>
            <p className="mt-4 text-xs text-text-muted">
              DentalLife opens on its own once maintenance ends — no need to hurry back.
            </p>
          </div>
        </div>
      </main>

      <footer className="relative px-5 pb-5 text-center text-xs text-text-muted sm:px-8">
        Thank you for your patience — DentalLife Clinic · Animated icons by{" "}
        <a
          href="https://www.flaticon.com"
          target="_blank"
          rel="noreferrer"
          className="font-medium underline-offset-2 hover:underline"
        >
          Flaticon
        </a>
      </footer>
    </div>
  )
}
