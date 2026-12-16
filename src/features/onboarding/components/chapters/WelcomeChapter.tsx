import { WelcomeBrand } from "@/shared/ui/brand"

export function WelcomeChapter() {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center gap-5 py-6 text-center">
      <WelcomeBrand />
      <h1
        data-onboarding-heading
        tabIndex={-1}
        className="font-heading text-3xl leading-tight font-semibold tracking-tight text-balance text-foreground focus:outline-none sm:text-4xl"
      >
        Welcome to a better-organized clinic day.
      </h1>
      <p className="max-w-md text-base leading-relaxed text-text-muted">
        Your appointments, patients and visits — connected in one calm workspace.
      </p>
    </div>
  )
}
