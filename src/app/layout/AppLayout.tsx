import { useAuth } from "@/features/auth"
import { notifyError } from "@/shared/lib/toast"
import { ShellLayout } from "./ShellLayout"

export function AppLayout() {
  const { role, email, signOut } = useAuth()
  return (
    <ShellLayout
      userEmail={email ?? undefined}
      userRole={role ?? undefined}
      onSignOut={() => void signOut().catch(() => notifyError("Could not sign out. Please try again."))}
    />
  )
}
