import { lazy, Suspense } from "react"
import { RouterProvider } from "react-router/dom"
import { AuthProvider } from "@/features/auth"
import { ErrorBoundary } from "./ErrorBoundary"
import { router } from "./router"

const Toaster = lazy(() =>
  import("@/shared/ui/primitives/sonner").then(({ Toaster }) => ({ default: Toaster }))
)

export function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <RouterProvider router={router} />
        <Suspense fallback={null}>
          <Toaster />
        </Suspense>
      </AuthProvider>
    </ErrorBoundary>
  )
}
