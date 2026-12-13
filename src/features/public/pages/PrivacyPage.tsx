import { usePageMeta } from "@/shared/lib/usePageMeta"
import { PublicLayout } from "../components/PublicLayout"

export function PrivacyPage() {
  usePageMeta({
    title: "Privacy Policy — DentalLife",
    description:
      "Privacy Policy for DentalLife Clinic Management System, including patient data protection and Google API Limited Use compliance.",
    canonicalPath: "/privacy",
  })

  return (
    <PublicLayout>
      <article className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
        <p className="text-xs font-medium text-gray-500">Last updated: December 2026</p>
        <h1 className="mt-1 font-heading text-2xl font-semibold tracking-[-0.02em] text-gray-900 sm:text-3xl">
          Privacy Policy
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-gray-600">
          This Privacy Policy explains how DentalLife Clinic Management System
          (&ldquo;DentalLife&rdquo;) collects, uses, stores, and protects
          information when clinic staff and administrators use the application
          and its optional Google integrations.
        </p>

        <div className="mt-8 space-y-8 divide-y divide-gray-200 text-sm leading-relaxed text-gray-600">
          <section className="pt-6 first:pt-0">
            <h2 className="text-base font-semibold text-gray-900">
              1. Information We Collect
            </h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              <li>
                <strong className="font-medium text-gray-900">Staff Account Data:</strong>{" "}
                Full name, clinic email address, phone number, role, and
                designation provided during staff onboarding or profile updates.
              </li>
              <li>
                <strong className="font-medium text-gray-900">Patient &amp; Clinical Data:</strong>{" "}
                Patient demographics (name, OP number, age, sex, contact details,
                address), medical alerts, blood group, treatment records,
                appointment schedules, and uploaded clinical files or radiographs
                entered by authorized clinic staff.
              </li>
              <li>
                <strong className="font-medium text-gray-900">Authentication &amp; Audit Metadata:</strong>{" "}
                Sign-in timestamps, session state, and administrative access
                approval records required to enforce clinic security.
              </li>
            </ul>
          </section>

          <section className="pt-6">
            <h2 className="text-base font-semibold text-gray-900">
              2. Google User Data &amp; OAuth Integrations
            </h2>
            <p className="mt-2">
              DentalLife integrates with Google services strictly for authorized
              clinic operations:
            </p>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              <li>
                <strong className="font-medium text-gray-900">Google Calendar Synchronization:</strong>{" "}
                When enabled by a clinic administrator in Settings, DentalLife
                creates, updates, and cancels appointment events on the
                designated clinic Google Calendar and sends event invitations
                when a patient&apos;s email address is on file.
              </li>
              <li>
                <strong className="font-medium text-gray-900">Google Sign-In (when enabled):</strong>{" "}
                Used solely to verify staff identity (email address and basic
                profile) against an approved clinic membership. Google Sign-In
                does not grant access without administrator approval.
              </li>
              <li>
                <strong className="font-medium text-gray-900">Limited Use:</strong>{" "}
                DentalLife&apos;s use of information received from Google APIs
                adheres to the Google API Services User Data Policy, including
                Limited Use requirements. We do not sell Google user data or
                use it for advertising.
              </li>
            </ul>
          </section>

          <section className="pt-6">
            <h2 className="text-base font-semibold text-gray-900">
              3. How Information Is Used &amp; Stored
            </h2>
            <p className="mt-2">
              All clinical and administrative data is used exclusively to operate
              the dental clinic&apos;s scheduling, patient charting, and staff
              access workflows. Patient files are stored in private,
              access-controlled storage buckets and served only via short-lived
              signed URLs to authenticated, authorized staff.
            </p>
          </section>

          <section className="pt-6">
            <h2 className="text-base font-semibold text-gray-900">
              4. Data Sharing &amp; Retention
            </h2>
            <p className="mt-2">
              DentalLife does not sell or rent personal or clinical data to third
              parties. Data is processed only by infrastructure providers
              required to host the database, authentication, and optional
              calendar synchronization. Clinic administrators may deactivate
              staff accounts, archive patient records, or disconnect Google
              Calendar at any time.
            </p>
          </section>

          <section className="pt-6">
            <h2 className="text-base font-semibold text-gray-900">
              5. Contact
            </h2>
            <p className="mt-2">
              For privacy questions, data access requests, or integration
              revocation, contact your clinic administrator or email{" "}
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
