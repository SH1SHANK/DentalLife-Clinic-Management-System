import { CalendarDays, FileText, ShieldCheck, Users } from "lucide-react"
import { Link } from "react-router"
import { usePageMeta } from "@/shared/lib/usePageMeta"
import { Button } from "@/shared/ui/primitives/button"
import { PublicLayout } from "../components/PublicLayout"

const CAPABILITIES = [
  {
    icon: Users,
    title: "Patient records & demographics",
    description:
      "Maintain structured OP numbers, contact details, medical alerts, blood groups, and clinical notes in one searchable directory.",
  },
  {
    icon: CalendarDays,
    title: "Scheduling & appointment invitations",
    description:
      "Manage daily, weekly, and monthly chairside appointments with status tracking and optional Google Calendar invitations.",
  },
  {
    icon: FileText,
    title: "Treatments & clinical attachments",
    description:
      "Record completed dental procedures and securely store radiographs, intraoral photos, and patient consent documents.",
  },
  {
    icon: ShieldCheck,
    title: "Role-based clinic access",
    description:
      "Administrator-reviewed staff onboarding with role-scoped permissions for doctors, front-desk staff, and clinic administrators.",
  },
] as const

export function HomePage() {
  usePageMeta({
    title: "DentalLife — Clinic Management System",
    description:
      "Clinical records, patient management, treatment logging, and chairside scheduling for dental practices.",
    canonicalPath: "/",
  })

  return (
    <PublicLayout>
      <section className="border-b border-border bg-surface">
        <div className="mx-auto max-w-5xl px-4 py-14 sm:px-6 sm:py-20">
          <p className="text-xs font-medium text-primary">
            DentalLife Clinic Management System
          </p>
          <h1 className="mt-2 max-w-2xl font-heading text-3xl font-semibold tracking-[-0.025em] text-text sm:text-4xl">
            Clinical records and chairside scheduling for dental practices.
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-text-muted">
            DentalLife unifies patient registration, medical alerts, treatment
            logging, clinical file storage, and operatory appointment scheduling
            into a focused workspace for authorized clinic staff.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Button asChild variant="primary" size="md">
              <Link to="/login">Sign in to workspace</Link>
            </Button>
            <Button asChild variant="outline" size="md">
              <Link to="/request-access">Request staff access</Link>
            </Button>
          </div>
        </div>
      </section>

      <section className="bg-surface-low/60">
        <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 sm:py-16">
          <h2 className="font-heading text-lg font-semibold text-text">
            Core clinic workflows
          </h2>
          <p className="mt-1 text-sm text-text-muted">
            Built for day-to-day dental clinic operations with strict access
            controls.
          </p>

          <dl className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2">
            {CAPABILITIES.map((item) => (
              <div
                key={item.title}
                className="rounded-lg border border-border bg-surface p-5"
              >
                <dt className="flex items-center gap-2.5 text-sm font-semibold text-text">
                  <item.icon
                    className="size-4 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                  {item.title}
                </dt>
                <dd className="mt-2 text-sm leading-relaxed text-text-muted">
                  {item.description}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
    </PublicLayout>
  )
}
