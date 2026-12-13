import type { ReactNode } from "react"
import { Link } from "react-router"
import { Button } from "@/shared/ui/primitives/button"

interface PublicLayoutProps {
  children: ReactNode
}

export function PublicLayout({ children }: PublicLayoutProps) {
  return (
    <div className="flex min-h-dvh flex-col bg-white text-gray-900">
      <header className="sticky top-0 z-10 border-b border-gray-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link
            to="/"
            className="flex items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/30 rounded-md"
          >
            <span className="flex size-8 items-center justify-center rounded-md bg-white p-1 shadow-xs ring-1 ring-gray-200">
              <img
                src="/brand-assets/logo-no-bg.webp"
                alt="DentalLife"
                width={22}
                height={22}
                className="size-5.5 shrink-0 object-contain"
              />
            </span>
            <span className="font-heading text-base font-semibold tracking-[-0.02em] text-gray-900">
              DentalLife
            </span>
          </Link>

          <nav aria-label="Public navigation" className="flex items-center gap-2 sm:gap-3">
            <Link
              to="/privacy"
              className="hidden text-sm font-medium text-gray-600 transition-colors hover:text-gray-900 sm:inline-block"
            >
              Privacy
            </Link>
            <Link
              to="/terms"
              className="hidden text-sm font-medium text-gray-600 transition-colors hover:text-gray-900 sm:inline-block"
            >
              Terms
            </Link>
            <Button asChild variant="secondary" size="sm">
              <Link to="/request-access">Request access</Link>
            </Button>
            <Button asChild variant="primary" size="sm">
              <Link to="/login">Sign in</Link>
            </Button>
          </nav>
        </div>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-gray-200 bg-gray-50">
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-3 px-4 py-6 text-xs text-gray-500 sm:flex-row sm:px-6">
          <p>© {new Date().getFullYear()} DentalLife Clinic Management System. Authorized clinic use.</p>
          <div className="flex items-center gap-4">
            <Link to="/home" className="transition-colors hover:text-gray-900">
              Home
            </Link>
            <Link to="/privacy" className="transition-colors hover:text-gray-900">
              Privacy Policy
            </Link>
            <Link to="/terms" className="transition-colors hover:text-gray-900">
              Terms of Service
            </Link>
          </div>
        </div>
      </footer>
    </div>
  )
}
