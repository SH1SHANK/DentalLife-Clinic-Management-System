import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from "@aws-sdk/client-s3"
import { getSignedUrl } from "@aws-sdk/s3-request-presigner"
import { requiredEnv } from "./clinic-edge.ts"

interface Upload {
  key: string
  mimeType: string
  size: number
  /** Hex SHA-256 of the intended object bytes; when set, the presigned
   *  PUT carries a signed x-amz-checksum-sha256 header and R2 rejects
   *  any object whose bytes do not match. */
  checksumSha256Hex?: string
}

function hexToBase64(hex: string): string {
  const bytes = Uint8Array.from(
    hex.match(/.{2}/g)?.map((h) => parseInt(h, 16)) ?? [],
  )
  let binary = ""
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

let client: S3Client | undefined

function r2() {
  return client ??= new S3Client({
    region: "auto",
    endpoint: `https://${requiredEnv("R2_ACCOUNT_ID")}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: requiredEnv("R2_ACCESS_KEY_ID"),
      secretAccessKey: requiredEnv("R2_SECRET_ACCESS_KEY"),
    },
    // A presigned PUT has no body yet. Do not sign a checksum for empty bytes.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  })
}

function object(Key: string) {
  return { Bucket: requiredEnv("R2_BUCKET_NAME"), Key }
}

export function createR2UploadUrl(upload: Upload) {
  const signableHeaders = new Set([
    "content-type",
    "content-length",
    "if-none-match",
  ])
  if (upload.checksumSha256Hex) signableHeaders.add("x-amz-checksum-sha256")
  return getSignedUrl(r2(), new PutObjectCommand({
    ...object(`staging/${upload.key}`),
    ContentType: upload.mimeType,
    ContentLength: upload.size,
    ...(upload.checksumSha256Hex
      ? { ChecksumSHA256: hexToBase64(upload.checksumSha256Hex) }
      : {}),
    IfNoneMatch: "*",
    StorageClass: "STANDARD",
  }), {
    expiresIn: 300,
    signableHeaders,
  })
}

export function createR2DownloadUrl(key: string, disposition: "inline" | "attachment") {
  return getSignedUrl(r2(), new GetObjectCommand({
    ...object(key),
    ResponseCacheControl: "private, no-store",
    ResponseContentDisposition: disposition,
  }), { expiresIn: 60 })
}

function matchesType(mime: string, start: Uint8Array, end: Uint8Array, size: number) {
  switch (mime) {
    case "image/jpeg":
      return size > 4 && start[0] === 0xff && start[1] === 0xd8 && start[2] === 0xff &&
        end.at(-2) === 0xff && end.at(-1) === 0xd9
    case "image/png":
      return size >= 45 && [137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => start[i] === v) &&
        String.fromCharCode(...start.subarray(12, 16)) === "IHDR" &&
        String.fromCharCode(...end.subarray(-8, -4)) === "IEND"
    case "image/webp":
      return size > 20 && String.fromCharCode(...start.subarray(0, 4)) === "RIFF" &&
        new DataView(start.buffer, start.byteOffset).getUint32(4, true) === size - 8 &&
        /^WEBPVP8[ LX]$/.test(String.fromCharCode(...start.subarray(8, 16)))
    case "application/pdf":
      return /^%PDF-\d\.\d/.test(String.fromCharCode(...start.subarray(0, 8))) &&
        /%%EOF\s*$/.test(new TextDecoder().decode(end))
    default:
      return false
  }
}

async function head(key: string) {
  try {
    return await r2().send(new HeadObjectCommand(object(key)))
  } catch (error) {
    if (error instanceof S3ServiceException && error.$metadata.httpStatusCode === 404) return null
    throw error
  }
}

/** Read only the signature and trailer. Pin both checks and the copy to the
 * same object, even if the staging prefix expires during confirmation. */
export async function promoteR2Upload(upload: Upload): Promise<"ready" | "missing" | "invalid"> {
  const { key, size, mimeType } = upload
  const staging = `staging/${key}`
  const source = await head(staging)
  if (!source) {
    // The copy may have committed before the metadata response was lost.
    const existing = await head(key)
    return existing?.ContentLength === size && existing.ContentType === mimeType ? "ready" : "missing"
  }
  if (source.ContentLength !== size || source.ContentType !== mimeType ||
      source.ContentEncoding || !source.ETag) return "invalid"

  const read = async (Range: string) => {
    const result = await r2().send(new GetObjectCommand({
      ...object(staging), Range, IfMatch: source.ETag,
    }))
    if (!result.Body) throw new Error("Missing object body")
    return result.Body.transformToByteArray()
  }
  const first = await read(size <= 1024 ? `bytes=0-${size - 1}` : "bytes=0-31")
  const last = size <= 1024 || mimeType === "image/webp" ? first : await read("bytes=-1024")
  if (!matchesType(mimeType, first, last, size)) return "invalid"

  const copy = new CopyObjectCommand({
    ...object(key),
    CopySource: `${requiredEnv("R2_BUCKET_NAME")}/${staging}`,
    CopySourceIfMatch: source.ETag,
    MetadataDirective: "REPLACE",
    StorageClass: "STANDARD",
    ContentType: mimeType,
    ContentDisposition: "inline",
    CacheControl: "private, no-store",
  })
  // R2's destination precondition is distinct from S3's source precondition.
  // The presigned PUT never targets this key, even on a lost-response retry.
  copy.middlewareStack.add((next) => (args) => {
    const request = args.request as { headers: Record<string, string> }
    request.headers["cf-copy-destination-if-none-match"] = "*"
    return next(args)
  }, { step: "build" })
  try {
    await r2().send(copy)
  } catch (error) {
    if (!(error instanceof S3ServiceException && error.$metadata.httpStatusCode === 412)) throw error
    const existing = await head(key)
    if (existing?.ETag !== source.ETag || existing.ContentType !== mimeType || existing.ContentLength !== size) {
      return "invalid"
    }
  }
  // Native lifecycle expiry is confined to staging/. Keeping the staging
  // object until expiry also prevents replay of its conditional PUT.
  return "ready"
}

export async function deleteR2Object(key: string) {
  await r2().send(new DeleteObjectCommand(object(key)))
  if (await head(key)) throw new Error("Object removal not confirmed")
}
