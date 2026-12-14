import * as React from "react"
import { motion } from "motion/react"
import {
  Briefcase,
  CalendarDays,
  Camera,
  Check,
  ChevronRight,
  Download,
  Globe,
  KeyRound,
  Keyboard,
  LayoutGrid,
  Mail,
  MonitorSmartphone,
  TriangleAlert,
  Palette,
  Pencil,
  RotateCcw,
  ScanFace,
  ShieldCheck,
  SlidersHorizontal,
  UserRound,
  Users,
  Vibrate,
} from "lucide-react"
import { Link, useSearchParams } from "react-router"
import { notifyError, notifySuccess } from "@/shared/lib/toast"
import { useShellHeader } from "@/shared/ui/shell"
import { Alert, AlertDescription } from "@/shared/ui/primitives/alert"
import { Avatar, AvatarFallback, AvatarImage } from "@/shared/ui/primitives/avatar"
import { Badge } from "@/shared/ui/primitives/badge"
import { Button } from "@/shared/ui/primitives/button"
import { ConfirmDialog } from "@/shared/ui/composites"
import { Field, FieldLabel } from "@/shared/ui/primitives/field"
import { Input } from "@/shared/ui/primitives/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/ui/primitives/select"
import { Spinner } from "@/shared/ui/primitives/spinner"
import { hapticsSupported, isHapticsEnabled, setHapticsEnabled } from "@/shared/lib/haptics"
import {
  PATIENT_DIRECTORY_COLUMNS,
  isDarkTheme,
  resetWorkspacePreferences,
  setWorkspacePreference,
  setWorkspacePreferences,
  useWorkspacePreferences,
  type AccentId,
  type CalendarDefaultView,
  type Density,
  type MotionPref,
  type TextSize,
  type LandingPage,
  type SidebarMode,
  type ThemeMode,
} from "@/shared/lib/preferences"
import {
  canNativePrompt,
  currentPlatform,
  isInstalled,
  onInstallAvailabilityChange,
  promptInstall,
} from "@/shared/pwa/install"
import { isPasskeySupported, listPasskeys, signOutEverywhere, signOutOtherDevices } from "@/features/auth"
import { ProfilePhotoDialog } from "../components/ProfilePhotoDialog"
import { PasskeysManager } from "../components/PasskeysManager"
import {
  ChangeEmailDialog,
  ChangePasswordDialog,
  KeyboardShortcutsDialog,
} from "../components/SecurityDialogs"
import { LivePreview } from "../components/LivePreview"
import { AdministrationTab } from "../components/AdministrationTab"
import {
  SegmentedControl,
  SettingsCard,
  SettingsIcon,
  SettingsRow,
  SettingsSwitch,
} from "../components/SettingsRow"
import { loadUserProfile, removeUserAvatar, updateUserProfile, uploadUserAvatar, type UserProfileRecord } from "../api/profile.ts"
import { profileKeys, profilePolicy } from "../api/query-keys.ts"
import { useAuth } from "@/features/auth"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { ANONYMOUS_IDENTITY } from "@/shared/lib/query-identity"
import { trackCriticalOperation } from "@/shared/lib/critical-operations"
import { safeErrorMessage } from "@/shared/lib/errors"
import { formatKolkataDateTime as formatKolkataDate } from "@/shared/lib/date"
import { formatRoleLabel as roleLabel } from "@/shared/lib/clinic-role"
import { isSupabaseConfigured } from "@/shared/config/env"
import { cn } from "@/shared/lib/utils"

type SectionId = "overview" | "personal" | "security" | "appearance" | "workspace" | "devices" | "administration"

let lastProfileTab: SectionId = "overview"

const SECTIONS: { id: SectionId; label: string; icon: React.ElementType }[] = [
  { id: "overview", label: "Overview", icon: LayoutGrid },
  { id: "personal", label: "Personal information", icon: UserRound },
  { id: "security", label: "Security & sign-in", icon: ShieldCheck },
  { id: "appearance", label: "Appearance", icon: Palette },
  { id: "workspace", label: "Workspace preferences", icon: SlidersHorizontal },
  { id: "devices", label: "Devices & Sessions", icon: MonitorSmartphone },
  { id: "administration", label: "Administration", icon: ShieldCheck },
]

const ACCENTS: { id: AccentId; label: string; swatch: string }[] = [
  { id: "blue", label: "DentalLife Blue", swatch: "#2563eb" },
  { id: "ocean", label: "Ocean", swatch: "#0369a1" },
  { id: "indigo", label: "Indigo", swatch: "#4f46e5" },
  { id: "teal", label: "Teal", swatch: "#0f766e" },
  { id: "emerald", label: "Emerald", swatch: "#047857" },
  { id: "violet", label: "Violet", swatch: "#7c3aed" },
  { id: "rose", label: "Rose", swatch: "#be185d" },
  { id: "slate", label: "Graphite", swatch: "#475569" },
]

const PATIENT_SORT_OPTIONS: { value: string; label: string }[] = [
  { value: "updated_at:desc", label: "Recently updated" },
  { value: "full_name:asc", label: "Name (A–Z)" },
  { value: "full_name:desc", label: "Name (Z–A)" },
  { value: "op_number:asc", label: "OP number" },
  { value: "created_at:desc", label: "Recently registered" },
]

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("")
}

function ThemePreviewMock({ mode }: { mode: ThemeMode }) {
  const darkHalf = (key: string) => (
    <div key={key} className="flex h-full flex-1">
      <div className="w-[30%] space-y-1.5 bg-gray-800 p-1.5">
        <div className="h-2 w-3/4 rounded-full bg-blue-500/70" />
        <div className="h-1.5 w-full rounded-full bg-gray-600" />
        <div className="h-1.5 w-5/6 rounded-full bg-gray-700" />
      </div>
      <div className="flex-1 space-y-1.5 bg-gray-900 p-1.5">
        <div className="h-2 w-2/3 rounded-full bg-gray-600" />
        <div className="h-1.5 w-full rounded-full bg-gray-700" />
        <div className="h-1.5 w-4/5 rounded-full bg-blue-500" />
        <div className="h-1.5 w-full rounded-full bg-gray-700" />
      </div>
    </div>
  )
  const lightHalf = (key: string) => (
    <div key={key} className="flex h-full flex-1">
      <div className="w-[30%] space-y-1.5 bg-gray-100 p-1.5">
        <div className="h-2 w-3/4 rounded-full bg-blue-600" />
        <div className="h-1.5 w-full rounded-full bg-gray-300" />
        <div className="h-1.5 w-5/6 rounded-full bg-gray-200" />
      </div>
      <div className="flex-1 space-y-1.5 bg-white p-1.5">
        <div className="h-2 w-2/3 rounded-full bg-gray-300" />
        <div className="h-1.5 w-full rounded-full bg-gray-200" />
        <div className="h-1.5 w-4/5 rounded-full bg-blue-600" />
        <div className="h-1.5 w-full rounded-full bg-gray-200" />
      </div>
    </div>
  )
  return (
    <div className="flex h-20 overflow-hidden rounded-lg border border-border" aria-hidden="true">
      {mode === "light" ? lightHalf("light") : mode === "dark" ? darkHalf("dark") : (<>{lightHalf("l")}{darkHalf("d")}</>)}
    </div>
  )
}

export function ProfilePage() {
  const { state: authState, can } = useAuth()
  const prefs = useWorkspacePreferences()
  const identity = React.useMemo(
    () =>
      authState.status === "ready"
        ? { userId: authState.userId, role: authState.access.role }
        : ANONYMOUS_IDENTITY,
    [authState],
  )
  const queryClient = useQueryClient()
  const profileQuery = useQuery({
    queryKey: profileKeys.me(identity),
    queryFn: () => {
      if (!isSupabaseConfigured) throw new Error("Supabase is not configured.")
      return loadUserProfile()
    },
    enabled: authState.status === "ready",
    ...profilePolicy,
  })
  const profile = profileQuery.data?.profile ?? null
  const avatarSignedUrl = profileQuery.data?.avatarSignedUrl ?? null
  const identityProviders = profileQuery.data?.identityProviders ?? []
  const loading = profileQuery.isPending
  const pageError = !isSupabaseConfigured
    ? "Supabase is not configured."
    : profileQuery.isError && !profileQuery.data
      ? safeErrorMessage(profileQuery.error)
      : null
  const seededProfileId = React.useRef<string | null>(null)

  const [searchParams, setSearchParams] = useSearchParams()
  const canAdmin = can("settings.manage")
  const paramTab = ((): SectionId | null => {
    const raw = searchParams.get("tab")
    const valid: SectionId[] = ["overview", "personal", "security", "appearance", "workspace", "devices", "administration"]
    return raw && (valid as string[]).includes(raw) ? (raw as SectionId) : null
  })()
  const [tab, setTabState] = React.useState<SectionId>(
    () => (paramTab && (paramTab !== "administration" || canAdmin) ? paramTab : lastProfileTab),
  )
  const selectTab = React.useCallback(
    (id: SectionId) => {
      lastProfileTab = id
      setTabState(id)
      setSearchParams(id === "overview" ? {} : { tab: id }, { replace: true })
    },
    [setSearchParams],
  )
  React.useEffect(() => {
    if (!paramTab || paramTab === tab) return
    if (paramTab === "administration" && !canAdmin) {
      selectTab("overview")
      return
    }
    lastProfileTab = paramTab
    setTabState(paramTab)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramTab, canAdmin])
  const [fullName, setFullName] = React.useState("")
  const [phone, setPhone] = React.useState("")
  const [designation, setDesignation] = React.useState("")
  const [savingProfile, setSavingProfile] = React.useState(false)
  const [justSaved, setJustSaved] = React.useState(false)
  const [uploadingAvatar, setUploadingAvatar] = React.useState(false)
  const [photoOpen, setPhotoOpen] = React.useState(false)
  const [passwordOpen, setPasswordOpen] = React.useState(false)
  const [emailOpen, setEmailOpen] = React.useState(false)
  const [shortcutsOpen, setShortcutsOpen] = React.useState(false)
  const [resetOpen, setResetOpen] = React.useState(false)
  const [hapticsOn, setHapticsOn] = React.useState(isHapticsEnabled)
  const [passkeyCount, setPasskeyCount] = React.useState<number | null>(null)
  const nameInputRef = React.useRef<HTMLInputElement>(null)
  const tabRefs = React.useRef(new Map<SectionId, HTMLButtonElement>())

  const headerConfig = React.useMemo(() => ({ title: "My Profile" }), [])
  useShellHeader(headerConfig)

  React.useEffect(() => {
    const row = profileQuery.data?.profile
    if (!row || seededProfileId.current === row.id) return
    seededProfileId.current = row.id
    setFullName(row.full_name)
    setPhone(row.phone ?? "")
    setDesignation(row.designation ?? "")
  }, [profileQuery.data])

  React.useEffect(() => {
    if (!isPasskeySupported() || !isSupabaseConfigured) return
    let cancelled = false
    void listPasskeys()
      .then((items) => {
        if (!cancelled) setPasskeyCount(items.length)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

  const loadProfile = React.useCallback(async () => {
    const result = await profileQuery.refetch()
    const row = result.data?.profile
    if (!row) return
    seededProfileId.current = row.id
    setFullName(row.full_name)
    setPhone(row.phone ?? "")
    setDesignation(row.designation ?? "")
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const dirty =
    profile !== null &&
    (fullName !== profile.full_name || phone !== (profile.phone ?? "") || designation !== (profile.designation ?? ""))
  const nameError = dirty && fullName.trim().length < 2 ? "Enter at least 2 characters." : null

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!isSupabaseConfigured || !profile || savingProfile || nameError) return
    if (!dirty) return
    const trimmedName = fullName.trim()
    setSavingProfile(true)
    type ProfileCache = { profile: UserProfileRecord; avatarSignedUrl: string | null; identityProviders: string[] }
    const previous = queryClient.getQueryData<ProfileCache>(profileKeys.me(identity))
    queryClient.setQueryData<ProfileCache>(profileKeys.me(identity), (old) =>
      old
        ? {
            ...old,
            profile: {
              ...old.profile,
              full_name: trimmedName,
              phone: phone || null,
              designation: designation || null,
            },
          }
        : old,
    )
    try {
      await trackCriticalOperation("profile-save", () =>
        updateUserProfile(profile.id, { fullName: trimmedName, phone, designation }),
      )
      setJustSaved(true)
      window.setTimeout(() => setJustSaved(false), 2200)
      await loadProfile()
    } catch {
      if (previous) queryClient.setQueryData(profileKeys.me(identity), previous)
      notifyError("Could not update profile. Please try again.")
    } finally {
      setSavingProfile(false)
    }
  }

  const handleAvatarUpload = async (file: File) => {
    if (!isSupabaseConfigured || !profile) throw new Error("Profile unavailable.")
    setUploadingAvatar(true)
    try {
      const res = await trackCriticalOperation("profile-save", () =>
        uploadUserAvatar(profile.id, profile.avatar_url, file),
      )
      if (!res.ok) throw new Error(res.message)
      notifySuccess("Profile photo updated.")
      await loadProfile()
    } finally {
      setUploadingAvatar(false)
    }
  }

  const handleAvatarRemove = async () => {
    const avatarPath = profile?.avatar_url
    if (!isSupabaseConfigured || !profile || !avatarPath) return
    setUploadingAvatar(true)
    try {
      await trackCriticalOperation("profile-save", () =>
        removeUserAvatar(profile.id, avatarPath),
      )
      notifySuccess("Profile photo removed.")
      await loadProfile()
    } finally {
      setUploadingAvatar(false)
    }
  }

  const handleResetAppearance = () => {
    setWorkspacePreferences({
      theme: "system",
      accent: "blue",
      textSize: "standard",
      density: "balanced",
      motion: "system",
    })
    notifySuccess("Appearance restored to defaults.")
  }

  const handleResetPreferences = () => {
    resetWorkspacePreferences()
    setHapticsEnabled(true)
    setHapticsOn(true)
    notifySuccess("Preferences restored to defaults.")
  }

  const goToPersonal = () => {
    selectTab("personal")
    window.setTimeout(() => nameInputRef.current?.focus(), 60)
  }

  const visibleSections = SECTIONS.filter(
    (section) => section.id !== "administration" || canAdmin,
  )

  const onTabKeyDown = (event: React.KeyboardEvent) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft" && event.key !== "Home" && event.key !== "End") return
    const order = visibleSections.map((section) => section.id)
    const index = order.indexOf(tab)
    let nextIndex = index
    if (event.key === "ArrowRight") nextIndex = (index + 1) % order.length
    if (event.key === "ArrowLeft") nextIndex = (index - 1 + order.length) % order.length
    if (event.key === "Home") nextIndex = 0
    if (event.key === "End") nextIndex = order.length - 1
    event.preventDefault()
    const next = order[nextIndex]
    selectTab(next)
    tabRefs.current.get(next)?.focus()
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2 px-5 py-8 text-sm text-text-muted">
        <Spinner aria-hidden="true" />
        Loading profile…
      </div>
    )
  }

  if (pageError || !profile) {
    return (
      <div className="px-4 py-6 sm:px-6">
        <Alert variant="destructive">
          <AlertDescription>{pageError ?? "Profile unavailable."}</AlertDescription>
        </Alert>
      </div>
    )
  }

  const activeRole = profile.status === "active"
  const effectiveLanding: LandingPage =
    prefs.landingPage === "patients" && can("patients.view")
      ? "patients"
      : prefs.landingPage === "calendar" && can("appointments.view")
        ? "calendar"
        : "today"
  const landingLabel = effectiveLanding === "patients" ? "Patients" : effectiveLanding === "calendar" ? "Calendar" : "Today"
  const autoCalendarLabel =
    typeof window !== "undefined" && window.matchMedia("(max-width: 639px)").matches ? "Day" : "Week"
  const calendarLabel = prefs.calendarView
    ? prefs.calendarView[0].toUpperCase() + prefs.calendarView.slice(1)
    : `Automatic (opens ${autoCalendarLabel})`
  const themeLabel =
    prefs.theme === "system" ? `System (${isDarkTheme("system") ? "Dark" : "Light"} now)` : prefs.theme === "dark" ? "Dark" : "Light"
  const googleLinked = identityProviders.includes("google")
  const passkeySupported = isPasskeySupported()

  const overviewEditButton = (target: SectionId, label = "Edit") => (
    <Button type="button" variant="ghost" size="sm" className="h-8 gap-1 text-primary" onClick={() => selectTab(target)}>
      {label}
      <ChevronRight aria-hidden="true" className="size-3.5" />
    </Button>
  )

  return (
    <div className="density-scope px-4 pt-5 pb-10 sm:px-6 lg:px-8">
      {/* Professional identity header */}
      <div className="rounded-2xl border border-border bg-gradient-to-br from-primary-soft via-surface to-surface px-5 py-5 shadow-elev-1 sm:px-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="relative shrink-0 self-start">
            <Avatar className="size-20 ring-1 ring-border">
              {avatarSignedUrl && <AvatarImage src={avatarSignedUrl} alt={profile.full_name} />}
              <AvatarFallback className="bg-primary-soft text-xl font-semibold text-primary-hover">
                {initials(profile.full_name)}
              </AvatarFallback>
            </Avatar>
            <button
              type="button"
              onClick={() => setPhotoOpen(true)}
              aria-label="Change profile photo"
              title="Change profile photo"
              className="absolute -right-1 -bottom-1 flex size-8 items-center justify-center rounded-full bg-primary text-on-primary shadow-elev-2 transition-transform duration-[var(--motion-press)] ease-[var(--ease-out)] hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:scale-95 motion-reduce:hover:scale-100"
            >
              <Camera aria-hidden="true" className="size-4" />
            </button>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-heading text-[26px] leading-8 font-semibold tracking-[-0.02em] text-text">
                {profile.full_name}
              </h2>
              <Badge variant="secondary">{roleLabel(profile.role)}</Badge>
              {activeRole ? (
                <Badge variant="success">
                  <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
                  Active
                </Badge>
              ) : (
                <Badge variant="secondary">Deactivated</Badge>
              )}
            </div>
            {profile.designation && (
              <p className="mt-0.5 text-[15px] leading-5 font-medium text-text">{profile.designation}</p>
            )}
            <p className="mt-1 break-all text-sm text-text-muted">{profile.email}</p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={goToPersonal}>
              <Pencil aria-hidden="true" />
              Edit profile
            </Button>
          </div>
        </div>
      </div>

      {/* Section navigation */}
      <div className="sticky top-0 z-20 mt-4 border-b border-border bg-background/95 backdrop-blur-sm">
        <div
          role="tablist"
          aria-label="Profile sections"
          onKeyDown={onTabKeyDown}
          className="flex gap-1 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {visibleSections.map((section) => {
            const Icon = section.icon
            const active = tab === section.id
            return (
              <button
                key={section.id}
                ref={(node) => {
                  if (node) tabRefs.current.set(section.id, node)
                  else tabRefs.current.delete(section.id)
                }}
                type="button"
                role="tab"
                id={`profile-tab-${section.id}`}
                aria-selected={active}
                aria-controls={`profile-panel-${section.id}`}
                tabIndex={active ? 0 : -1}
                onClick={() => selectTab(section.id)}
                className={cn(
                  "relative flex h-11 shrink-0 items-center gap-2 px-3.5 text-sm font-medium whitespace-nowrap transition-colors duration-[var(--motion-press)] ease-[var(--ease-out)] outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                  active ? "text-primary" : "text-text-muted hover:text-text",
                )}
              >
                <Icon aria-hidden="true" className="size-4" />
                {section.label}
                {section.id === "personal" && dirty && (
                  <span aria-hidden="true" className="size-1.5 rounded-full bg-warning" />
                )}
                {section.id === "personal" && dirty && <span className="sr-only">(unsaved changes)</span>}
                {active && (
                  <motion.span
                    layoutId="profile-tab-indicator"
                    transition={{ type: "spring", stiffness: 550, damping: 32, mass: 0.7 }}
                    aria-hidden="true"
                    className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-primary"
                  />
                )}
              </button>
            )
          })}
        </div>
      </div>

      <motion.div
        key={tab}
        role="tabpanel"
        id={`profile-panel-${tab}`}
        aria-labelledby={`profile-tab-${tab}`}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className="mt-5"
      >
        {tab === "overview" && (
          <div className="grid items-start gap-5 lg:grid-cols-12">
            <SettingsCard
              icon={UserRound}
              tint="blue"
              title="Professional identity"
              description="How you appear across DentalLife."
              className="lg:col-span-7"
              headerAction={overviewEditButton("personal")}
            >
              <dl className="space-y-3 text-sm">
                <div className="flex items-baseline justify-between gap-4">
                  <dt className="text-text-muted">Name</dt>
                  <dd className="font-medium">{profile.full_name}</dd>
                </div>
                <div className="flex items-baseline justify-between gap-4">
                  <dt className="text-text-muted">Designation</dt>
                  <dd className="font-medium">{profile.designation ?? "—"}</dd>
                </div>
                <div className="flex items-baseline justify-between gap-4">
                  <dt className="text-text-muted">Phone</dt>
                  <dd className="tabular-nums">{profile.phone ?? "Not added"}</dd>
                </div>
                <div className="flex items-baseline justify-between gap-4">
                  <dt className="text-text-muted">Email</dt>
                  <dd className="truncate font-medium">{profile.email}</dd>
                </div>
              </dl>
            </SettingsCard>

            <SettingsCard
              icon={ShieldCheck}
              tint="emerald"
              title="Account overview"
              description="Your DentalLife access and sign-in methods."
              className="lg:col-span-5"
              headerAction={overviewEditButton("security", "Manage")}
            >
              <dl className="space-y-3 text-sm">
                <div className="flex items-baseline justify-between gap-4">
                  <dt className="text-text-muted">Access role</dt>
                  <dd className="font-medium">{roleLabel(profile.role)}</dd>
                </div>
                <div className="flex items-baseline justify-between gap-4">
                  <dt className="text-text-muted">Status</dt>
                  <dd>{activeRole ? "Active" : "Deactivated"}</dd>
                </div>
                <div className="flex items-baseline justify-between gap-4">
                  <dt className="text-text-muted">Member since</dt>
                  <dd className="tabular-nums">{formatKolkataDate(profile.created_at)}</dd>
                </div>
                <div className="flex items-baseline justify-between gap-4">
                  <dt className="text-text-muted">Last sign-in</dt>
                  <dd className="tabular-nums">
                    {profile.last_login_at ? formatKolkataDate(profile.last_login_at) : "—"}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-4">
                  <dt className="text-text-muted">Sign-in methods</dt>
                  <dd className="text-right">
                    Email &amp; password
                    {passkeySupported && passkeyCount !== null && passkeyCount > 0 ? ` · Passkeys (${passkeyCount})` : ""}
                    {googleLinked ? " · Google" : ""}
                  </dd>
                </div>
              </dl>
              {(can("team.view") || can("settings.manage")) && (
                <div className="mt-4 flex flex-wrap gap-2 border-t border-border-subtle pt-3">
                  {can("settings.manage") && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-primary"
                      onClick={() => selectTab("administration")}
                    >
                      Clinic administration
                    </Button>
                  )}
                  {can("team.view") && (
                    <Button asChild variant="ghost" size="sm" className="text-primary">
                      <Link to="/team">Team &amp; access</Link>
                    </Button>
                  )}
                </div>
              )}
            </SettingsCard>

            <SettingsCard
              icon={SlidersHorizontal}
              tint="teal"
              title="Your workspace"
              description="Appearance and daily workflow, set just for you."
              className="lg:col-span-12"
              headerAction={overviewEditButton("workspace")}
            >
              <div className="grid gap-x-8 gap-y-3 sm:grid-cols-3">
                <div>
                  <p className="text-xs font-medium tracking-wide text-text-muted uppercase">Appearance</p>
                  <p className="mt-1 text-sm font-medium">{themeLabel}</p>
                  <p className="text-[13px] text-text-muted">
                    {ACCENTS.find((a) => a.id === prefs.accent)?.label} accent ·{" "}
                    {prefs.density[0].toUpperCase() + prefs.density.slice(1)} density
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium tracking-wide text-text-muted uppercase">Opens on sign-in</p>
                  <p className="mt-1 text-sm font-medium">{landingLabel}</p>
                  <p className="text-[13px] text-text-muted">Sidebar: {prefs.sidebarMode === "remember" ? "Remember last state" : prefs.sidebarMode === "expanded" ? "Expanded" : "Collapsed"}</p>
                </div>
                <div id="overview-calendar-summary">
                  <p className="text-xs font-medium tracking-wide text-text-muted uppercase">Calendar</p>
                  <p className="mt-1 text-sm font-medium">{calendarLabel}</p>
                  <p className="text-[13px] text-text-muted">Asia/Kolkata clinic time</p>
                </div>
              </div>
            </SettingsCard>
          </div>
        )}

        {tab === "personal" && (
          <form onSubmit={(e) => void handleSaveProfile(e)} className="grid items-start gap-5 lg:grid-cols-12">
            <SettingsCard
              icon={UserRound}
              tint="blue"
              title="Personal information"
              description="Your name and contact details."
              className="lg:col-span-7"
              footer={
                <div className="flex flex-wrap items-center justify-end gap-3">
                  {dirty && !savingProfile && <span className="text-xs text-text-muted">Unsaved changes</span>}
                  {dirty && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-text-muted"
                      disabled={savingProfile}
                      onClick={() => {
                        if (!profile) return
                        setFullName(profile.full_name)
                        setPhone(profile.phone ?? "")
                        setDesignation(profile.designation ?? "")
                      }}
                    >
                      Cancel
                    </Button>
                  )}
                  <Button type="submit" disabled={!dirty || savingProfile || Boolean(nameError)}>
                    {savingProfile ? (
                      <>
                        <Spinner aria-hidden="true" /> Saving…
                      </>
                    ) : justSaved ? (
                      <>
                        <Check aria-hidden="true" /> Saved
                      </>
                    ) : (
                      "Save changes"
                    )}
                  </Button>
                </div>
              }
            >
              <div className="flex flex-col gap-4">
                <Field>
                  <FieldLabel htmlFor="prof-name">Full name</FieldLabel>
                  <Input
                    ref={nameInputRef}
                    id="prof-name"
                    value={fullName}
                    disabled={savingProfile}
                    onChange={(e) => setFullName(e.target.value)}
                    aria-invalid={nameError ? true : undefined}
                    aria-describedby={nameError ? "prof-name-error" : undefined}
                    autoComplete="name"
                    className="max-w-md"
                  />
                  {nameError && (
                    <p id="prof-name-error" role="alert" className="text-xs text-danger">
                      {nameError}
                    </p>
                  )}
                </Field>
                <Field>
                  <FieldLabel htmlFor="prof-phone">Phone</FieldLabel>
                  <Input
                    id="prof-phone"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    disabled={savingProfile}
                    autoComplete="tel"
                    inputMode="tel"
                    className="max-w-md"
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="prof-email-display">Email address</FieldLabel>
                  <div className="flex max-w-md items-center gap-2">
                    <div
                      id="prof-email-display"
                      className="flex h-10 min-w-0 flex-1 items-center truncate rounded-md border border-border bg-surface-low px-2.5 text-sm text-text-muted"
                      title={profile.email}
                    >
                      {profile.email}
                    </div>
                    <Button type="button" variant="outline" size="sm" className="h-10 shrink-0" onClick={() => setEmailOpen(true)}>
                      Change
                    </Button>
                  </div>
                  <p className="text-xs leading-relaxed text-text-muted">
                    Used for sign-in. Changing it requires confirmation from the new address.
                  </p>
                </Field>
                <div className="flex items-center gap-3 border-t border-border-subtle pt-4">
                  <Avatar className="size-10">
                    {avatarSignedUrl && <AvatarImage src={avatarSignedUrl} alt="" />}
                    <AvatarFallback className="text-xs font-semibold">{initials(profile.full_name)}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">Profile photo</p>
                    <p className="text-[13px] text-text-muted">Shown in the sidebar and on your profile.</p>
                  </div>
                  <Button type="button" variant="outline" size="sm" onClick={() => setPhotoOpen(true)}>
                    <Camera aria-hidden="true" />
                    {profile.avatar_url ? "Change photo" : "Add photo"}
                  </Button>
                </div>
              </div>
            </SettingsCard>

            <SettingsCard
              icon={Briefcase}
              tint="indigo"
              title="Professional information"
              description="Your clinical designation, shown on your profile."
              className="lg:col-span-5"
            >
              <div className="flex flex-col gap-4">
                <Field>
                  <FieldLabel htmlFor="prof-designation">Professional designation</FieldLabel>
                  <Input
                    id="prof-designation"
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value)}
                    placeholder={profile.role === "staff" ? "e.g. Dentist, Receptionist" : "e.g. Dentist"}
                    disabled={savingProfile}
                    maxLength={80}
                    className="max-w-sm"
                  />
                  <p className="text-xs leading-relaxed text-text-muted">
                    Displayed under your name. This never changes your access permissions.
                  </p>
                </Field>
                <dl className="space-y-3 border-t border-border-subtle pt-4 text-sm">
                  <div className="flex items-baseline justify-between gap-4">
                    <dt className="text-text-muted">Access role</dt>
                    <dd className="font-medium">{roleLabel(profile.role)}</dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-4">
                    <dt className="text-text-muted">Account status</dt>
                    <dd>{activeRole ? "Active" : "Deactivated"}</dd>
                  </div>
                </dl>
                {can("team.view") && (
                  <p className="text-[13px] text-text-muted">
                    Roles are managed by clinic administrators in{" "}
                    <Link to="/team" className="font-medium text-primary underline-offset-4 hover:underline">
                      Team &amp; access
                    </Link>
                    .
                  </p>
                )}
              </div>
            </SettingsCard>
          </form>
        )}

        {tab === "security" && (
          <div className="grid items-start gap-5 lg:grid-cols-12">
            <SettingsCard
              icon={ShieldCheck}
              tint="emerald"
              title="Sign-in methods"
              description="Ways you can sign in to DentalLife."
              className="lg:col-span-7"
            >
              <div className="divide-y divide-border-subtle">
                <SettingsRow
                  icon={KeyRound}
                  tint="emerald"
                  title="Email & password"
                  description={profile.email}
                >
                  <Badge variant="success">Active</Badge>
                </SettingsRow>
                <SettingsRow
                  icon={ScanFace}
                  tint="teal"
                  title="Passkeys"
                  description={
                    !passkeySupported
                      ? "Not supported in this browser"
                      : passkeyCount === null
                        ? "Managed below"
                        : passkeyCount > 0
                          ? `${passkeyCount} registered on your account`
                          : "None registered yet"
                  }
                >
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-primary"
                    onClick={() =>
                      document.getElementById("profile-passkeys-card")?.scrollIntoView({ behavior: "smooth", block: "start" })
                    }
                  >
                    Manage
                  </Button>
                </SettingsRow>
                {googleLinked && (
                  <SettingsRow icon={Globe} tint="slate" title="Google sign-in" description="Connected to this account">
                    <Badge variant="success">Connected</Badge>
                  </SettingsRow>
                )}
              </div>
            </SettingsCard>

            <SettingsCard
              icon={KeyRound}
              tint="amber"
              title="Email & password"
              description="Sensitive changes ask you to confirm first."
              className="lg:col-span-5"
            >
              <div className="divide-y divide-border-subtle">
                <SettingsRow icon={Mail} tint="blue" title="Email address" description={profile.email}>
                  <Button type="button" variant="outline" size="sm" onClick={() => setEmailOpen(true)}>
                    Change email
                  </Button>
                </SettingsRow>
                <SettingsRow
                  icon={KeyRound}
                  tint="amber"
                  title="Password"
                  description="Password sign-in is on for this account."
                >
                  <Button type="button" variant="outline" size="sm" onClick={() => setPasswordOpen(true)}>
                    Change password
                  </Button>
                </SettingsRow>
              </div>
            </SettingsCard>

            <div id="profile-passkeys-card" className="scroll-mt-24 lg:col-span-12">
              <SettingsCard icon={ScanFace} tint="teal" title="Passkeys" description="Faster sign-in without typing your password.">
                <PasskeysManager
                  onCountChange={(count) => {
                    setPasskeyCount(count)
                  }}
                />
              </SettingsCard>
            </div>
          </div>
        )}

        {tab === "appearance" && (
          <div className="grid items-start gap-5 lg:grid-cols-12">
            <div className="flex flex-col gap-5 lg:col-span-7">
              <SettingsCard
                icon={Palette}
                tint="violet"
                title="Theme"
                description="Applies immediately and is remembered on this device."
              >
                <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-3">
                  {(
                    [
                      ["light", "Light"],
                      ["system", "System"],
                      ["dark", "Dark"],
                    ] as [ThemeMode, string][]
                  ).map(([mode, label]) => {
                    const selected = prefs.theme === mode
                    return (
                      <button
                        key={mode}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setWorkspacePreference("theme", mode)}
                        className="group relative rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span
                          className={cn(
                            "block rounded-xl p-1 transition-shadow duration-[var(--motion-press)]",
                            selected ? "ring-2 ring-primary ring-offset-2 ring-offset-surface" : "ring-1 ring-border group-hover:ring-border-strong",
                          )}
                        >
                          <ThemePreviewMock mode={mode} />
                        </span>
                        {selected && (
                          <span
                            aria-hidden="true"
                            className="absolute top-2.5 right-2.5 flex size-5 items-center justify-center rounded-full bg-primary text-on-primary shadow-elev-1"
                          >
                            <Check className="size-3" />
                          </span>
                        )}
                        <span className={cn("mt-2 block text-[13px] font-medium", selected ? "text-primary" : "text-text-muted")}>
                          {label}
                        </span>
                        {mode === "system" && (
                          <span className="block text-xs text-text-muted">{isDarkTheme("system") ? "Dark now" : "Light now"}</span>
                        )}
                      </button>
                    )
                  })}
                </div>
              </SettingsCard>

              <SettingsCard
                icon={Palette}
                tint="violet"
                title={`Accent colour — ${ACCENTS.find((a) => a.id === prefs.accent)?.label ?? "DentalLife Blue"}`}
                description="Personalises controls, navigation and focus. Appointment and record status colours stay the same."
              >
                <div role="radiogroup" aria-label="Accent colour" className="grid grid-cols-4 gap-x-2 gap-y-4">
                  {ACCENTS.map((accent) => {
                    const selected = prefs.accent === accent.id
                    return (
                      <button
                        key={accent.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        aria-label={accent.label}
                        onClick={() => setWorkspacePreference("accent", accent.id)}
                        className="flex flex-col items-center gap-1.5 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                      >
                        <span
                          aria-hidden="true"
                          className={cn(
                            "flex size-10 items-center justify-center rounded-full text-white shadow-elev-1 transition-transform duration-[var(--motion-press)]",
                            selected ? "ring-2 ring-ring ring-offset-2 ring-offset-surface" : "ring-1 ring-border",
                          )}
                          style={{ backgroundColor: accent.swatch }}
                        >
                          {selected && <Check className="size-4" />}
                        </span>
                        <span className={cn("text-xs font-medium", selected ? "text-text" : "text-text-muted")}>{accent.label}</span>
                      </button>
                    )
                  })}
                </div>
              </SettingsCard>

              <SettingsCard
                icon={SlidersHorizontal}
                tint="violet"
                title="Display"
                description="Density, text size and motion for this device — independent preferences."
                footer={
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-text-muted">Appearance only; workspace preferences are untouched.</span>
                    <Button type="button" variant="ghost" size="sm" className="text-primary" onClick={handleResetAppearance}>
                      <RotateCcw aria-hidden="true" />
                      Reset appearance
                    </Button>
                  </div>
                }
              >
                <div className="divide-y divide-border-subtle">
                  <SettingsRow title="Layout density" description="Spacing and component sizing across tables, forms and navigation.">
                    <SegmentedControl<Density>
                      ariaLabel="Layout density"
                      value={prefs.density}
                      onChange={(value) => setWorkspacePreference("density", value)}
                      options={[
                        { value: "compact", label: "Compact" },
                        { value: "balanced", label: "Balanced" },
                        { value: "comfortable", label: "Comfortable" },
                        { value: "spacious", label: "Spacious" },
                      ]}
                    />
                  </SettingsRow>
                  <SettingsRow title="Text size" description="Independent typography scaling; browser zoom still works on top.">
                    <SegmentedControl<TextSize>
                      ariaLabel="Text size"
                      value={prefs.textSize}
                      onChange={(value) => setWorkspacePreference("textSize", value)}
                      options={[
                        { value: "small", label: "Small" },
                        { value: "standard", label: "Standard" },
                        { value: "large", label: "Large" },
                        { value: "xlarge", label: "Extra large" },
                      ]}
                    />
                  </SettingsRow>
                  <SettingsRow
                    title="Animations"
                    description="System follows your operating system's reduced-motion setting. Full always enables interface animations on this device."
                  >
                    <SegmentedControl<MotionPref>
                      ariaLabel="Animation preference"
                      value={prefs.motion}
                      onChange={(value) => setWorkspacePreference("motion", value)}
                      options={[
                        { value: "system", label: "System" },
                        { value: "full", label: "Full" },
                        { value: "reduced", label: "Reduced" },
                      ]}
                    />
                  </SettingsRow>
                </div>
              </SettingsCard>
            </div>

            <div className="lg:sticky lg:top-28 lg:col-span-5">
              <LivePreview />
            </div>
          </div>
        )}

        {tab === "workspace" && (
          <div className="grid items-start gap-5 lg:grid-cols-12">
            <SettingsCard
              icon={LayoutGrid}
              tint="teal"
              title="Daily workspace"
              description="Where DentalLife opens, and how the sidebar starts."
              className="lg:col-span-6"
            >
              <div className="divide-y divide-border-subtle">
                <SettingsRow title="Default landing page" description="Opens right after you sign in.">
                  <SegmentedControl<LandingPage>
                    ariaLabel="Default landing page"
                    value={prefs.landingPage}
                    onChange={(value) => setWorkspacePreference("landingPage", value)}
                    options={[
                      { value: "today", label: "Today", disabled: !can("dashboard.view"), title: !can("dashboard.view") ? "Not available for your role" : undefined },
                      { value: "patients", label: "Patients", disabled: !can("patients.view"), title: !can("patients.view") ? "Not available for your role" : undefined },
                      { value: "calendar", label: "Calendar", disabled: !can("appointments.view"), title: !can("appointments.view") ? "Not available for your role" : undefined },
                    ]}
                  />
                </SettingsRow>
                <div className="py-3.5">
                  <p className="text-sm font-medium">Sidebar behaviour</p>
                  <p className="mt-0.5 text-[13px] text-text-muted">How the navigation starts on larger displays.</p>
                  <div role="radiogroup" aria-label="Sidebar behaviour" className="mt-3 flex flex-col gap-1">
                    {(
                      [
                        ["remember", "Remember last state", "Opens however you left it last time."],
                        ["expanded", "Expanded", "Starts open on desktop."],
                        ["collapsed", "Compact", "Starts as icons only on desktop."],
                        ["hover", "Expand on hover", "Icon rail that temporarily expands over the workspace when hovered."],
                      ] as [SidebarMode, string, string][]
                    ).map(([mode, label, hint]) => {
                      const selected = prefs.sidebarMode === mode
                      return (
                        <button
                          key={mode}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => setWorkspacePreference("sidebarMode", mode)}
                          className="flex items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-hover-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <span
                            aria-hidden="true"
                            className={cn(
                              "flex size-[18px] shrink-0 items-center justify-center rounded-full border-2",
                              selected ? "border-primary" : "border-border-strong",
                            )}
                          >
                            {selected && <span className="size-2 rounded-full bg-primary" />}
                          </span>
                          <span>
                            <span className="block text-sm font-medium">{label}</span>
                            <span className="block text-[13px] text-text-muted">{hint}</span>
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>
            </SettingsCard>

            <SettingsCard
              icon={CalendarDays}
              tint="teal"
              title="Calendar"
              description="Scheduling uses the clinic timezone (Asia/Kolkata); these only change what you see."
              className="lg:col-span-6"
            >
              <div className="divide-y divide-border-subtle">
                <SettingsRow title="Default calendar view" description="You can still switch views any time in Calendar.">
                  <SegmentedControl<CalendarDefaultView>
                    ariaLabel="Default calendar view"
                    value={prefs.calendarView ?? (autoCalendarLabel === "Day" ? "day" : "week")}
                    onChange={(value) => setWorkspacePreference("calendarView", value)}
                    options={[
                      { value: "day", label: "Day" },
                      { value: "week", label: "Week" },
                      { value: "month", label: "Month" },
                      { value: "agenda", label: "Agenda" },
                    ]}
                  />
                </SettingsRow>
                <SettingsRow
                  title="Week starts on"
                  description="Monday, matching the clinic calendar."
                >
                  <span className="text-sm text-text-muted tabular-nums">Mon</span>
                </SettingsRow>
              </div>
            </SettingsCard>

            <SettingsCard
              icon={Users}
              tint="teal"
              title="Patient directory"
              description="Defaults for the Patients page. Density is shared with Appearance."
              className="lg:col-span-6"
            >
              <div className="flex flex-col gap-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="ws-patient-sort" className="text-[13px] font-medium">Default sort order</label>
                    <Select
                      value={`${prefs.patientSortColumn}:${prefs.patientSortDir}`}
                      onValueChange={(value) => {
                        const [column, dir] = value.split(":")
                        setWorkspacePreference("patientSortColumn", column)
                        setWorkspacePreference("patientSortDir", dir === "asc" ? "asc" : "desc")
                      }}
                    >
                      <SelectTrigger id="ws-patient-sort" className="mt-1.5 h-10 w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PATIENT_SORT_OPTIONS.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <label htmlFor="ws-patient-size" className="text-[13px] font-medium">Patients per page</label>
                    <Select
                      value={String(prefs.patientPageSize)}
                      onValueChange={(value) => setWorkspacePreference("patientPageSize", Number(value))}
                    >
                      <SelectTrigger id="ws-patient-size" className="mt-1.5 h-10 w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="25">25</SelectItem>
                        <SelectItem value="50">50</SelectItem>
                        <SelectItem value="100">100</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium">Table density</p>
                    <p className="text-[13px] text-text-muted">Same setting as Appearance → Display.</p>
                  </div>
                  <SegmentedControl<Density>
                    ariaLabel="Patient table density"
                    value={prefs.density}
                    onChange={(value) => setWorkspacePreference("density", value)}
                    options={[
                      { value: "comfortable", label: "Comfortable" },
                      { value: "compact", label: "Compact" },
                    ]}
                  />
                </div>
                <div>
                  <p className="text-sm font-medium">Visible columns</p>
                  <ul className="mt-2 grid gap-1 sm:grid-cols-2">
                    {PATIENT_DIRECTORY_COLUMNS.map((column) => {
                      const visible = !prefs.patientHiddenCols.includes(column.id)
                      return (
                        <li key={column.id}>
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={visible}
                            aria-label={`Show column ${column.label}`}
                            onClick={() =>
                              setWorkspacePreference(
                                "patientHiddenCols",
                                visible
                                  ? [...prefs.patientHiddenCols, column.id]
                                  : prefs.patientHiddenCols.filter((id) => id !== column.id),
                              )
                            }
                            className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-hover-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <span
                              aria-hidden="true"
                              className={cn(
                                "flex size-4 items-center justify-center rounded border",
                                visible ? "border-primary bg-primary text-white" : "border-border bg-surface",
                              )}
                            >
                              {visible && <Check className="size-3" />}
                            </span>
                            {column.label}
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              </div>
            </SettingsCard>

            <SettingsCard
              icon={Vibrate}
              tint="teal"
              title="Interaction & shortcuts"
              description="Small feedback that confirms actions on supported devices."
              className="lg:col-span-6"
            >
              <div className="divide-y divide-border-subtle">
                <SettingsRow
                  icon={Vibrate}
                  tint="teal"
                  title="Vibration feedback"
                  description={
                    hapticsSupported()
                      ? "Short vibration pulses confirm selections and completed actions."
                      : "Not supported on this device — selections still show on screen."
                  }
                >
                  <SettingsSwitch
                    label="Vibration feedback"
                    checked={hapticsOn}
                    disabled={!hapticsSupported()}
                    onCheckedChange={(value) => {
                      setHapticsOn(value)
                      setHapticsEnabled(value)
                    }}
                  />
                </SettingsRow>
                <SettingsRow
                  icon={Keyboard}
                  tint="slate"
                  title="Keyboard shortcuts"
                  description="Search, navigation and calendar keys that work across DentalLife."
                >
                  <Button type="button" variant="outline" size="sm" onClick={() => setShortcutsOpen(true)}>
                    View shortcuts
                  </Button>
                </SettingsRow>
                <SettingsRow
                  icon={RotateCcw}
                  tint="slate"
                  title="Restore default preferences"
                  description="Resets appearance and workspace preferences on this device. Your account, patients and clinic settings are untouched."
                >
                  <Button type="button" variant="outline" size="sm" onClick={() => setResetOpen(true)}>
                    Restore defaults
                  </Button>
                </SettingsRow>
              </div>
            </SettingsCard>
          </div>
        )}

        {tab === "devices" && <DevicesPanel />}
        {tab === "administration" && canAdmin && <AdministrationTab />}
      </motion.div>

      <ProfilePhotoDialog
        open={photoOpen}
        onOpenChange={setPhotoOpen}
        hasCurrentPhoto={Boolean(profile.avatar_url)}
        uploading={uploadingAvatar}
        onUpload={handleAvatarUpload}
        onRemove={handleAvatarRemove}
      />
      <ChangePasswordDialog
        open={passwordOpen}
        onOpenChange={setPasswordOpen}
        email={profile.email}
        onChanged={() => notifySuccess("Password updated.")}
      />
      <ChangeEmailDialog
        open={emailOpen}
        onOpenChange={setEmailOpen}
        currentEmail={profile.email}
        onRequested={() =>
          notifySuccess("Confirmation link sent to your new email address. Confirm it to complete the change.")
        }
      />
      <KeyboardShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
      <ConfirmDialog
        open={resetOpen}
        onOpenChange={setResetOpen}
        title="Restore default preferences?"
        description="Appearance returns to System theme with the DentalLife Blue accent, comfortable density and standard text. Landing page returns to Today, the sidebar remembers its last state, and calendar and patient-directory defaults are cleared. Your account, sign-in methods and clinic data are not changed."
        cancelLabel="Keep my preferences"
        confirmLabel="Restore defaults"
        onConfirm={handleResetPreferences}
      />
    </div>
  )
}

function DevicesPanel() {
  const { signOut } = useAuth()
  const [, force] = React.useReducer((n: number) => n + 1, 0)
  const [othersOpen, setOthersOpen] = React.useState(false)
  const [everywhereOpen, setEverywhereOpen] = React.useState(false)
  const [busyAction, setBusyAction] = React.useState<"others" | "everywhere" | null>(null)
  React.useEffect(() => onInstallAvailabilityChange(force), [])

  const installed = isInstalled()
  const platform = currentPlatform()
  const canPrompt = canNativePrompt()
  const platformLabel = platform === "ios" ? "iPhone / iPad" : platform === "android" ? "Android" : "Desktop"

  const handleSignOutOthers = async () => {
    if (busyAction) return
    setBusyAction("others")
    try {
      const res = await signOutOtherDevices()
      if (!res.ok) {
        notifyError(res.message)
        return
      }
      notifySuccess("Signed out on your other devices. This device stays signed in.")
    } finally {
      setBusyAction(null)
    }
  }

  const handleSignOutEverywhere = async () => {
    if (busyAction) return
    setBusyAction("everywhere")
    try {
      const res = await signOutEverywhere()
      if (!res.ok) {
        notifyError(res.message)
      }
      // On success the auth state flips to signed-out and the app returns
      // to sign-in; no success toast is shown against a signed-out screen.
    } finally {
      setBusyAction(null)
    }
  }

  const handleSignOutThisDevice = () => {
    void signOut().catch(() => notifyError("Could not sign out. Please try again."))
  }

  return (
    <div className="grid items-start gap-5 lg:grid-cols-12">
      <SettingsCard
        icon={MonitorSmartphone}
        tint="slate"
        title="Current device"
        description="What this browser supports right now."
        className="lg:col-span-5"
      >
        <dl className="space-y-3 text-sm">
          <div className="flex items-baseline justify-between gap-4">
            <dt className="flex items-center gap-2 text-text-muted">
              <SettingsIcon icon={MonitorSmartphone} tint="slate" className="size-6 [&>svg]:size-3.5" /> Platform
            </dt>
            <dd className="font-medium">{platformLabel}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4">
            <dt className="text-text-muted">Display mode</dt>
            <dd className="font-medium">{installed ? "Installed app" : "Browser tab"}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4">
            <dt className="flex items-center gap-2 text-text-muted">
              <SettingsIcon icon={ScanFace} tint="teal" className="size-6 [&>svg]:size-3.5" /> Passkeys
            </dt>
            <dd className="font-medium">{isPasskeySupported() ? "API available in this browser" : "Not available in this browser"}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4">
            <dt className="flex items-center gap-2 text-text-muted">
              <SettingsIcon icon={Vibrate} tint="teal" className="size-6 [&>svg]:size-3.5" /> Vibration
            </dt>
            <dd className="font-medium">{hapticsSupported() ? "API available" : "Not available"}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4 border-t border-border-subtle pt-3">
            <dt className="text-text-muted">This session</dt>
            <dd className="flex items-center gap-1.5 font-medium">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-success" />
              Active
            </dd>
          </div>
        </dl>
        <p className="mt-3 text-[13px] leading-relaxed text-text-muted">
          Capability means this browser exposes the API — biometric hardware depends on the
          device itself.
        </p>
      </SettingsCard>

      <SettingsCard
        icon={Download}
        tint="slate"
        title="Install DentalLife"
        description="Add DentalLife to this device for full-screen use and faster launches."
        className="lg:col-span-7"
      >
        <div className="flex flex-wrap items-center gap-4">
          <img
            src="/brand-assets/logo-no-bg.webp"
            alt=""
            width={48}
            height={48}
            className="size-12 shrink-0 rounded-xl border border-border bg-surface object-contain p-1.5"
          />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">DentalLife</p>
            <p className="text-[13px] text-text-muted">
              {installed
                ? "Installed on this device — you are running the installed app."
                : canPrompt
                  ? "Ready to install on this device."
                  : "Installation is handled by your browser."}
            </p>
          </div>
          {installed ? (
            <Badge variant="success">
              <Check aria-hidden="true" /> Installed
            </Badge>
          ) : canPrompt ? (
            <Button type="button" onClick={() => void promptInstall()}>
              <Download aria-hidden="true" />
              Install
            </Button>
          ) : null}
        </div>
        {!installed && !canPrompt && (
          <p className="mt-3 text-[13px] leading-relaxed text-text-muted">
            {platform === "ios"
              ? "On iPhone or iPad: tap the browser's Share button, then Add to Home Screen."
              : "Use your browser's install option (usually in the address bar or menu) to add DentalLife to this device."}
          </p>
        )}
      </SettingsCard>

      <SettingsCard
        icon={ShieldCheck}
        tint="slate"
        title="Session management"
        description="Sign-out actions for this device. Other sessions are managed in the danger zone below."
        className="lg:col-span-12"
      >
        <SettingsRow
          icon={MonitorSmartphone}
          tint="slate"
          title="Sign out of this device"
          description="Ends this session only. Your other devices stay signed in."
        >
          <Button type="button" variant="outline" size="sm" onClick={handleSignOutThisDevice}>
            Sign out here
          </Button>
        </SettingsRow>
      </SettingsCard>

      <section
        aria-labelledby="danger-zone-heading"
        className="overflow-hidden rounded-xl border border-danger/40 bg-danger-soft/50 shadow-elev-1 lg:col-span-12 dark:bg-danger-soft/30"
      >
        <div className="flex items-start gap-3 border-b border-danger/30 px-5 py-4">
          <span
            aria-hidden="true"
            className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-danger-soft text-danger-text ring-1 ring-danger/30"
          >
            <TriangleAlert className="size-[18px]" />
          </span>
          <div className="min-w-0">
            <h3 id="danger-zone-heading" className="font-heading text-[15px] leading-5 font-semibold tracking-[-0.01em]">
              Danger zone
            </h3>
            <p className="mt-0.5 text-[13px] leading-relaxed text-text-muted">
              Session revocation affects your account everywhere, not just this clinic workspace.
            </p>
          </div>
        </div>
        <div className="divide-y divide-danger/20 px-5">
          <SettingsRow
            title="Sign out of other devices"
            description="Ends sessions on other browsers and devices. This device stays signed in; they will sign in again."
          >
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="border-danger/50 text-danger-text hover:bg-danger-soft hover:text-danger-text"
              disabled={busyAction !== null}
              onClick={() => setOthersOpen(true)}
            >
              Sign out elsewhere
            </Button>
          </SettingsRow>
          <SettingsRow
            title="Sign out everywhere"
            description="Ends every session, including this one. Access tokens already issued may remain valid until they expire."
          >
            <Button
              type="button"
              variant="danger"
              size="sm"
              disabled={busyAction !== null}
              onClick={() => setEverywhereOpen(true)}
            >
              Sign out everywhere
            </Button>
          </SettingsRow>
        </div>
      </section>

      <ConfirmDialog
        open={othersOpen}
        onOpenChange={setOthersOpen}
        title="Sign out on other devices?"
        description="All your other DentalLife sessions (other browsers and devices) will end and need to sign in again. This device stays signed in."
        cancelLabel="Keep sessions"
        confirmLabel="Sign out elsewhere"
        tone="danger"
        confirmDisabled={busyAction !== null}
        onConfirm={() => void handleSignOutOthers()}
      />
      <ConfirmDialog
        open={everywhereOpen}
        onOpenChange={setEverywhereOpen}
        title="Sign out everywhere?"
        description="Every DentalLife session for your account — including this device — will be signed out. This cannot be undone remotely; you will sign in again everywhere. Tokens already issued may remain valid until they expire."
        cancelLabel="Keep sessions"
        confirmLabel="Sign out everywhere"
        tone="danger"
        confirmDisabled={busyAction !== null}
        onConfirm={() => void handleSignOutEverywhere()}
      />
    </div>
  )
}
