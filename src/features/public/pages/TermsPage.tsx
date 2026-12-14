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
        <p className="text-xs font-medium text-text-muted">Last updated: December 2026</p>
        <p className="mt-1 text-xs text-cat-violet">Status: draft — pending final approval by the clinic before reliance.</p>
        <h1 className="mt-1 font-heading text-2xl font-semibold tracking-[-0.02em] text-text sm:text-3xl">
          Terms of Service
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-text-muted">
          These Terms of Service govern access to and use of DentalLife Clinic
          Management System (&ldquo;DentalLife&rdquo;). By accessing or using
          DentalLife, you agree to these terms.
        </p>

        <div className="mt-8 space-y-8 divide-y divide-border text-sm leading-relaxed text-text-muted">
          <section className="pt-6 first:pt-0">
            <h2 className="text-base font-semibold text-text">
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
            <h2 className="text-base font-semibold text-text">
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
            <h2 className="text-base font-semibold text-text">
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
            <h2 className="text-base font-semibold text-text">
              4. Third-Party Integrations
            </h2>
            <p className="mt-2">
              Clinic administrators can enable Google Calendar invitations.
              DentalLife remains the appointment record even if Google is
              unavailable or an invitation does not reach the patient.
            </p>
          </section>

          <section className="pt-6">
            <h2 className="text-base font-semibold text-text">
              5. Account Suspension &amp; Termination
            </h2>
            <p className="mt-2">
              Clinic administrators may suspend, deactivate, or modify staff
              permissions at any time. Access immediately terminates upon
              account deactivation.
            </p>
          </section>

          <section className="pt-6">
            <h2 className="text-base font-semibold text-text">
              6. Availability
            </h2>
            <p className="mt-2">
              DentalLife is provided for the clinic&apos;s internal use. The
              clinic remains responsible for verifying clinical records,
              maintaining its own operational backups and continuity
              arrangements, and for decisions taken using information shown in
              the system. Service interruptions may occur during maintenance,
              provider outages, or loss of connectivity; the appointment record
              in DentalLife remains authoritative over third-party calendar
              copies.
            </p>
          </section>

          <section className="pt-6">
            <h2 className="text-base font-semibold text-text">
              7. Intellectual Property
            </h2>
            <p className="mt-2">
              The DentalLife application, its design, and its underlying
              software are owned by their respective rights holders and
              licensed for use as part of the clinic&apos;s system. Clinical
              records entered through the application belong to the clinic&apos;s
              practice records. Open-source components are used under their
              respective licences.
            </p>
          </section>

          <section className="pt-6">
            <h2 className="text-base font-semibold text-text">
              8. Governing Law
            </h2>
            <p className="mt-2">
              These Terms are governed by the laws applicable to the
              clinic&apos;s place of operation in India.
            </p>
          </section>

          <section className="pt-6">
            <h2 className="text-base font-semibold text-text">
              9. Third-Party Notices
            </h2>
            <p className="mt-2">
              DentalLife includes open-source components, used under their
              respective licences: React, React Router, Radix UI primitives,
              TanStack Query, Tailwind CSS, Motion, Sonner, cmdk, Zod,
              Supabase JS, libphonenumber-js, p-limit, clsx, tailwind-merge,
              React Hook Form, and React Error Boundary (MIT); class-variance-authority
              (Apache-2.0); Lucide icons (ISC); JSZip (MIT or GPL-3.0-or-later,
              used under MIT); Workbox (MIT). The Manrope and Outfit fonts are
             used under the SIL Open Font License 1.1. Avatar illustrations
              ("Gaze 3D" by DiceBear) are licensed under CC0 1.0. Full licence
              texts accompany each component in its distribution package.
            </p>
          </section>

          <section className="pt-6">
            <h2 className="text-base font-semibold text-text">
              10. Contact
            </h2>
            <p className="mt-2">
              Questions regarding these Terms of Service may be directed to{" "}
              <a
                href="mailto:cloud.dentallife@gmail.com"
                className="font-medium text-primary hover:underline"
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
