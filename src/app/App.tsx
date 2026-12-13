import { lazy, Suspense, useEffect } from "react"
import { MotionConfig } from "motion/react"
import { RouterProvider } from "react-router/dom"
import { AuthProvider } from "@/features/auth"
import { ErrorBoundary } from "./ErrorBoundary"
import { router } from "./router"
import { initPwa } from "@/shared/pwa/register"
import { initInstallCapture } from "@/shared/pwa/install"
import { UpdatePrompt } from "@/shared/pwa/UpdatePrompt"
import { QueryProvider } from "./QueryProvider"

const Toaster = lazy(() =>
  import("@/shared/ui/primitives/sonner").then(({ Toaster }) => ({ default: Toaster }))
)

export function App() {
  useEffect(() => {
    initInstallCapture()
    initPwa()
  }, [])

  return (
    <MotionConfig reducedMotion="user">
      <ErrorBoundary>
        <AuthProvider>
          <QueryProvider>
            <RouterProvider router={router} />
            <Suspense fallback={null}>
              <Toaster />
            </Suspense>
            <UpdatePrompt />
          </QueryProvider>
        </AuthProvider>
      </ErrorBoundary>
    </MotionConfig>
  )
}
