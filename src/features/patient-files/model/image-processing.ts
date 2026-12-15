/**
 * Downscales an image File client-side to maxDimension (1600px) and JPEG quality (~0.8).
 * Browser-only: creates an ImageBitmap and an offscreen canvas.
 */
export async function downscaleImage(
  file: File,
  maxDimension = 1600,
  quality = 0.8,
): Promise<{ blob: Blob; ext: string; mimeType: string; thumbBlob: Blob }> {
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
          "This photo format is not supported. Change Camera settings to 'Most Compatible' or choose a different photo.",
        )
      }
      throw new Error(`Could not read image "${file.name}".`)
    }
  }
  const { width, height } = bitmap
  const scale = Math.min(1, maxDimension / Math.max(width, height))
  // Always re-encode via canvas (even when already small): the copy
  // drops EXIF metadata — including GPS coordinates from phone photos —
  // which must never leave the device with a clinical upload.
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

  // List thumbnail from the same bitmap (max 320px) so list rows never
  // need the full-size object URL.
  const thumbScale = Math.min(1, 320 / Math.max(width, height))
  const thumbCanvas = document.createElement("canvas")
  thumbCanvas.width = Math.max(1, Math.round(width * thumbScale))
  thumbCanvas.height = Math.max(1, Math.round(height * thumbScale))
  const thumbCtx = thumbCanvas.getContext("2d")
  if (!thumbCtx) {
    bitmap.close()
    throw new Error("Canvas context unavailable")
  }
  thumbCtx.drawImage(bitmap, 0, 0, thumbCanvas.width, thumbCanvas.height)
  bitmap.close()

  const mimeType = "image/jpeg"
  const toJpeg = (c: HTMLCanvasElement) =>
    new Promise<Blob>((resolve, reject) => {
      c.toBlob(
        (b) => {
          if (b) resolve(b)
          else reject(new Error("Image compression failed"))
        },
        mimeType,
        quality,
      )
    })
  const [blob, thumbBlob] = await Promise.all([toJpeg(canvas), toJpeg(thumbCanvas)])
  return { blob, ext: "jpg", mimeType, thumbBlob }
}
