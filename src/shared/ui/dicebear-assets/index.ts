/**
 * Self-hosted DiceBear Gaze 3D bounded collection (seeds dl-avatar-01..24).
 * Assets are generated locally at build time — no third-party requests are
 * made from clinical pages, and only the selected seed is ever persisted.
 * The SVGs live in `public/avatars/` and are referenced by URL: small
 * assets imported from `src` would be inlined as data URIs into the shell
 * JS chunk (all 24 on every load), while public files are fetched only
 * when actually rendered (initials fallback covers offline failures).
 */

export const DICEBEAR_SEEDS: string[] = [
  "dl-avatar-01", "dl-avatar-02", "dl-avatar-03", "dl-avatar-04",
  "dl-avatar-05", "dl-avatar-06", "dl-avatar-07", "dl-avatar-08",
  "dl-avatar-09", "dl-avatar-10", "dl-avatar-11", "dl-avatar-12",
  "dl-avatar-13", "dl-avatar-14", "dl-avatar-15", "dl-avatar-16",
  "dl-avatar-17", "dl-avatar-18", "dl-avatar-19", "dl-avatar-20",
  "dl-avatar-21", "dl-avatar-22", "dl-avatar-23", "dl-avatar-24",
]

/** Same-origin URL per seed (`public/avatars/avatar-NN.svg`, NN = seed number). */
export const DICEBEAR_AVATAR_URLS: string[] = DICEBEAR_SEEDS.map(
  (_, index) => `/avatars/avatar-${String(index + 1).padStart(2, "0")}.svg`,
)

/** Prefix marking a DiceBear seed stored in staff.avatar_url. */
export const DICEBEAR_AVATAR_PREFIX = "dicebear:"

export function isDicebearAvatarRef(value: string | null | undefined): boolean {
  return typeof value === "string" && value.startsWith(DICEBEAR_AVATAR_PREFIX)
}

export function dicebearSeedFromRef(value: string | null | undefined): string | null {
  if (!isDicebearAvatarRef(value)) return null
  const seed = (value as string).slice(DICEBEAR_AVATAR_PREFIX.length)
  return DICEBEAR_SEEDS.includes(seed) ? seed : null
}

function hashId(id: string): number {
  let hash = 5381
  for (let i = 0; i < id.length; i++) {
    hash = ((hash << 5) + hash + id.charCodeAt(i)) >>> 0
  }
  return hash
}

/**
 * Deterministic pool seed for any stable id (patient/staff record id).
 * The id is hashed locally only — it never leaves the device.
 */
export function poolSeedForId(id: string): string {
  return DICEBEAR_SEEDS[hashId(id) % DICEBEAR_SEEDS.length]
}

export function avatarUrlForSeed(seed: string): string {
  const index = DICEBEAR_SEEDS.indexOf(seed)
  return DICEBEAR_AVATAR_URLS[index >= 0 ? index : 0]
}
