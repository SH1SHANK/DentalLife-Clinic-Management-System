import * as React from "react"
import { Camera, KeyRound, Mail, ShieldCheck, Trash2 } from "lucide-react"
import { notifyError, notifySuccess } from "@/shared/lib/toast"
import { useShellHeader } from "@/shared/ui/shell"
import { Alert, AlertDescription } from "@/shared/ui/primitives/alert"
import { Avatar, AvatarFallback, AvatarImage } from "@/shared/ui/primitives/avatar"
import { Badge } from "@/shared/ui/primitives/badge"
import { Button } from "@/shared/ui/primitives/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/ui/primitives/card"
import { Field, FieldGroup, FieldLabel } from "@/shared/ui/primitives/field"
import { Input } from "@/shared/ui/primitives/input"
import { Spinner } from "@/shared/ui/primitives/spinner"
import { changeUserPassword, requestEmailChange } from "@/features/auth"
import { Checkbox } from "@/shared/ui/primitives/checkbox"
import { InstallCard } from "@/shared/pwa/InstallCard"
import {
  hapticsSupported,
  isHapticsEnabled,
  setHapticsEnabled,
} from "@/shared/lib/haptics"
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

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("")
}

export function ProfilePage() {
  const { state: authState } = useAuth()
  const identity = React.useMemo(
    () =>
      authState.status === "ready"
        ? { clinicId: authState.access.clinicId, userId: authState.userId, role: authState.access.role }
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
  const loading = profileQuery.isPending
  const pageError = !isSupabaseConfigured
    ? "Supabase is not configured."
    : profileQuery.isError && !profileQuery.data
      ? safeErrorMessage(profileQuery.error)
      : null
  const seededProfileId = React.useRef<string | null>(null)

  const [fullName, setFullName] = React.useState("")
  const [phone, setPhone] = React.useState("")
  const [designation, setDesignation] = React.useState("")
  const [savingProfile, setSavingProfile] = React.useState(false)
  const [uploadingAvatar, setUploadingAvatar] = React.useState(false)

  const [newEmail, setNewEmail] = React.useState("")
  const [savingEmail, setSavingEmail] = React.useState(false)

  const [currentPassword, setCurrentPassword] = React.useState("")
  const [newPassword, setNewPassword] = React.useState("")
  const [confirmPassword, setConfirmPassword] = React.useState("")
  const [savingPassword, setSavingPassword] = React.useState(false)

  const fileInputRef = React.useRef<HTMLInputElement>(null)

  const headerConfig = React.useMemo(() => ({ title: "My Profile" }), [])
  useShellHeader(headerConfig)

  // Seed the edit fields once per profile identity; background refetches
  // (reconnect/focus policies) must never clobber in-progress edits.
  React.useEffect(() => {
    const row = profileQuery.data?.profile
    if (!row || seededProfileId.current === row.id) return
    seededProfileId.current = row.id
    setFullName(row.full_name)
    setPhone(row.phone ?? "")
    setDesignation(row.designation ?? "")
    setNewEmail(row.email)
  }, [profileQuery.data])

  const loadProfile = React.useCallback(async () => {
    const result = await profileQuery.refetch()
    const row = result.data?.profile
    if (!row) return
    seededProfileId.current = row.id
    setFullName(row.full_name)
    setPhone(row.phone ?? "")
    setDesignation(row.designation ?? "")
    setNewEmail(row.email)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!isSupabaseConfigured || !profile || savingProfile) return
    const trimmedName = fullName.trim()
    if (trimmedName.length < 2) {
      notifyError("Full name must be at least 2 characters.")
      return
    }
    setSavingProfile(true)
    // Optimistic-with-rollback (non-clinical, reversible): reflect the edit
    // in the profile cache immediately; restore the snapshot on failure.
    // Success still re-reads authoritatively via loadProfile below.
    type ProfileCache = { profile: UserProfileRecord; avatarSignedUrl: string | null }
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
        updateUserProfile(profile.id, {
          fullName: trimmedName,
          phone,
          designation,
        }),
      )
      notifySuccess("Profile updated.")
      await loadProfile()
    } catch {
      if (previous) queryClient.setQueryData(profileKeys.me(identity), previous)
      notifyError("Could not update profile.")
    } finally {
      setSavingProfile(false)
    }
  }

  const handleAvatarSelected = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file || !isSupabaseConfigured || !profile || uploadingAvatar) return

    setUploadingAvatar(true)
    try {
      const res = await trackCriticalOperation("profile-save", () =>
        uploadUserAvatar(profile.id, profile.avatar_url, file),
      )
      if (!res.ok) {
        notifyError(res.message)
        return
      }
      notifySuccess("Profile photo updated.")
      await loadProfile()
    } catch {
      notifyError("Could not upload profile photo.")
    } finally {
      setUploadingAvatar(false)
    }
  }

  const handleRemoveAvatar = async () => {
    if (!isSupabaseConfigured || !profile?.avatar_url || uploadingAvatar) return
    const avatarPath = profile.avatar_url
    const profileId = profile.id
    setUploadingAvatar(true)
    try {
      await trackCriticalOperation("profile-save", () =>
        removeUserAvatar(profileId, avatarPath),
      )
      notifySuccess("Profile photo removed.")
      await loadProfile()
    } catch {
      notifyError("Could not remove profile photo.")
    } finally {
      setUploadingAvatar(false)
    }
  }

  const handleEmailChange = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!isSupabaseConfigured || !profile || savingEmail) return
    const trimmed = newEmail.trim().toLowerCase()
    if (!trimmed || trimmed === profile.email.toLowerCase()) {
      notifyError("Enter a different email address.")
      return
    }
    setSavingEmail(true)
    try {
      await requestEmailChange(trimmed)
      notifySuccess(
        "Verification link sent to your new email address. Confirm it to complete the change.",
      )
    } catch {
      notifyError("Could not initiate email change.")
    } finally {
      setSavingEmail(false)
    }
  }

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!isSupabaseConfigured || !profile || savingPassword) return
    if (!currentPassword) {
      notifyError("Enter your current password.")
      return
    }
    if (newPassword.length < 8) {
      notifyError("New password must be at least 8 characters.")
      return
    }
    if (newPassword !== confirmPassword) {
      notifyError("New passwords do not match.")
      return
    }

    setSavingPassword(true)
    try {
      const res = await changeUserPassword(
        profile.email,
        currentPassword,
        newPassword,
      )
      if (!res.ok) {
        notifyError(res.message)
        return
      }
      setCurrentPassword("")
      setNewPassword("")
      setConfirmPassword("")
      notifySuccess("Password updated.")
    } catch {
      notifyError("Could not update password.")
    } finally {
      setSavingPassword(false)
    }
  }

  if (loading) {
    return (
      <div className="mx-auto flex w-full max-w-3xl items-center gap-2 p-5 text-sm text-muted-foreground">
        <Spinner aria-hidden="true" />
        Loading profile…
      </div>
    )
  }

  if (pageError || !profile) {
    return (
      <div className="mx-auto w-full max-w-3xl p-5">
        <Alert variant="destructive">
          <AlertDescription>
            {pageError ?? "Profile unavailable."}
          </AlertDescription>
        </Alert>
      </div>
    )
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 p-4 sm:p-6">
      <Card className="border-(--color-border-standard) bg-(--color-primary-soft) shadow-(--shadow-elev-2)">
        <CardHeader>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4">
              <Avatar className="size-16 border border-border">
                {avatarSignedUrl && (
                  <AvatarImage src={avatarSignedUrl} alt={profile.full_name} />
                )}
                <AvatarFallback className="text-base font-semibold">
                  {initials(profile.full_name)}
                </AvatarFallback>
              </Avatar>
              <div className="space-y-1">
                <CardTitle className="font-heading text-xl font-semibold tracking-[-0.02em]">
                  {profile.full_name}
                </CardTitle>
                <CardDescription className="break-all">{profile.email}</CardDescription>
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <Badge variant="secondary">
                    <ShieldCheck aria-hidden="true" />
                    {roleLabel(profile.role)}
                  </Badge>
                  <Badge variant="success">Active</Badge>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => void handleAvatarSelected(e)}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={uploadingAvatar}
                onClick={() => fileInputRef.current?.click()}
              >
                <Camera aria-hidden="true" />
                {uploadingAvatar ? "Uploading…" : "Change photo"}
              </Button>
              {profile.avatar_url && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={uploadingAvatar}
                  onClick={() => void handleRemoveAvatar()}
                >
                  <Trash2 aria-hidden="true" />
                  Remove
                </Button>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-3 border-y border-border py-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs font-medium text-muted-foreground">Account created</dt>
              <dd className="mt-1 font-medium">
                {formatKolkataDate(profile.created_at)}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">Last login</dt>
              <dd className="mt-1 font-medium">
                {formatKolkataDate(profile.last_login_at)}
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="editorial-heading">Personal Details</CardTitle>
          <CardDescription>
            Update your name, contact phone, and clinic designation.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveProfile}>
            <FieldGroup className="gap-4">
              <Field>
                <FieldLabel htmlFor="prof-name">Full name</FieldLabel>
                <Input
                  id="prof-name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  disabled={savingProfile}
                />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="prof-phone">Phone</FieldLabel>
                  <Input
                    id="prof-phone"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    disabled={savingProfile}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="prof-designation">
                    Designation
                  </FieldLabel>
                  <Input
                    id="prof-designation"
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value)}
                    placeholder="Receptionist"
                    disabled={savingProfile}
                  />
                </Field>
              </div>
              <div>
                <Button type="submit" disabled={savingProfile}>
                  {savingProfile ? "Saving…" : "Save changes"}
                </Button>
              </div>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="editorial-heading flex items-center gap-2">
            <Mail aria-hidden="true" className="size-4" />
            Email Address
          </CardTitle>
          <CardDescription>
            Changing your email requires verification via a confirmation link.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={handleEmailChange}
            className="flex flex-col gap-3 sm:flex-row sm:items-end"
          >
            <Field className="flex-1">
              <FieldLabel htmlFor="prof-email">Email</FieldLabel>
              <Input
                id="prof-email"
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                disabled={savingEmail}
              />
            </Field>
            <Button type="submit" variant="outline" disabled={savingEmail}>
              {savingEmail ? "Sending…" : "Update email"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="editorial-heading flex items-center gap-2">
            <KeyRound aria-hidden="true" className="size-4" />
            Change Password
          </CardTitle>
          <CardDescription>
            Verify your current password before setting a new one.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handlePasswordChange}>
            <FieldGroup className="gap-4">
              <Field>
                <FieldLabel htmlFor="prof-cur-pwd">Current password</FieldLabel>
                <Input
                  id="prof-cur-pwd"
                  type="password"
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  disabled={savingPassword}
                />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="prof-new-pwd">New password</FieldLabel>
                  <Input
                    id="prof-new-pwd"
                    type="password"
                    autoComplete="new-password"
                    placeholder="At least 8 characters"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    disabled={savingPassword}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="prof-conf-pwd">
                    Confirm new password
                  </FieldLabel>
                  <Input
                    id="prof-conf-pwd"
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    disabled={savingPassword}
                  />
                </Field>
              </div>
              <div>
                <Button
                  type="submit"
                  variant="outline"
                  disabled={savingPassword}
                >
                  {savingPassword ? "Updating…" : "Update password"}
                </Button>
              </div>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>

      <InstallCard />

      <Card>
        <CardHeader>
          <CardTitle className="editorial-heading">
            Interaction Feedback
          </CardTitle>
          <CardDescription>
            Short vibration pulses confirm selections and completed actions
            on supported devices. Visual feedback always remains primary.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <HapticsPreference />
        </CardContent>
      </Card>
    </div>
  )
}

function HapticsPreference() {
  const [enabled, setEnabled] = React.useState(isHapticsEnabled)
  const supported = hapticsSupported()
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
      <Checkbox
        checked={enabled}
        disabled={!supported}
        onCheckedChange={(value) => {
          const next = value === true
          setEnabled(next)
          setHapticsEnabled(next)
        }}
      />
      <span>
        Vibration feedback{" "}
        <span className="text-muted-foreground">
          {supported
            ? enabled
              ? "on"
              : "off"
            : "(not supported on this device)"}
        </span>
      </span>
    </label>
  )
}
