import { RouterProvider } from "react-router/dom"
import { AuthProvider } from "@/features/auth"
import { ErrorBoundary } from "./ErrorBoundary"
import { router } from "./router"
import { Toaster } from "@/shared/ui/primitives/sonner"

export function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <RouterProvider router={router} />
        <Toaster />
      </AuthProvider>
    </ErrorBoundary>
  )
}
