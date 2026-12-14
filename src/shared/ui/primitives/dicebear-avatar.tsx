import * as React from "react"
import { cn } from "@/shared/lib/utils"
import { avatarUrlForSeed, poolSeedForId } from "@/shared/ui/dicebear-assets/index"

function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("")
}

/**
 * DiceBear Gaze 3D avatar from the self-hosted bounded collection.
 * Deterministic per seed (or per id hash); renders initials only if the
 * asset fails to load. Fixed-size container prevents layout shift.
 */
export function DicebearAvatar({
  seed,
  id,
  name,
  className,
  imgClassName,
}: {
  /** Pool seed (dl-avatar-NN). Takes precedence over id-derived seed. */
  seed?: string | null
  /** Stable record id used to derive the pool seed when seed is absent. */
  id?: string
  /** Display name for the initials fallback. */
  name?: string
  className?: string
  imgClassName?: string
}) {
  const [failed, setFailed] = React.useState(false)
  const resolvedSeed = seed ?? (id ? poolSeedForId(id) : "dl-avatar-01")
  const src = avatarUrlForSeed(resolvedSeed)
  const [prevSrc, setPrevSrc] = React.useState(src)
  if (src !== prevSrc) {
    // Reset the failure flag when the image source changes (render-adjust
    // pattern; an effect here would flash the previous failure state).
    setPrevSrc(src)
    setFailed(false)
  }

  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted select-none",
        className,
      )}
    >
      {failed ? (
        <span className="text-xs font-semibold text-text-muted">{initialsOf(name ?? "?")}</span>
      ) : (
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          onError={() => setFailed(true)}
          className={cn("h-full w-full object-cover", imgClassName)}
        />
      )}
    </span>
  )
}
