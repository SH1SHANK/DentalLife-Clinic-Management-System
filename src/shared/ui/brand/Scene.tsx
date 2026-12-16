import { useId } from "react"
import { art } from "./art.ts"

import { palette, type Variant, type Theme, type Overshoot } from "./identity.ts"
import { duration } from "./identity.ts"
const unit = (t: number, a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)))
function ease(t: number, a: number, b: number) {
  const u = unit(t, a, b)
  return u * u * (3 - 2 * u)
}
// A single velocity envelope links each letter's rise, crest and recovery.
// Cosine lobes share zero velocity at the turning points.
function letter(dt: number, x: number, y: number, peak: Overshoot) {
  if (dt >= 450) return undefined
  const crest = peak / 100
  const phase = unit(dt, 0, 450)
  const cosine = (a: number, b: number) => (1 - Math.cos(Math.PI * unit(dt, a, b))) / 2
  const rise = Math.sin((unit(dt, 0, 207) * Math.PI) / 2)
  const dy = 206 * (0.4 - (0.4 + crest) * rise + (crest + 0.03) * cosine(207, 344) - 0.03 * cosine(344, 450))
  const scale = 0.6 + 0.4 * Math.sin((unit(dt, 0, 240) * Math.PI) / 2)
  const envelope = Math.sin(Math.PI * phase) ** 2
  const stretch = 0.039 * Math.sin(2 * Math.PI * phase) * envelope
  const lean = 1.55 * Math.sin(2 * Math.PI * phase) * envelope
  return `translate(${x} ${y + dy}) skewX(${lean}) scale(${scale * (1 - 0.025 * envelope)} ${scale * (1 + stretch)}) translate(${-x} ${-y})`
}
function drop(t: number) {
  if (t < 2520) return -82 * Math.cos((unit(t, 2400, 2520) * Math.PI) / 2)
  if (t < 2626) return -12 * Math.sin(Math.PI * unit(t, 2520, 2626))
  return -3.6 * Math.sin(Math.PI * unit(t, 2626, 2700)) ** 2
}
// Integrate constant acceleration at each end and cruise through the
// middle. The crest covers less distance per frame than a cubic ease.
function cruise(t: number) {
  const ramp = 0.17
  const u = Math.max(0, Math.min(1, t))
  if (u < ramp) return (u * u) / (2 * ramp * (1 - ramp))
  if (u > 1 - ramp) return 1 - (1 - u) ** 2 / (2 * ramp * (1 - ramp))
  return (u - ramp / 2) / (1 - ramp)
}
// Successively nested white masks integrate an 11 ms exposure. Only
// the moving edge is softened. The artwork behind it remains sharp.
const shutter = [5.5, 2.75, 0, -2.75, -5.5]
// Polar samples of the two outer contours, spaced ten degrees apart.
// A curved cut across the band leaves a sharp tip and a broad trailing edge.
const radii = [
  [
    239, 239, 240, 240, 241, 240, 239, 236, 234, 233, 232, 232, 232, 232, 234, 234, 234, 235, 235, 236, 237,
    238, 239, 239, 239, 238, 237, 236, 235, 234, 234, 233, 233, 233, 234, 234,
  ],
  [
    188, 189, 191, 193, 196, 198, 201, 203, 206, 210, 213, 215, 216, 216, 214, 212, 209, 205, 201, 197, 196,
    196, 200, 205, 210, 212,
  ],
]
const inner = [
  [
    238, 235, 232, 228, 221, 214, 205, 194, 185, 176, 170, 168, 167, 167, 167, 167, 166, 166, 168, 168, 170,
    172, 175, 177, 180, 182, 187, 196, 205, 211, 216, 220, 224, 228, 231, 233,
  ],
  [
    186, 180, 174, 170, 166, 163, 158, 155, 152, 150, 148, 148, 148, 148, 150, 152, 155, 159, 162, 167, 171,
    177, 184, 194, 205, 212,
  ],
]
function sweep(blue: boolean, u: number) {
  const samples = radii[+blue],
    sign = blue ? 1 : -1,
    start = blue ? 207 : -40
  const extent = blue ? 250 : 348,
    taper = 78
  const distance = (extent + taper) * u,
    tip = Math.min(extent, distance)
  const point = (deg: number, r: number) => {
    const a = ((start + sign * deg) * Math.PI) / 180
    return (404 + r * Math.cos(a)).toFixed(2) + " " + (386 + r * Math.sin(a)).toFixed(2)
  }
  const points = ["404 386"]
  for (let d = 0; d < tip; d += 15) points.push(point(d, 270))
  points.push(point(tip, 270))
  for (let i = 0; i <= 32; i++) {
    const d = Math.max(0, tip - (i * taper) / 32)
    const x = Math.max(0, (d - (blue ? 3 : 0)) / 10),
      j = Math.floor(x)
    const at = (values: number[]) => values[j] + ((values[j + 1] ?? values[j]) - values[j]) * (x - j)
    const radius = at(samples) + 1.5
    const depth = radius - at(inner[+blue]) + 1.6
    points.push(point(d, radius - depth * ease(distance - d, 0, taper)))
    if (!d) break
  }
  return "M" + points.join("L") + "Z"
}
// The exposed inner edge is a pair of continuous cubics subdivided
// by de Casteljau. Restore the original joins under the passing blue.
const joins = [
  {
    pattern: /C436.1.*?309C226.3/,
    next: "C226.3",
    open: [
      433.85, 160.07, 383.3, 174.07, 340.55, 204.93, 334.33, 209.41, 328.28, 214.26, 322.41, 219.43, 311.41,
      229.12, 301.07, 239.96, 291.53, 251.74, 277.54, 269.02, 265.28, 288.32, 255.2, 309,
    ],
    closed: [
      436.1, 160.6, 378.7, 171.4, 335, 201, 330.3, 204.2, 322.2, 209.4, 317, 212.5, 335, 217, 324, 233, 304.3,
      248.1, 286.2, 261.6, 266.4, 286.2, 255.2, 309,
    ],
  },
  {
    pattern: /C470 556.*?496.6C626.5/,
    next: "C626.5",
    open: [
      466.77, 556.63, 476.33, 554.25, 485.88, 551.61, 489.98, 550.47, 494.08, 549.29, 498.16, 548.04, 500.42,
      547.35, 502.68, 546.63, 504.94, 545.89, 534.24, 536.25, 562.27, 522.4, 583.2, 496.6,
    ],
    closed: [
      470, 556, 478, 553, 485, 555, 489, 557.2, 493, 559.4, 497, 561.6, 499, 560.7, 502, 559.4, 504, 558.5,
      537.4, 541.9, 561.8, 523, 583.2, 496.6,
    ],
  },
]
function crescent(b: number) {
  let path: string = art.pink
  joins.forEach(({ pattern, next, open, closed }, i) => {
    const u = i ? ease(b, 0.79, 0.95) : ease(b, 0.18, 0.32)
    path = path.replace(pattern, "C" + open.map((x, j) => x + u * (closed[j] - x)).join(" ") + next)
  })
  return path
}
function travel(ms: number, a: number, b: number) {
  const u = unit(ms, a, b)
  return 0.24 * u + 0.76 * cruise(u)
}
const strokes = [
  [
    "tooth",
    850,
    1330,
    20,
    "M425 319C382 296 328 261 319 311C312 350 351 375 342 420C333 467 351 506 363 503C378 502 378 434 403 433C429 432 430 503 445 503C460 503 477 466 467 419C455 364 499 350 491 310C486 277 451 272 394 294",
  ],
  ["leftEye", 1300, 1390, 12, "M360 345Q378 319 396 342"],
  ["rightEye", 1320, 1410, 12, "M411 342Q429 320 446 344"],
  [
    "smile",
    1380,
    1530,
    10,
    "M355 358C383 363 427 361 448 357C463 355 444 396 403 395C362 395 344 354 358 358",
  ],
  ["braces", 1480, 1600, 17, "M350 373Q401 377 453 373"],
] as const
const letters = [
  ["dental677", 767.5, 454],
  ["dental864", 941, 455],
  ["dental1027", 1097.5, 452],
  ["dental1173", 1226, 455],
  ["dental1283", 1353.5, 456],
  ["dental1441", 1465, 453],
  ["life1510", 1571, 453],
  ["life1642", 1665.5, 454],
  ["life1700", 1756.5, 454],
  ["life1803", 1884.5, 459],
] as const
export interface SceneProps {
  ms: number
  variant?: Variant
  theme?: Theme
  compact?: boolean
  emblem?: boolean
  decorative?: boolean
  overshoot?: Overshoot
}
export function Scene({
  ms,
  variant = "hero",
  theme = "light",
  compact = false,
  emblem = false,
  decorative = false,
  overshoot = 12,
}: SceneProps) {
  const id = "dl" + useId().replace(/[^a-zA-Z0-9_-]/g, "")
  const url = (k: string) => "url(#" + id + k + ")"
  const c = palette[theme],
    hero = variant === "hero",
    startup = variant === "startup"
  const t = hero ? ms : duration.hero
  const arc = (isBlue: boolean, offset = 0) => {
    if (!hero && !startup) return 1
    const time = ms + offset
    if (isBlue) return startup ? travel(time, 85, 400) : travel(time, 350, 950)
    return 0.113 + 0.887 * (startup ? travel(time, 0, 335) : travel(time, 0, 650))
  }
  const pink = arc(false),
    blue = arc(true)
  const dot = drop(t)
  const face = (dt: number, a: number, b: number) => {
    const u = unit(dt, a, b)
    return u * 0.62 + cruise(u) * 0.38
  }
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      role={decorative ? undefined : "img"}
      aria-hidden={decorative || undefined}
      aria-label={
        decorative ? undefined : emblem || compact ? "DentalLife" : "DentalLife Clinic Management System"
      }
      viewBox={emblem ? "154 136 500 500" : compact ? "146 122 1844 528" : "0 0 2172 724"}
      fillRule="evenodd"
      style={{
        display: "block",
        width: "100%",
        height: "auto",
        opacity: variant === "reduced" ? unit(ms, 0, 150) : 1,
      }}
    >
      <defs>
        {(["pink", "blue"] as const).map((k) => (
          <linearGradient id={id + k} key={k} x2="0" y2="1">
            {c[k].map((v, i) => (
              <stop key={i} offset={(k === "pink" ? [0, 0.55, 1] : [0.12, 0.7, 1])[i]} stopColor={v} />
            ))}
          </linearGradient>
        ))}
        {[pink, blue].map(
          (progress, i) =>
            progress > 0 &&
            progress < 1 && (
              <mask
                key={i}
                id={id + "arc" + i}
                maskUnits="userSpaceOnUse"
                x="135"
                y="120"
                width="535"
                height="535"
              >
                {shutter.map((offset, j) => (
                  <path
                    key={j}
                    fill="white"
                    opacity={1 / (shutter.length - j)}
                    d={sweep(!!i, arc(!!i, offset))}
                  />
                ))}
              </mask>
            ),
        )}
        {strokes.map(
          ([k, a, b, w, d]) =>
            t > a &&
            t < b && (
              <mask key={k} id={id + k} maskUnits="userSpaceOnUse" x="290" y="250" width="230" height="280">
                {shutter.map((offset, j) => (
                  <path
                    key={j}
                    d={d}
                    pathLength="1"
                    strokeDasharray={face(t + offset, a, b) + " 2"}
                    strokeWidth={w}
                    stroke="white"
                    opacity={1 / (shutter.length - j)}
                    fill="none"
                    strokeLinecap="round"
                  />
                ))}
              </mask>
            ),
        )}
      </defs>
      <path d={art.paper} fill={c.paper} opacity={startup ? ease(ms, 120, 400) : ease(t, 350, 900)} />
      {pink > 0 && (
        <path
          d={blue === 1 ? art.pink : crescent(blue)}
          fill={url("pink")}
          transform={pink < 1 ? `rotate(${21 * (1 - pink) ** 2} 404 386)` : undefined}
          mask={pink === 1 ? undefined : url("arc0")}
        />
      )}
      {blue > 0 && (
        <path
          d={art.blue}
          fill={url("blue")}
          transform={blue < 1 ? `rotate(${-14 * (1 - blue) ** 2} 404 386)` : undefined}
          mask={blue === 1 ? undefined : url("arc1")}
        />
      )}
      <g fill={c.tooth} opacity={startup ? ease(ms, 200, 500) : 1}>
        {strokes.map(([k, a, b]) => t > a && <path key={k} d={art[k]} mask={t >= b ? undefined : url(k)} />)}
      </g>
      {!emblem && (
        <g opacity={startup ? ease(ms, 300, 700) : 1}>
          {letters.map(([k, x, y], i) => {
            const dt = t - 1450 - i * 70
            if (dt <= 0) return null
            return (
              <path
                key={k}
                d={art[k]}
                fill={i < 6 ? c.dental : c.life}
                opacity={ease(dt, 0, 120)}
                transform={letter(dt, x, y, overshoot)}
              />
            )
          })}
          {t >= 2400 && (
            <path
              d={art.life1640}
              fill={c.life}
              opacity={ease(t, 2400, 2450)}
              transform={dot ? `translate(0 ${dot})` : undefined}
            />
          )}
          {!compact && (
            <path data-tagline="" d={art.subtitle} fill={c.subtitle} opacity={ease(t, 2300, 2700)} />
          )}
        </g>
      )}
    </svg>
  )
}
