import type { ReactNode } from "react"
import { Link } from "react-router"
import { usePageMeta } from "@/shared/lib/usePageMeta"
import { Alert, AlertDescription } from "@/shared/ui/primitives/alert"

/**
 * Shared authentication surface modeled on Tremor Login 3/4:
 * centered, single-column workspace authentication without decorative split panels.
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
    <div className="flex min-h-dvh flex-col justify-center bg-gray-50 px-4 py-12 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <div className="flex items-center justify-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-md bg-white p-1.5 shadow-xs ring-1 ring-gray-200">
            <img
              src="/brand-assets/logo-no-bg.webp"
              alt="DentalLife"
              width={24}
              height={24}
              className="size-6 shrink-0 object-contain"
            />
          </span>
          <span className="font-heading text-lg font-semibold tracking-[-0.02em] text-gray-900">
            DentalLife
          </span>
        </div>

        <div className="mt-6 rounded-lg border border-gray-200 bg-white px-6 py-8 shadow-xs sm:px-8">
          <div className="mb-6">
            {kicker ? (
              <p className="mb-1.5 text-xs font-medium text-gray-500">
                {kicker}
              </p>
            ) : null}
            <h1 className="font-heading text-xl font-semibold tracking-[-0.02em] text-gray-900">
              {title}
            </h1>
            {subtitle ? (
              <p className="mt-1 text-sm text-gray-500">{subtitle}</p>
            ) : null}
          </div>

          {notice ? (
            <Alert className="mb-5">
              <AlertDescription>{notice}</AlertDescription>
            </Alert>
          ) : null}

          {children}
        </div>

        <div className="mt-6 flex flex-col items-center gap-2 text-center text-xs text-gray-500">
          <p>Authorized clinic staff only</p>
          <div className="flex items-center gap-3">
            <Link to="/home" className="hover:text-gray-900 hover:underline">
              Home
            </Link>
            <span aria-hidden="true">·</span>
            <Link to="/privacy" className="hover:text-gray-900 hover:underline">
              Privacy Policy
            </Link>
            <span aria-hidden="true">·</span>
            <Link to="/terms" className="hover:text-gray-900 hover:underline">
              Terms of Service
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}
