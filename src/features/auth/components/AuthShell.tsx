import type { ReactNode } from "react"
import { Link } from "react-router"
import { usePageMeta } from "@/shared/lib/usePageMeta"
import { Alert, AlertDescription } from "@/shared/ui/primitives/alert"
import { AuthBrandPanel, AuthMobileHeader } from "./AuthBrandPanel"

/**
 * Shared authentication surface (Pass II redesign, D3 Motion direction):
 * asymmetric split screen on desktop — persistent branded panel (45%)
 * beside a calm, borderless form column (55%, ~440px) — and a compact
 * branded header + full-width form on mobile. The brand panel mounts once
 * here and persists across sign-in / recovery / onboarding transitions;
 * only the form column content changes.
 */
export function AuthShell({
  title,
  subtitle,
  kicker,
  notice,
  children,
}: {
  title: string
  subtitle?: string
  kicker?: string
  notice?: string | null
  children: ReactNode
}) {
  usePageMeta({
    title: `${title} — DentalLife`,
    description: subtitle ?? "Sign in to DentalLife Clinic Management System.",
    canonicalPath: "/login",
  })

  return (
    <div className="grid min-h-dvh bg-background text-text lg:grid-cols-[45%_55%]">
      <AuthBrandPanel />

      <div className="relative flex min-h-dvh min-w-0 flex-col">
        <AuthMobileHeader />

        <div className="flex flex-1 items-center justify-center px-5 py-8 sm:px-8 lg:py-12">
          <div className="w-full max-w-[440px]">
            <div className="mb-6">
              {kicker ? (
                <p className="mb-2 text-[11px] font-semibold tracking-[0.14em] text-primary uppercase">
                  {kicker}
                </p>
              ) : null}
              <h1 className="font-heading text-[28px] leading-[1.15] font-semibold tracking-[-0.025em] text-text sm:text-[32px]">
                {title}
              </h1>
              {subtitle ? (
                <p className="mt-2 text-[15px] leading-relaxed text-text-muted">{subtitle}</p>
              ) : null}
            </div>

            {notice ? (
              <Alert className="mb-5">
                <AlertDescription>{notice}</AlertDescription>
              </Alert>
            ) : null}

            {children}
          </div>
        </div>

        <div className="px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-center text-xs text-text-muted sm:px-8">
          <p>Authorized clinic staff only</p>
          <div className="mt-1.5 flex items-center justify-center gap-3">
            <Link to="/home" className="rounded-sm outline-none hover:text-text hover:underline focus-visible:ring-2 focus-visible:ring-primary/40">
              Home
            </Link>
            <span aria-hidden="true">·</span>
            <Link to="/privacy" className="rounded-sm outline-none hover:text-text hover:underline focus-visible:ring-2 focus-visible:ring-primary/40">
              Privacy Policy
            </Link>
            <span aria-hidden="true">·</span>
            <Link to="/terms" className="rounded-sm outline-none hover:text-text hover:underline focus-visible:ring-2 focus-visible:ring-primary/40">
              Terms of Service
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}
