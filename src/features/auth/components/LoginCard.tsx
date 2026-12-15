import { useState } from "react"
import { AuthShell } from "./AuthShell"
import { SignInForm } from "./SignInForm"
import { ForgotPasswordForm } from "./ForgotPasswordForm"
import { RequestAccessForm } from "./RequestAccessForm"
import { UpdatePasswordForm } from "./UpdatePasswordForm"
import { AuthDiscoveryMessage } from "@/shared/ui/composites/contextual-tip"

export type AuthMode =
  "sign_in" | "forgot_password" | "update_password" | "request_access"

const MODE_COPY: Record<AuthMode, { title: string; subtitle: string }> = {
  sign_in: {
    title: "Welcome back",
    subtitle: "Sign in to your DentalLife workspace.",
  },
  forgot_password: {
    title: "Reset password",
    subtitle: "Enter your email and we'll send you a reset link.",
  },
  update_password: {
    title: "Set new password",
    subtitle: "Choose a new password for your clinic account.",
  },
  request_access: {
    title: "Request access",
    subtitle: "Tell us who you are — the clinic administrator reviews every request.",
  },
}

interface LoginCardProps {
  initialMode?: AuthMode
  onPasswordUpdated?: () => void
  /** Context notice (expired session, invalid/expired link…). */
  notice?: string | null
  /**
   * "panel" renders only the form column (no full-page AuthShell) so the
   * same sign-in/forgot/request flows can be reused inside the suspended-
   * workspace reauthentication dialog. The host surface owns the heading.
   */
  presentation?: "shell" | "panel"
  /** Prefills the sign-in email (reauthentication for the previous user). */
  initialEmail?: string
}

export function LoginCard({
  initialMode = "sign_in",
  onPasswordUpdated,
  notice,
  presentation = "shell",
  initialEmail,
}: LoginCardProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode)
  const [email, setEmail] = useState(initialEmail ?? "")

  function switchMode(next: AuthMode, nextEmail: string) {
    setEmail(nextEmail)
    setMode(next)
  }

  const copy = MODE_COPY[mode]

  const formColumn = (
    <>
      <div key={mode} className="animate-in fade-in slide-in-from-bottom-1 duration-200">
        {mode === "sign_in" && <SignInForm email={email} onSwitch={switchMode} />}
        {mode === "forgot_password" && (
          <ForgotPasswordForm email={email} onBack={(nextEmail) => switchMode("sign_in", nextEmail)} />
        )}
        {mode === "update_password" && <UpdatePasswordForm onPasswordUpdated={onPasswordUpdated} />}
        {mode === "request_access" && (
          <RequestAccessForm email={email} onBack={(nextEmail) => switchMode("sign_in", nextEmail)} />
        )}
      </div>
      {mode === "sign_in" || mode === "update_password" ? (
        <div className="mt-6 border-t border-border pt-4">
          <AuthDiscoveryMessage />
        </div>
      ) : null}
    </>
  )

  if (presentation === "panel") {
    return <div>{formColumn}</div>
  }

  return (
    <AuthShell title={copy.title} subtitle={copy.subtitle} notice={mode === initialMode ? notice : null}>
      {formColumn}
    </AuthShell>
  )
}
