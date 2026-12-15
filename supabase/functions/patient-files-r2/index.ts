import { z } from "zod"
import {
  authErrorResponse,
  json,
  requireClinicMember,
  withEdgeHandler,
} from "../_shared/clinic-edge.ts"
import {
  createR2DownloadUrl,
  createR2UploadUrl,
  deleteR2Object,
  promoteR2Upload,
} from "../_shared/r2.ts"

const imageMime = z.enum(["image/jpeg", "image/png", "image/webp"])
const fileMime = imageMime.or(z.literal("application/pdf"))
const fileSize = z.int().positive().max(50 * 1024 * 1024)
const avatarPath = z.string().regex(/^[a-f0-9-]{36}\/[a-f0-9-]{36}\.(jpg|png|webp)$/)
const input = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create_upload_url"),
    operationId: z.uuid(),
    patientId: z.uuid(),
    visitId: z.uuid().nullable(),
    category: z.enum(["clinical_photo", "xray", "document", "other"]),
    originalFileName: z.string().trim().min(1).max(255).regex(/^[^\r\n/\\]+$/),
    description: z.string().trim().max(500).nullable(),
    mimeType: fileMime,
    fileSize,
    sha256: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  }),
  z.object({
    action: z.enum(["confirm_upload", "archive_file", "delete_file"]),
    fileId: z.uuid(),
  }),
  z.object({
    action: z.literal("get_download_url"),
    fileId: z.uuid(),
    disposition: z.enum(["inline", "attachment"]).default("inline"),
  }),
  z.object({
    action: z.enum(["avatar_upload", "avatar_confirm"]),
    path: avatarPath,
    mimeType: imageMime,
    size: z.int().positive().max(2 * 1024 * 1024),
  }),
  z.object({ action: z.enum(["avatar_read", "avatar_remove"]), path: avatarPath }),
])

const metadata = z.object({
  fileId: z.uuid(),
  key: z.string().regex(/^files\/[a-f0-9-]{36}$/),
  mimeType: fileMime,
  size: fileSize,
  status: z.enum(["reserved", "finalized", "archived", "deletion_pending", "deleted"]),
})

type FileAction = "reserve" | "confirm" | "finalize" | "preview" | "download" |
  "archive" | "delete" | "complete_delete"

Deno.serve((request) => withEdgeHandler(request, {
  methods: ["POST"],
  onError: (req, error, id) => authErrorResponse(req, error, "File operation failed. Try again.", id),
}, async ({ requestId }) => {
  const { user, admin } = await requireClinicMember(request)
  const reply = (value: unknown, status = 200) => {
    const response = json(request, value, status, requestId)
    response.headers.set("Cache-Control", "private, no-store")
    return response
  }
  const parsed = input.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return reply({ error: "Check the file type, size and details." }, 400)
  const body = parsed.data

  const promote = async (upload: { key: string; mimeType: string; size: number }) => {
    const result = await promoteR2Upload(upload)
    if (result === "missing") return reply({ error: "Upload expired. Try again.", code: "missing" }, 409)
    if (result === "invalid") return reply({ error: "File contents do not match the declared type or size. Choose a valid file." }, 422)
    return null
  }

  if ("path" in body) {
    if (!body.path.startsWith(`${user.id}/`)) return reply({ error: "Access denied." }, 403)
    const key = `avatars/${body.path}`
    if ("mimeType" in body) {
      const extension = body.mimeType === "image/jpeg" ? "jpg" : body.mimeType.slice(6)
      if (!body.path.endsWith(`.${extension}`)) return reply({ error: "Invalid image type." }, 400)
      const upload = { key, mimeType: body.mimeType, size: body.size }
      if (body.action === "avatar_upload") return reply({ uploadUrl: await createR2UploadUrl(upload) })
      return (await promote(upload)) ?? reply({ ok: true })
    }
    const { data, error } = await admin.from("staff").select("avatar_url")
      .eq("id", user.id).eq("status", "active").single()
    if (error || !data) return reply({ error: "Profile unavailable." }, 403)
    if (body.action === "avatar_read") {
      if (data.avatar_url !== body.path) return reply({ error: "Image unavailable." }, 404)
      return reply({ url: await createR2DownloadUrl(key, "inline") })
    }
    if (data.avatar_url === body.path) return reply({ error: "This photo is still in use." }, 409)
    await deleteR2Object(key)
    await deleteR2Object(`staging/${key}`)
    return reply({ ok: true })
  }

  // No browser-provided object key or actor is accepted for clinical files.
  const transition = async (action: FileAction) => {
    const { data, error } = await admin.rpc("patient_file_action", {
      p_actor: user.id,
      p_action: action,
      p_reference: body.action === "create_upload_url" ? body.operationId : body.fileId,
      p_upload: body.action === "create_upload_url" ? body : null,
    })
    if (!error) return metadata.parse(data)
    switch (error.code) {
      case "42501": return reply({ error: "You do not have permission to do this." }, 403)
      case "PT404": return reply({ error: "File unavailable." }, 404)
      case "PT409": return reply({ error: "The patient or file changed. Refresh the record and try again." }, 409)
      case "23503": return reply({ error: "Check the patient and linked visit." }, 400)
      default: throw error
    }
  }

  if (body.action === "create_upload_url") {
    const file = await transition("reserve")
    if (file instanceof Response) return file
    const { fileId, status } = file
    if (status === "finalized") return reply({ fileId, status })
    return reply({
      fileId,
      status,
      uploadUrl: await createR2UploadUrl({
        ...file,
        checksumSha256Hex: body.sha256,
      }),
    })
  }
  if (body.action === "confirm_upload") {
    const file = await transition("confirm")
    if (file instanceof Response) return file
    if (file.status === "finalized") return reply({ status: file.status })
    const failure = await promote(file)
    if (failure) return failure
    const finalized = await transition("finalize")
    return finalized instanceof Response ? finalized : reply({ status: finalized.status })
  }
  if (body.action === "get_download_url") {
    const file = await transition(body.disposition === "inline" ? "preview" : "download")
    if (file instanceof Response) return file
    return reply({ url: await createR2DownloadUrl(file.key, body.disposition) })
  }
  if (body.action === "archive_file") {
    const file = await transition("archive")
    return file instanceof Response ? file : reply({ status: file.status })
  }

  // Only an explicit administrator request for an already archived file can
  // reach R2 deletion. A failure anywhere leaves the same row retryable.
  const file = await transition("delete")
  if (file instanceof Response) return file
  if (file.status === "deleted") return reply({ status: file.status })
  await deleteR2Object(file.key)
  await deleteR2Object(`staging/${file.key}`)
  const deleted = await transition("complete_delete")
  return deleted instanceof Response ? deleted : reply({ status: deleted.status })
}))
