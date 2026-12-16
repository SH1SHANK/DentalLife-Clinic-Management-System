import * as React from "react"
import {
  CalendarDays,
  Check,
  LayoutDashboard,
  ShieldCheck,
  User,
  Users,
} from "lucide-react"
import { hasCapability, useAuth, type Capability, type ClinicRole } from "@/features/auth"
import { formatRoleLabel } from "@/shared/lib/clinic-role"
import { Kbd } from "@/shared/ui/primitives/kbd"
import { cn } from "@/shared/lib/utils"

/**
 * Chapter 3 — Your workspace, by role.
 *
 * Capability rows come from the real capability map
 * (`hasCapability`) filtered to what the signed-in user actually
 * has. Role rows are a preview only: selecting another role shows
 * the capabilities shared with your own access (plus an unnamed
 * count of any additional ones), never presenting another role's
 * exclusive capabilities as yours.
 */
const CAPABILITY_GROUPS: ReadonlyArray<{
  title: string
  items: ReadonlyArray<{ capability: Capability; label: string }>
}> = [
  {
    title: "Today & schedule",
    items: [
      { capability: "dashboard.view", label: "See today’s overview" },
      { capability: "appointments.view", label: "View appointments and the calendar" },
    ],
  },
  {
    title: "Patients",
    items: [
      { capability: "patients.view", label: "View patient records" },
      { capability: "patients.manage", label: "Add and edit patients" },
      { capability: "patients.change_op_number", label: "Change a patient’s OP number" },
      { capability: "patient-files.delete_saved", label: "Delete saved patient files" },
    ],
  },
  {
    title: "Team & clinic",
    items: [
      { capability: "team.view", label: "Open Team & Access" },
      { capability: "team.manage", label: "Manage team members" },
      { capability: "team.manage_roles", label: "Assign roles" },
      { capability: "team.manage_admins", label: "Manage administrators" },
      { capability: "settings.manage", label: "Manage clinic settings" },
    ],
  },
  {
    title: "Account",
    items: [{ capability: "profile.view", label: "Open your profile" }],
  },
]

const ROLE_ORDER: readonly ClinicRole[] = ["staff", "admin", "super_admin"]

function ShortcutHint() {
  const isMac = React.useMemo(
    () =>
      typeof navigator !== "undefined" &&
      /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent),
    [],
  )
  return (
    <p className="flex flex-wrap items-center gap-1.5 text-sm text-text-muted">
      Press{" "}
      {isMac ? (
        <Kbd>⌘K</Kbd>
      ) : (
        <>
          <Kbd>Ctrl</Kbd>+<Kbd>K</Kbd>
        </>
      )}{" "}
      anywhere to open quick search.
    </p>
  )
}

export function RoleWorkspaceChapter() {
  const { role, can } = useAuth()
  const [selectedOverride, setSelectedOverride] = React.useState<ClinicRole | null>(null)
  const [announcement, setAnnouncement] = React.useState("")
  const announcementAltRef = React.useRef(false)
  const announcePreview = (candidate: ClinicRole) => {
    // Alternate a trailing no-break space so re-selecting the same
    // role still re-announces (polite regions swallow repeats).
    announcementAltRef.current = !announcementAltRef.current
    setAnnouncement(
      announcementAltRef.current
        ? `Showing ${formatRoleLabel(candidate)} capabilities\u00A0`
        : `Showing ${formatRoleLabel(candidate)} capabilities`,
    )
  }
  const selectedRole: ClinicRole = selectedOverride ?? role ?? "staff"
  const isCurrentRole = role !== null && selectedRole === role

  // Capabilities shown for the selected role, intersected with the
  // signed-in user's own access: another role's exclusive
  // capabilities are counted, never named, for a lower-privileged
  // viewer; a higher-privileged viewer previewing a lower role sees
  // that role's (subset) list in full.
  const shownGroups = CAPABILITY_GROUPS.map((group) => ({
    title: group.title,
    items: group.items.filter(
      (item) => hasCapability(selectedRole, item.capability) && can(item.capability),
    ),
  })).filter((group) => group.items.length > 0)

  const additionalCount = CAPABILITY_GROUPS.reduce(
    (total, group) =>
      total +
      group.items.filter(
        (item) => hasCapability(selectedRole, item.capability) && !can(item.capability),
      ).length,
    0,
  )

  const navItems = [
    { label: "Today", icon: LayoutDashboard, active: true },
    { label: "Patients", icon: Users, active: false },
    { label: "Calendar", icon: CalendarDays, active: false },
    { label: "Profile", icon: User, active: false },
    ...(can("team.view")
      ? [{ label: "Team & Access", icon: ShieldCheck, active: false }]
      : []),
  ]

  return (
    <div className="grid gap-8 pt-6 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-10">
      <div className="min-w-0">
        <h1
          data-onboarding-heading
          tabIndex={-1}
          className="font-heading text-3xl leading-tight font-bold tracking-[-0.02em] text-foreground focus:outline-none sm:text-4xl"
        >
          Your workspace, by role
        </h1>
        <p className="mt-3 text-base leading-relaxed text-text-muted">
          {role
            ? `You're signed in as ${formatRoleLabel(role)}.`
            : "You're signed in to DentalLife."}
        </p>

        <div className="mt-5 space-y-2" role="group" aria-label="Preview a role">
          {ROLE_ORDER.map((candidate) => {
            const selected = candidate === selectedRole
            const isYours = candidate === role
            return (
              <button
                key={candidate}
                type="button"
                aria-pressed={selected}
                onClick={() => {
                  setSelectedOverride(candidate)
                  announcePreview(candidate)
                }}
                className={cn(
                  "flex min-h-11 w-full items-center gap-3 rounded-lg border px-3.5 py-2.5 text-left transition-colors duration-[var(--motion-hover)] ease-[var(--ease-out)] pointer-coarse:min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 focus-visible:ring-offset-1",
                  selected
                    ? "border-primary/40 bg-primary-soft"
                    : "border-border bg-surface hover:bg-hover-subtle",
                )}
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-foreground">
                    {formatRoleLabel(candidate)}
                  </span>
                  <span className="block text-xs text-text-muted">
                    {isYours ? "Your role" : "Preview only"}
                  </span>
                </span>
                {selected ? (
                  <Check aria-hidden="true" className="size-4 shrink-0 text-primary-hover" />
                ) : null}
              </button>
            )
          })}
        </div>
        <p className="mt-3 text-sm leading-relaxed text-text-muted">
          Your access is set by your clinic administrator.
        </p>
        <div className="mt-4">
          <ShortcutHint />
        </div>
        <span aria-live="polite" aria-atomic="true" className="sr-only">
          {announcement}
        </span>
      </div>

      <div className="min-w-0">
        {/* Desktop sidebar sliver; mobile bottom-bar mock below. */}
        <div
          aria-hidden="true"
          className="mb-4 hidden rounded-xl border border-border bg-surface-nav p-2.5 sm:block"
        >
          <ul className="flex flex-wrap gap-1">
            {navItems.map((item) => (
              <li
                key={item.label}
                className={cn(
                  "flex items-center gap-2 rounded-md px-2.5 py-1.5 text-xs font-medium",
                  item.active ? "bg-primary-soft text-primary-hover" : "text-text-muted",
                )}
              >
                <item.icon aria-hidden="true" className="size-4 shrink-0" />
                <span>{item.label}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-border bg-surface-low p-4 sm:p-5">
          <h2 className="font-heading text-base leading-6 font-semibold tracking-[-0.015em] text-foreground">
            {isCurrentRole
              ? "What you can do"
              : `${formatRoleLabel(selectedRole)} preview`}
          </h2>
          {!isCurrentRole ? (
            <p className="mt-1 text-sm leading-relaxed text-text-muted">
              Preview only — this does not change your access.
            </p>
          ) : null}
          <div key={selectedRole} className="mt-4 space-y-4 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-200">
            {shownGroups.map((group) => (
              <div key={group.title}>
                <h3 className="text-sm leading-5 font-semibold tracking-[0.08em] text-text-muted uppercase">
                  {group.title}
                </h3>
                <ul className="mt-1.5 space-y-1.5">
                  {group.items.map((item) => (
                    <li
                      key={item.capability}
                      className="flex items-start gap-2 text-sm leading-relaxed text-foreground"
                    >
                      <Check
                        aria-hidden="true"
                        className="mt-0.5 size-4 shrink-0 text-success-text"
                      />
                      <span>{item.label}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          {additionalCount > 0 ? (
            <p className="mt-4 border-t border-border pt-3 text-sm leading-relaxed text-text-muted">
              <span className="tabular-nums">+{additionalCount}</span> more{" "}
              {formatRoleLabel(selectedRole)} capabilities are not included in your access.
            </p>
          ) : null}
        </div>

        {/* Mobile bottom-nav mock. */}
        <div
          aria-hidden="true"
          className="mt-4 rounded-xl border border-border bg-surface-nav px-2 py-2 sm:hidden"
        >
          <ul className="flex items-stretch justify-between">
            {navItems.map((item) => (
              <li
                key={item.label}
                className={cn(
                  "flex flex-col items-center gap-1 rounded-md px-2 py-1.5 text-xs leading-4 font-medium",
                  item.active ? "text-primary-hover" : "text-text-muted",
                )}
              >
                <item.icon aria-hidden="true" className="size-5 shrink-0" />
                <span className="max-w-16 truncate">{item.label}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}
