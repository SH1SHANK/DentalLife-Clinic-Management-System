# ADR-0004: Static-shell-only PWA with prompt updates and a precache budget

## Status
Accepted (inferred from implementation; written 2026-12-15)

## Context
Offline shell availability is useful; caching clinical responses in the
browser is not. Uncontrolled SW updates can also strand users mid-task
on a mixed version (observed live: chunk-hash skew across rapid
deploys).

## Decision
`vite-plugin-pwa` injectManifest with a hand-audited worker
(`src/sw.ts`): precache only hashed JS/CSS, fonts, icons, and the shell
document; **no runtime caching routes** (API/Auth/storage always hit
the network). Updates use the `prompt` lifecycle (in-app prompt →
SKIP_WAITING → reload-on-control, guarded once per tab). The precache
budget (3072 KiB) is enforced at build time; online-only heavy chunks
(JSZip, zxcvbn dictionaries) are excluded by `globIgnores`. Navigation
falls back to network on a precache miss so storage eviction degrades
to online-only instead of `ERR_FAILED`.

## Tradeoffs
- Offline capability is shell-only by design; mutations need network.
- Prompt updates mean users may run yesterday's build until they accept.

## Consequences
Vendor chunks are stabilized by name so app-only deploys download little.
Any future runtime-caching proposal is a security review, not a tweak.

## Revisit if
The clinic needs true offline charting (requires an encrypted local
data design, not a cache rule change).
