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
        <p className="text-xs font-medium text-text-muted">Last updated: December 2026</p>
        <p className="mt-1 text-xs text-cat-violet">Status: draft — pending final approval by the clinic before reliance.</p>
        <h1 className="mt-1 font-heading text-2xl font-semibold tracking-[-0.02em] text-text sm:text-3xl">
          Privacy Policy
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-text-muted">
          This Privacy Policy explains how DentalLife Clinic Management System
          (&ldquo;DentalLife&rdquo;) collects, uses, stores, and protects
          information when clinic staff and administrators use the application
          and its optional Google integrations. DentalLife is operated for a
          dental clinic in Chennai, Tamil Nadu, India, for its own staff;
          the clinic is responsible for the patient
          and staff information processed in the system. Infrastructure
          providers acting as processors are listed in section 4.
        </p>

        <div className="mt-8 space-y-8 divide-y divide-border text-sm leading-relaxed text-text-muted">
          <section className="pt-6 first:pt-0">
            <h2 className="text-base font-semibold text-text">
              1. Information We Collect
            </h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              <li>
                <strong className="font-medium text-text">Staff Account Data:</strong>{" "}
                Full name, clinic email address, phone number, role, and
                designation provided during staff onboarding or profile updates.
              </li>
              <li>
                <strong className="font-medium text-text">Patient &amp; Clinical Data:</strong>{" "}
                Patient demographics (name, OP number, age, sex, contact details,
                address), medical alerts, blood group, treatment records,
                appointment schedules, and uploaded clinical files or radiographs
                entered by authorized clinic staff.
              </li>
              <li>
                <strong className="font-medium text-text">Authentication &amp; Audit Metadata:</strong>{" "}
                Sign-in timestamps, session state, and administrative access
                approval records required to enforce clinic security.
              </li>
            </ul>
          </section>

          <section className="pt-6">
            <h2 className="text-base font-semibold text-text">
              2. Google User Data &amp; OAuth Integrations
            </h2>
            <p className="mt-2">
              DentalLife integrates with Google services strictly for authorized
              clinic operations:
            </p>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              <li>
                <strong className="font-medium text-text">Google Calendar invitations:</strong>{" "}
                When enabled, DentalLife shares the patient&apos;s email address,
                clinic details and appointment time with Google to request
                invitations, updates and cancellations. It does not include
                clinical notes, diagnoses or patient record numbers.
              </li>
              <li>
                <strong className="font-medium text-text">Google Sign-In (when enabled):</strong>{" "}
                Used solely to verify staff identity (email address and basic
                profile) against an approved staff account. Google Sign-In
                does not grant access without administrator approval.
              </li>
              <li>
                <strong className="font-medium text-text">Limited Use:</strong>{" "}
                DentalLife&apos;s use of information received from Google APIs
                adheres to the Google API Services User Data Policy, including
                Limited Use requirements. We do not sell Google user data or
                use it for advertising.
              </li>
            </ul>
          </section>

          <section className="pt-6">
            <h2 className="text-base font-semibold text-text">
              3. How Information Is Used, Stored &amp; Secured
            </h2>
            <p className="mt-2">
              All clinical and administrative data is used exclusively to operate
              the dental clinic&apos;s scheduling, patient charting, and staff
              access workflows. Patient files are stored privately in Cloudflare
              R2. Only authorized staff can request short-lived access links.
            </p>
            <p className="mt-2">
              Security measures include: access limited to individually approved
              staff accounts with clinic-defined roles (staff, administrator,
              super-administrator); database-level access rules that only permit
              active staff accounts; encrypted connections (HTTPS) for all
              application traffic; private file storage with short-lived,
              per-request access links; and audit records of sensitive actions
              (for example file previews, downloads, and settings changes) kept
              for clinic administration and security review.
            </p>
          </section>

          <section className="pt-6">
            <h2 className="text-base font-semibold text-text">
              4. Processors, Sharing, Transfers &amp; Retention
            </h2>
            <p className="mt-2">
              DentalLife does not sell or rent personal or clinical data to third
              parties. Data is processed only by the providers required to run
              the service: Supabase (database and sign-in hosting), Cloudflare
              (application hosting and private file storage), and — only when
              the clinic enables them — Google (calendar invitations and staff
              sign-in). Depending on these providers&apos; infrastructure, data
              may be processed on servers located outside India. Clinic
              administrators may deactivate staff accounts, archive patient
              records, or disconnect Google Calendar at any time.
            </p>
            <p className="mt-2">
              Retention: staff account data is kept while the account is active
              and as needed thereafter for security and audit records. Patient
              and clinical records are retained for the period the clinic
              determines under applicable professional and legal record-keeping
              obligations; records are not automatically deleted by the system.
              The clinic remains responsible for its own record-keeping and
              continuity arrangements.
            </p>
          </section>

          <section className="pt-6">
            <h2 className="text-base font-semibold text-text">
              5. Your Rights &amp; Grievances
            </h2>
            <p className="mt-2">
              Patients and staff may contact the clinic at the email in section 6
              to request access to their personal information, correction of
              inaccurate or incomplete information, or erasure where applicable.
              Erasure may be limited where the clinic must retain records under
              applicable law or professional obligations, or where the request
              concerns another person&apos;s data. If a patient is a minor, a
              parent or lawful guardian may make these requests on their behalf.
              The clinic will acknowledge grievances and privacy requests and
              respond within a reasonable period.
            </p>
          </section>

          <section className="pt-6">
            <h2 className="text-base font-semibold text-text">
              6. Contact
            </h2>
            <p className="mt-2">
              For privacy questions, data access requests, or integration
              revocation, contact your clinic administrator or email{" "}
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
