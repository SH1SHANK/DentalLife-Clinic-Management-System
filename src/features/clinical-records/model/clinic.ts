export const TREATMENT_TYPES = [
  "RCT",
  "Crown",
  "Implants",
  "Fillings",
  "Scaling",
  "Extraction",
  "RPD",
  "FPD",
  "Braces / Aligners",
  "Other",
] as const

export type TreatmentType = (typeof TREATMENT_TYPES)[number]

export const BLOOD_GROUPS = [
  "A+",
  "A-",
  "B+",
  "B-",
  "AB+",
  "AB-",
  "O+",
  "O-",
  "Unknown",
] as const

export const SEX_OPTIONS = ["Male", "Female", "Other"] as const

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function isValidEmail(value: string | null | undefined): boolean {
  return Boolean(value && EMAIL_RE.test(value.trim()))
}

/**
 * Downscales an image File client-side to maxDimension (1600px) and JPEG/WebP quality (~0.8).
 */
export async function downscaleImage(
  file: File,
  maxDimension = 1600,
  quality = 0.8
): Promise<{ blob: Blob; ext: string; mimeType: string }> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" })
  } catch {
    try {
      bitmap = await createImageBitmap(file)
    } catch {
      const isHeic =
        /heic|heif/i.test(file.type) || /\.(heic|heif)$/i.test(file.name)
      if (isHeic) {
        throw new Error(
          "This photo format is not supported. Change Camera settings to 'Most Compatible' or choose a different photo"
        )
      }
      throw new Error(`Could not read image "${file.name}".`)
    }
  }
  const { width, height } = bitmap
  const scale = Math.min(1, maxDimension / Math.max(width, height))
  const targetW = Math.max(1, Math.round(width * scale))
  const targetH = Math.max(1, Math.round(height * scale))

  const canvas = document.createElement("canvas")
  canvas.width = targetW
  canvas.height = targetH
  const ctx = canvas.getContext("2d")
  if (!ctx) {
    bitmap.close()
    throw new Error("Canvas context unavailable")
  }
  ctx.drawImage(bitmap, 0, 0, targetW, targetH)
  bitmap.close()

  const mimeType = "image/jpeg"
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b)
        else reject(new Error("Image compression failed"))
      },
      mimeType,
      quality
    )
  })
  return { blob, ext: "jpg", mimeType }
}
