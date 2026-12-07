import * as React from "react"
import { Camera, KeyRound, Mail, ShieldCheck, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { useShellHeader } from "@/components/layout/ShellLayout"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { supabase } from "@/lib/supabase"

interface UserProfileRow {
  id: string
  full_name: string
  email: string
  phone: string | null
  designation: string | null
  avatar_url: string | null
  role: "super_admin" | "admin" | "staff"
  status: "active" | "deactivated"
  created_at: string
  last_login_at: string | null
}

const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
])
const MAX_AVATAR_BYTES = 2 * 1024 * 1024

function formatKolkataDate(value: string | null) {
  if (!value) return "—"
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date(value))
}

function roleLabel(role: UserProfileRow["role"]) {
  if (role === "super_admin") return "Super Admin"
  if (role === "admin") return "Admin"
  return "Staff"
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("")
}

export function ProfilePage() {
  const [profile, setProfile] = React.useState<UserProfileRow | null>(null)
  const [avatarSignedUrl, setAvatarSignedUrl] = React.useState<string | null>(
    null
  )
  const [loading, setLoading] = React.useState(true)
  const [pageError, setPageError] = React.useState<string | null>(null)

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

  const loadProfile = React.useCallback(async () => {
    if (!supabase) {
      setPageError("Supabase is not configured.")
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const { data: userData } = await supabase.auth.getUser()
      const uid = userData.user?.id
      if (!uid) {
        setPageError("Not signed in.")
        setLoading(false)
        return
      }
      const { data, error } = await supabase
        .from("users")
        .select(
          "id, full_name, email, phone, designation, avatar_url, role, status, created_at, last_login_at"
        )
        .eq("id", uid)
        .single()
      if (error || !data) {
        setPageError("Could not load your profile.")
      } else {
        const row = data as UserProfileRow
        setProfile(row)
        setFullName(row.full_name)
        setPhone(row.phone ?? "")
        setDesignation(row.designation ?? "")
        setNewEmail(row.email)
        setPageError(null)
        if (row.avatar_url) {
          const { data: signed } = await supabase.storage
            .from("user-avatars")
            .createSignedUrl(row.avatar_url, 3600)
          setAvatarSignedUrl(signed?.signedUrl ?? null)
        } else {
          setAvatarSignedUrl(null)
        }
      }
    } catch {
      setPageError("Could not load your profile.")
    } finally {
      setLoading(false)
    }
  }, [])

  React.useEffect(() => {
    const timer = window.setTimeout(() => void loadProfile(), 0)
    return () => window.clearTimeout(timer)
  }, [loadProfile])

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!supabase || !profile || savingProfile) return
    const trimmedName = fullName.trim()
    if (trimmedName.length < 2) {
      toast.error("Full name must be at least 2 characters.")
      return
    }
    setSavingProfile(true)
    try {
      const { error } = await supabase
        .from("users")
        .update({
          full_name: trimmedName,
          phone: phone.trim() || null,
          designation: designation.trim() || null,
        })
        .eq("id", profile.id)
      if (error) throw error
      toast.success("Profile updated.")
      await loadProfile()
    } catch {
      toast.error("Could not update profile.")
    } finally {
      setSavingProfile(false)
    }
  }

  const handleAvatarSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file || !supabase || !profile || uploadingAvatar) return

    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      toast.error("Please choose a JPEG, PNG, or WebP image.")
      return
    }
    if (file.size > MAX_AVATAR_BYTES) {
      toast.error("Profile photo must be 2 MB or smaller.")
      return
    }

    setUploadingAvatar(true)
    try {
      const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg"
      const nextPath = `${profile.id}/${crypto.randomUUID()}.${ext}`
      const { error: uploadError } = await supabase.storage
        .from("user-avatars")
        .upload(nextPath, file, { contentType: file.type, upsert: false })
      if (uploadError) throw uploadError

      const { error: updateError } = await supabase
        .from("users")
        .update({ avatar_url: nextPath })
        .eq("id", profile.id)
      if (updateError) {
        await supabase.storage.from("user-avatars").remove([nextPath])
        throw updateError
      }

      if (profile.avatar_url) {
        await supabase.storage
          .from("user-avatars")
          .remove([profile.avatar_url])
          .catch(() => undefined)
      }

      toast.success("Profile photo updated.")
      await loadProfile()
    } catch {
      toast.error("Could not upload profile photo.")
    } finally {
      setUploadingAvatar(false)
    }
  }

  const handleRemoveAvatar = async () => {
    if (!supabase || !profile?.avatar_url || uploadingAvatar) return
    setUploadingAvatar(true)
    try {
      const oldPath = profile.avatar_url
      const { error } = await supabase
        .from("users")
        .update({ avatar_url: null })
        .eq("id", profile.id)
      if (error) throw error
      await supabase.storage
        .from("user-avatars")
        .remove([oldPath])
        .catch(() => undefined)
      toast.success("Profile photo removed.")
      await loadProfile()
    } catch {
      toast.error("Could not remove profile photo.")
    } finally {
      setUploadingAvatar(false)
    }
  }

  const handleEmailChange = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!supabase || !profile || savingEmail) return
    const trimmed = newEmail.trim().toLowerCase()
    if (!trimmed || trimmed === profile.email.toLowerCase()) {
      toast.error("Enter a different email address.")
      return
    }
    setSavingEmail(true)
    try {
      const { error } = await supabase.auth.updateUser({ email: trimmed })
      if (error) throw error
      toast.success(
        "Verification link sent to your new email address. Confirm it to complete the change."
      )
    } catch {
      toast.error("Could not initiate email change.")
    } finally {
      setSavingEmail(false)
    }
  }

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!supabase || !profile || savingPassword) return
    if (!currentPassword) {
      toast.error("Enter your current password.")
      return
    }
    if (newPassword.length < 8) {
      toast.error("New password must be at least 8 characters.")
      return
    }
    if (newPassword !== confirmPassword) {
      toast.error("New passwords do not match.")
      return
    }

    setSavingPassword(true)
    try {
      const { error: reauthError } = await supabase.auth.signInWithPassword({
        email: profile.email,
        password: currentPassword,
      })
      if (reauthError) {
        toast.error("Current password is incorrect.")
        return
      }
      const { error: updateError } = await supabase.auth.updateUser({
        password: newPassword,
      })
      if (updateError) throw updateError
      setCurrentPassword("")
      setNewPassword("")
      setConfirmPassword("")
      toast.success("Password updated.")
    } catch {
      toast.error("Could not update password.")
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
          <AlertDescription>{pageError ?? "Profile unavailable."}</AlertDescription>
        </Alert>
      </div>
    )
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 p-3 sm:p-5">
      <Card>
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
                <CardTitle>{profile.full_name}</CardTitle>
                <CardDescription>{profile.email}</CardDescription>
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
          <dl className="grid gap-3 rounded-lg border border-border bg-muted/30 p-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground">Account created</dt>
              <dd className="mt-1 font-medium">
                {formatKolkataDate(profile.created_at)}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Last login</dt>
              <dd className="mt-1 font-medium">
                {formatKolkataDate(profile.last_login_at)}
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Personal Details</CardTitle>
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
                  <FieldLabel htmlFor="prof-designation">Designation</FieldLabel>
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
          <CardTitle className="flex items-center gap-2">
            <Mail aria-hidden="true" className="size-4" />
            Email Address
          </CardTitle>
          <CardDescription>
            Changing your email requires verification via a confirmation link.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleEmailChange} className="flex flex-col gap-3 sm:flex-row sm:items-end">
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
          <CardTitle className="flex items-center gap-2">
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
                <Button type="submit" variant="outline" disabled={savingPassword}>
                  {savingPassword ? "Updating…" : "Update password"}
                </Button>
              </div>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
