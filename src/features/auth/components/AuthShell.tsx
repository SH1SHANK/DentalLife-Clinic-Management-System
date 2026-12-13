import type { ReactNode } from "react"

const PREVIEW_VISITS = [
  {
    time: "09:30 AM",
    name: "Ananya Nair",
    op: "2026-0501",
    status: "In chair",
    dot: "var(--status-in-chair-fg)",
  },
  {
    time: "10:15 AM",
    name: "Karthik Subramanian",
    op: "2026-0502",
    status: "Checked in",
    dot: "var(--status-checked-in-fg)",
  },
  {
    time: "11:00 AM",
    name: "Meera Krishnan",
    op: "2026-0503",
    status: "Scheduled",
    dot: "var(--status-scheduled-fg)",
  },
] as const

/**
 * Shared authentication surface: asymmetric desktop split pairing a calm
 * clinical context column with a direct, unboxed form surface.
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
    <div className="grid min-h-dvh bg-white lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
      <aside className="hidden flex-col justify-between border-r border-(--color-border-subtle) bg-[#f4f7fa] px-12 py-10 lg:flex">
        <div className="flex items-center gap-2.5">
          <img
            src="/brand-assets/logo-no-bg.webp"
            alt="DentalLife"
            width={28}
            height={28}
            className="size-7 shrink-0 rounded-md object-contain"
          />
          <span className="font-heading text-dialog font-semibold tracking-[-0.02em] text-foreground">
            DentalLife
          </span>
        </div>

        <div className="my-auto max-w-[420px] py-8">
          <h2 className="font-heading text-[28px] font-medium leading-[1.2] tracking-[-0.02em] text-foreground">
            Patient records and chairside scheduling in one calm workspace
          </h2>
          <p className="mt-3 text-body leading-relaxed text-muted-foreground">
            Built for daily operatory flow — from morning intake to clinical visit notes.
          </p>

          <div
            aria-hidden="true"
            className="mt-8 rounded-xl border border-(--color-border-subtle) bg-white p-4 shadow-(--shadow-elev-1)"
          >
            <div className="mb-3 flex items-center justify-between border-b border-(--color-border-subtle) pb-2.5">
              <span className="text-meta font-medium text-foreground">
                Today&apos;s operatory
              </span>
              <span className="text-meta tabular-nums text-muted-foreground">
                3 visits
              </span>
            </div>
            <ul className="divide-y divide-(--color-border-subtle)">
              {PREVIEW_VISITS.map((visit) => (
                <li
                  key={visit.op}
                  className="flex items-center justify-between gap-3 py-2.5 first:pt-0.5 last:pb-0.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-body font-medium text-foreground">
                      {visit.name}
                    </p>
                    <p className="mt-0.5 text-meta tabular-nums text-muted-foreground">
                      {visit.time} · OP {visit.op}
                    </p>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1.5 text-meta text-muted-foreground">
                    <span
                      className="size-1.5 rounded-full"
                      style={{ backgroundColor: visit.dot }}
                    />
                    {visit.status}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <p className="text-meta text-muted-foreground">
          Authorized clinic staff only
        </p>
      </aside>

      <main className="flex flex-col justify-center bg-white px-6 py-10 sm:px-10">
        <div className="mx-auto w-full max-w-[360px]">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <img
              src="/brand-assets/logo-no-bg.webp"
              alt="DentalLife"
              width={28}
              height={28}
              className="size-7 shrink-0 rounded-md object-contain"
            />
            <span className="font-heading text-dialog font-semibold tracking-[-0.02em] text-foreground">
              DentalLife
            </span>
          </div>

          {kicker ? (
            <p className="mb-2 text-meta font-medium text-muted-foreground">{kicker}</p>
          ) : null}
          <h1 className="font-heading text-display font-semibold tracking-[-0.02em] text-foreground">
            {title}
          </h1>
          {subtitle ? (
            <p className="mt-1.5 text-body text-muted-foreground">
              {subtitle}
            </p>
          ) : null}
          {notice ? (
            <p
              role="status"
              className="mt-4 rounded-lg border border-(--color-border-subtle) bg-[#f6f8fa] px-3.5 py-2.5 text-body text-foreground"
            >
              {notice}
            </p>
          ) : null}

          <div className="mt-6">{children}</div>

          <p className="mt-8 text-meta text-muted-foreground lg:hidden">
            Authorized clinic staff only
          </p>
        </div>
      </main>
    </div>
  )
}
