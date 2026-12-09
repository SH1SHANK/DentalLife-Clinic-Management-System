import { useState } from "react"
import { SignInForm } from "./SignInForm"
import { ForgotPasswordForm } from "./ForgotPasswordForm"
import { RequestAccessForm } from "./RequestAccessForm"
import { UpdatePasswordForm } from "./UpdatePasswordForm"

export type AuthMode =
  "sign_in" | "forgot_password" | "update_password" | "request_access"

function BrandLockup({ inverted = false }: { inverted?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <img
        src="/brand-assets/logo-no-bg.webp"
        alt="DentalLife"
        width={32}
        height={32}
        className="size-8 shrink-0 rounded-md object-contain"
      />
      <span
        className={
          inverted
            ? "font-heading text-xl font-bold tracking-[-0.02em] text-[var(--color-on-brand-tertiary)]"
            : "font-heading text-xl font-bold tracking-[-0.02em] text-foreground"
        }
      >
        DentalLife
      </span>
    </div>
  )
}

interface LoginCardProps {
  initialMode?: AuthMode
  onPasswordUpdated?: () => void
}

export function LoginCard({
  initialMode = "sign_in",
  onPasswordUpdated,
}: LoginCardProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode)
  const [email, setEmail] = useState("")

  function switchMode(next: AuthMode, nextEmail: string) {
    setEmail(nextEmail)
    setMode(next)
  }

  return (
    <div className="grid min-h-dvh bg-background lg:grid-cols-2">
      {/* Desktop Brand Panel (lg+) */}
      <aside className="relative hidden overflow-hidden lg:flex flex-col justify-between bg-[var(--color-brand-tertiary)] p-12 text-[var(--color-on-brand-tertiary)]">
        <div>
          <BrandLockup inverted />
        </div>
        <div className="max-w-sm border-t border-[var(--color-on-brand-tertiary)]/15 pt-6">
          <p className="editorial-kicker editorial-kicker--on-brand">
            Clinic record
          </p>
          <p className="mt-3 font-heading text-2xl font-semibold leading-snug tracking-[-0.02em] text-[var(--color-on-brand-tertiary)]/95">
            Patient records, treatment plans, and daily clinic scheduling.
          </p>
        </div>
      </aside>

      {/* Form Panel */}
      <main className="flex min-h-dvh flex-col justify-center px-5 py-10 sm:px-10">
        <div
          key={mode}
          className="mx-auto w-full max-w-sm animate-in fade-in slide-in-from-bottom-1 duration-200"
        >
          {/* Compact lockup below lg */}
          <div className="mb-8 lg:hidden">
            <BrandLockup />
          </div>

          <div className="mb-7">
            <h1 className="font-heading text-2xl font-semibold tracking-[-0.02em] text-foreground">
              {mode === "sign_in" && "Sign in"}
              {mode === "forgot_password" && "Reset password"}
              {mode === "update_password" && "Set new password"}
              {mode === "request_access" && "Request access"}
            </h1>
            <p className="mt-1.5 text-sm text-muted-foreground">
              {mode === "sign_in" &&
                "Enter your credentials to open the clinic workspace."}
              {mode === "forgot_password" &&
                "Enter your email to receive a password reset link."}
              {mode === "update_password" &&
                "Choose a new password for your clinic account."}
              {mode === "request_access" &&
                "Submit your details for clinic administrator approval."}
            </p>
          </div>

          {mode === "sign_in" && <SignInForm email={email} onSwitch={switchMode} />}
          {mode === "forgot_password" && (
            <ForgotPasswordForm email={email} onBack={(nextEmail) => switchMode("sign_in", nextEmail)} />
          )}
          {mode === "update_password" && <UpdatePasswordForm onPasswordUpdated={onPasswordUpdated} />}
          {mode === "request_access" && (
            <RequestAccessForm email={email} onBack={(nextEmail) => switchMode("sign_in", nextEmail)} />
          )}
        </div>
      </main>
    </div>
  )
}
