import type { ReactNode } from "react"

/**
 * Shared authentication surface (Phase 11.8 §5): one calm composition for
 * sign-in, recovery, access request, account setup and access-denied —
 * a centered card on the app surface with a slim plum brand accent and
 * clinical-blue actions inside the forms. Replaces the previous split
 * layout whose oversized plum panel sat mostly empty.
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
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-[var(--color-surface-low)] px-4 py-10 sm:px-6">
      <div className="mb-6 flex items-center gap-2.5">
        <img
          src="/brand-assets/logo-no-bg.webp"
          alt="DentalLife"
          width={32}
          height={32}
          className="size-8 shrink-0 rounded-md object-contain"
        />
        <span className="font-heading text-xl font-bold tracking-[-0.02em] text-foreground">
          DentalLife
        </span>
      </div>

      <main className="w-full max-w-[420px] overflow-hidden rounded-2xl border border-border bg-card shadow-[var(--shadow-overlay)]">
        <div className="h-1 bg-[var(--color-brand-tertiary)]" aria-hidden="true" />
        <div className="px-6 py-7 sm:px-8">
          {kicker ? (
            <p className="editorial-kicker mb-2">{kicker}</p>
          ) : null}
          <h1 className="font-heading text-2xl font-semibold tracking-[-0.02em] text-foreground">
            {title}
          </h1>
          {subtitle ? (
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
              {subtitle}
            </p>
          ) : null}
          {notice ? (
            <p
              role="status"
              className="mt-4 rounded-md border border-border bg-muted/50 px-3 py-2.5 text-sm text-foreground"
            >
              {notice}
            </p>
          ) : null}
          <div className="mt-6">{children}</div>
        </div>
      </main>

      <p className="mt-6 text-center text-xs text-muted-foreground">
        DentalLife clinic workspace · Authorized staff only
      </p>
    </div>
  )
}
