/**
 * Self-hosted DiceBear Gaze 3D bounded collection (seeds dl-avatar-01..24).
 * Assets are generated locally at build time — no third-party requests are
 * made from clinical pages, and only the selected seed is ever persisted.
 */
import avatar01 from "./avatar-01.svg"
import avatar02 from "./avatar-02.svg"
import avatar03 from "./avatar-03.svg"
import avatar04 from "./avatar-04.svg"
import avatar05 from "./avatar-05.svg"
import avatar06 from "./avatar-06.svg"
import avatar07 from "./avatar-07.svg"
import avatar08 from "./avatar-08.svg"
import avatar09 from "./avatar-09.svg"
import avatar10 from "./avatar-10.svg"
import avatar11 from "./avatar-11.svg"
import avatar12 from "./avatar-12.svg"
import avatar13 from "./avatar-13.svg"
import avatar14 from "./avatar-14.svg"
import avatar15 from "./avatar-15.svg"
import avatar16 from "./avatar-16.svg"
import avatar17 from "./avatar-17.svg"
import avatar18 from "./avatar-18.svg"
import avatar19 from "./avatar-19.svg"
import avatar20 from "./avatar-20.svg"
import avatar21 from "./avatar-21.svg"
import avatar22 from "./avatar-22.svg"
import avatar23 from "./avatar-23.svg"
import avatar24 from "./avatar-24.svg"

export const DICEBEAR_AVATAR_URLS: string[] = [
  avatar01, avatar02, avatar03, avatar04, avatar05, avatar06,
  avatar07, avatar08, avatar09, avatar10, avatar11, avatar12,
  avatar13, avatar14, avatar15, avatar16, avatar17, avatar18,
  avatar19, avatar20, avatar21, avatar22, avatar23, avatar24,
]

export const DICEBEAR_SEEDS: string[] = [
  "dl-avatar-01", "dl-avatar-02", "dl-avatar-03", "dl-avatar-04",
  "dl-avatar-05", "dl-avatar-06", "dl-avatar-07", "dl-avatar-08",
  "dl-avatar-09", "dl-avatar-10", "dl-avatar-11", "dl-avatar-12",
  "dl-avatar-13", "dl-avatar-14", "dl-avatar-15", "dl-avatar-16",
  "dl-avatar-17", "dl-avatar-18", "dl-avatar-19", "dl-avatar-20",
  "dl-avatar-21", "dl-avatar-22", "dl-avatar-23", "dl-avatar-24",
]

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
