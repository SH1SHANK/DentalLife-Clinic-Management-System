import type { ReactNode } from "react"

const WORKSPACE_PILLARS = [
  {
    index: "01",
    title: "Unified patient records",
    detail: "Demographics, medical alerts, and visit history in one chart",
  },
  {
    index: "02",
    title: "Chairside scheduling",
    detail: "Live operatory slots with clear appointment status",
  },
  {
    index: "03",
    title: "Clinical attachments",
    detail: "Radiographs, intraoral photos, and treatment notes",
  },
] as const

/**
 * Shared authentication surface: asymmetric desktop split pairing a deep
 * clinical slate panel with a crisp, unboxed white form surface.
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
      <aside
        className="relative hidden flex-col justify-between overflow-hidden bg-[#0e202e] px-12 py-10 text-white lg:flex"
        style={{
          backgroundImage:
            "radial-gradient(rgb(255 255 255 / 0.06) 1px, transparent 1px)",
          backgroundSize: "24px 24px",
        }}
      >
        <div className="flex items-center gap-3">
          <span className="flex size-9 items-center justify-center rounded-md bg-white p-1.5 shadow-sm ring-1 ring-gray-200">
            <img
              src="/brand-assets/logo-no-bg.webp"
              alt="DentalLife"
              width={24}
              height={24}
              className="size-6 shrink-0 object-contain"
            />
          </span>
          <div>
            <span className="block font-heading text-sm font-semibold text-white">
              DentalLife
            </span>
            <span className="block text-xs text-slate-400">
              Clinic workspace
            </span>
          </div>
        </div>

        <div className="my-auto max-w-[440px] py-8">
          <p className="text-meta font-medium text-[#7cc4e8]">
            Clinical workspace
          </p>
          <h2 className="mt-2 font-heading text-[32px] font-medium leading-[1.18] tracking-[-0.025em] text-white">
            Calm precision for every chairside visit
          </h2>
          <p className="mt-3 text-body leading-relaxed text-slate-300">
            Patient charts, operatory scheduling, and clinical records unified for your entire practice.
          </p>

          <dl className="mt-10 divide-y divide-white/10 border-y border-white/10">
            {WORKSPACE_PILLARS.map((item) => (
              <div key={item.index} className="flex items-baseline gap-4 py-3.5">
                <dt className="shrink-0 font-mono text-meta tabular-nums text-[#7cc4e8]">
                  {item.index}
                </dt>
                <dd className="min-w-0">
                  <p className="text-body font-medium text-white">
                    {item.title}
                  </p>
                  <p className="mt-0.5 text-meta text-slate-300/80">
                    {item.detail}
                  </p>
                </dd>
              </div>
            ))}
          </dl>
        </div>

        <p className="text-meta text-slate-400">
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
