import { usePageMeta } from "@/shared/lib/usePageMeta"
import { PublicLayout } from "../components/PublicLayout"

export function TermsPage() {
  usePageMeta({
    title: "Terms of Service — DentalLife",
    description:
      "Terms of Service governing authorized clinic staff access and clinical record usage in DentalLife.",
    canonicalPath: "/terms",
  })

  return (
    <PublicLayout>
      <article className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
        <p className="text-xs font-medium text-gray-500">Last updated: December 2026</p>
        <h1 className="mt-1 font-heading text-2xl font-semibold tracking-[-0.02em] text-gray-900 sm:text-3xl">
          Terms of Service
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-gray-600">
          These Terms of Service govern access to and use of DentalLife Clinic
          Management System (&ldquo;DentalLife&rdquo;). By accessing or using
          DentalLife, you agree to these terms.
        </p>

        <div className="mt-8 space-y-8 divide-y divide-gray-200 text-sm leading-relaxed text-gray-600">
          <section className="pt-6 first:pt-0">
            <h2 className="text-base font-semibold text-gray-900">
              1. Authorized Clinic Access
            </h2>
            <p className="mt-2">
              DentalLife is intended solely for authorized dental clinic staff,
              practitioners, and administrators. Staff accounts require
              invitation or administrator approval prior to accessing patient
              records, scheduling, or clinic settings.
            </p>
          </section>

          <section className="pt-6">
            <h2 className="text-base font-semibold text-gray-900">
              2. Acceptable Use &amp; Confidentiality
            </h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              <li>
                You are responsible for maintaining the confidentiality of your
                sign-in credentials and session.
              </li>
              <li>
                You must only access, record, and modify patient information as
                required for legitimate clinical or administrative duties.
              </li>
              <li>
                You must not attempt to bypass role-based access controls,
                extract bulk patient data without authorization, or share
                private file links externally.
              </li>
            </ul>
          </section>

          <section className="pt-6">
            <h2 className="text-base font-semibold text-gray-900">
              3. Clinical Responsibility
            </h2>
            <p className="mt-2">
              DentalLife is a clinical record and scheduling tool. Treating
              practitioners remain solely responsible for clinical judgment,
              diagnoses, treatment decisions, and verifying patient medical
              alerts prior to care.
            </p>
          </section>

          <section className="pt-6">
            <h2 className="text-base font-semibold text-gray-900">
              4. Third-Party Integrations
            </h2>
            <p className="mt-2">
              Optional integrations such as Google Calendar synchronization are
              controlled by clinic administrators. DentalLife remains the system
              of record for clinic appointments; synchronization availability
              depends on external provider uptime and valid authorization.
            </p>
          </section>

          <section className="pt-6">
            <h2 className="text-base font-semibold text-gray-900">
              5. Account Suspension &amp; Termination
            </h2>
            <p className="mt-2">
              Clinic administrators may suspend, deactivate, or modify staff
              permissions at any time. Access immediately terminates upon
              account deactivation.
            </p>
          </section>

          <section className="pt-6">
            <h2 className="text-base font-semibold text-gray-900">
              6. Contact
            </h2>
            <p className="mt-2">
              Questions regarding these Terms of Service may be directed to{" "}
              <a
                href="mailto:cloud.dentallife@gmail.com"
                className="font-medium text-blue-700 hover:underline"
              >
                cloud.dentallife@gmail.com
              </a>
              .
            </p>
          </section>
        </div>
      </article>
    </PublicLayout>
  )
}
