import * as React from "react"

/**
 * Central critical-operation registry (Phase 11.7 §1).
 *
 * Replaces the Phase 11.6 `body[data-clinical-dirty]` attribute. Any work
 * that must not be interrupted by a service-worker update registers here:
 * unsaved forms, pending clinical/appointment mutations, file uploads,
 * administrative operations and uncertain outcomes awaiting reconciliation.
 *
 * Coordination across tabs/instances uses BroadcastChannel with heartbeats
 * that carry ONLY an operation count per kind — never clinical payloads.
 * Readiness protocol: the requesting tab snapshots known peers, asks each
 * live peer to report, and treats a known peer that does not answer as
 * NOT safe (a missing response never means safe). Peers expire from the
 * registry only after silence longer than the heartbeat window, which is
 * how closed tabs are eventually forgotten.
 */

export type CriticalOperationKind =
  | "unsaved-form"
  | "patient-save"
  | "appointment-save"
  | "appointment-status"
  | "clinical-file-upload"
  | "admin-operation"
  | "uncertain-mutation"
  | "profile-save"

interface CriticalOperation {
  id: string
  kind: CriticalOperationKind
  startedAt: number
}

export interface CriticalOperationState {
  localCount: number
  localByKind: Partial<Record<CriticalOperationKind, number>>
  peerCount: number
  peerByKind: Partial<Record<CriticalOperationKind, number>>
  knownPeers: number
  oldestLocalStartedAt: number | null
}

type Listener = (state: CriticalOperationState) => void

const CHANNEL_NAME = "dentallife-critical-ops-v1"
const HEARTBEAT_MS = 2000
const PEER_EXPIRY_MS = 6000
const CLIENT_ID =
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `client-${Math.random().toString(36).slice(2)}`

const operations = new Map<string, CriticalOperation>()
const peers = new Map<
  string,
  { count: number; byKind: Partial<Record<CriticalOperationKind, number>>; lastSeen: number }
>()
const listeners = new Set<Listener>()
// Last computed snapshot and last snapshot actually notified: heartbeat
// emits whose fields are unchanged reuse the cached snapshot identity so
// subscribers (React state) bail out instead of re-rendering at 0.5 Hz.
let lastSnapshot: CriticalOperationState | null = null
let lastEmitted: CriticalOperationState | null = null
let channel: BroadcastChannel | null = null
let readinessWaiters: {
  requestId: string
  responded: Set<string>
  busy: Set<string>
  resolve: (result: ReadinessResult) => void
  timer: number
} | null = null

export interface ReadinessResult {
  safe: boolean
  localCount: number
  peerBusy: number
  peersResponded: number
  peersSilent: number
}

function byKind(): Partial<Record<CriticalOperationKind, number>> {
  const counts: Partial<Record<CriticalOperationKind, number>> = {}
  for (const op of operations.values()) {
    counts[op.kind] = (counts[op.kind] ?? 0) + 1
  }
  return counts
}

function prunePeers() {
  const now = Date.now()
  let changed = false
  for (const [id, peer] of peers) {
    if (now - peer.lastSeen > PEER_EXPIRY_MS) {
      peers.delete(id)
      changed = true
    }
  }
  return changed
}

function sameByKind(
  a: Partial<Record<CriticalOperationKind, number>>,
  b: Partial<Record<CriticalOperationKind, number>>,
): boolean {
  const kinds = Object.keys(a) as CriticalOperationKind[]
  if (kinds.length !== Object.keys(b).length) return false
  return kinds.every((kind) => a[kind] === b[kind])
}

export function getCriticalOperationState(): CriticalOperationState {
  prunePeers()
  let peerCount = 0
  const peerByKind: Partial<Record<CriticalOperationKind, number>> = {}
  for (const peer of peers.values()) {
    peerCount += peer.count
    for (const [kind, n] of Object.entries(peer.byKind)) {
      const k = kind as CriticalOperationKind
      peerByKind[k] = (peerByKind[k] ?? 0) + (n ?? 0)
    }
  }
  let oldest: number | null = null
  for (const op of operations.values()) {
    oldest = oldest === null ? op.startedAt : Math.min(oldest, op.startedAt)
  }
  const candidate: CriticalOperationState = {
    localCount: operations.size,
    localByKind: byKind(),
    peerCount,
    peerByKind,
    knownPeers: peers.size,
    oldestLocalStartedAt: oldest,
  }
  if (
    lastSnapshot &&
    lastSnapshot.localCount === candidate.localCount &&
    lastSnapshot.peerCount === candidate.peerCount &&
    lastSnapshot.knownPeers === candidate.knownPeers &&
    lastSnapshot.oldestLocalStartedAt === candidate.oldestLocalStartedAt &&
    sameByKind(lastSnapshot.localByKind, candidate.localByKind) &&
    sameByKind(lastSnapshot.peerByKind, candidate.peerByKind)
  ) {
    return lastSnapshot
  }
  lastSnapshot = candidate
  return candidate
}

function emit() {
  const snapshot = getCriticalOperationState()
  if (snapshot === lastEmitted) return
  lastEmitted = snapshot
  for (const listener of listeners) listener(snapshot)
}

function broadcast(message: Record<string, unknown>) {
  try {
    channel?.postMessage(message)
  } catch {
    // BroadcastChannel unavailable/blocked: local registry still works.
  }
}

function heartbeat() {
  broadcast({
    type: "heartbeat",
    clientId: CLIENT_ID,
    count: operations.size,
    byKind: byKind(),
  })
}

function ensureChannel() {
  if (channel || typeof BroadcastChannel === "undefined") return
  try {
    channel = new BroadcastChannel(CHANNEL_NAME)
  } catch {
    channel = null
    return
  }
  channel.onmessage = (event: MessageEvent) => {
    const data = event.data as Record<string, unknown> | undefined
    if (!data || typeof data !== "object") return
    if (data.clientId === CLIENT_ID) return
    if (data.type === "heartbeat" && typeof data.clientId === "string") {
      peers.set(data.clientId, {
        count: typeof data.count === "number" ? data.count : 0,
        byKind: (data.byKind as Partial<Record<CriticalOperationKind, number>>) ?? {},
        lastSeen: Date.now(),
      })
      emit()
    }
    if (data.type === "readiness-request" && typeof data.requestId === "string") {
      broadcast({
        type: "readiness-response",
        clientId: CLIENT_ID,
        requestId: data.requestId,
        count: operations.size,
      })
    }
    if (
      data.type === "readiness-response" &&
      readinessWaiterMatches(data.requestId) &&
      typeof data.clientId === "string"
    ) {
      readinessWaiters!.responded.add(data.clientId)
      if (typeof data.count === "number" && data.count > 0) {
        readinessWaiters!.busy.add(data.clientId)
      }
    }
  }
  heartbeat()
  window.setInterval(() => {
    heartbeat()
    if (prunePeers()) emit()
  }, HEARTBEAT_MS)
}

function readinessWaiterMatches(requestId: unknown): boolean {
  return Boolean(
    readinessWaiters && typeof requestId === "string" && readinessWaiters.requestId === requestId,
  )
}

export function subscribeCriticalOperations(listener: Listener): () => void {
  ensureChannel()
  listeners.add(listener)
  listener(getCriticalOperationState())
  return () => {
    listeners.delete(listener)
  }
}

const EMPTY_STATE: CriticalOperationState = {
  localCount: 0,
  localByKind: {},
  peerCount: 0,
  peerByKind: {},
  knownPeers: 0,
  oldestLocalStartedAt: null,
}

export function useCriticalOperationState(): CriticalOperationState {
  const [state, setState] = React.useState<CriticalOperationState>(EMPTY_STATE)
  React.useEffect(() => subscribeCriticalOperations(setState), [])
  return state
}

/** Registers one critical operation in this tab; returns its end function. */
export function beginCriticalOperation(kind: CriticalOperationKind): () => void {
  ensureChannel()
  const id = `${CLIENT_ID}:${crypto.randomUUID()}`
  operations.set(id, { id, kind, startedAt: Date.now() })
  heartbeat()
  emit()
  let ended = false
  return () => {
    if (ended) return
    ended = true
    operations.delete(id)
    heartbeat()
    emit()
  }
}

/** Convenience wrapper for promise-based work. */
export async function trackCriticalOperation<T>(
  kind: CriticalOperationKind,
  work: () => Promise<T>,
): Promise<T> {
  const end = beginCriticalOperation(kind)
  try {
    return await work()
  } finally {
    end()
  }
}

/**
 * Asks every known peer whether it currently holds critical operations.
 * Safe only when this tab is idle, every known peer answered idle, and no
 * known peer stayed silent. A single-window session (no peers known and
 * none answering) is safe by definition of the protocol.
 */
export function requestUpdateReadiness(timeoutMs = 1500): Promise<ReadinessResult> {
  ensureChannel()
  prunePeers()
  const knownPeerIds = new Set(peers.keys())
  const requestId = crypto.randomUUID()
  return new Promise((resolve) => {
    const finish = () => {
      if (!readinessWaiters || readinessWaiters.requestId !== requestId) return
      const waiter = readinessWaiters
      readinessWaiters = null
      window.clearTimeout(waiter.timer)
      const silent = [...knownPeerIds].filter((id) => !waiter.responded.has(id)).length
      resolve({
        safe:
          operations.size === 0 && waiter.busy.size === 0 && silent === 0,
        localCount: operations.size,
        peerBusy: waiter.busy.size,
        peersResponded: waiter.responded.size,
        peersSilent: silent,
      })
    }
    const timer = window.setTimeout(finish, timeoutMs)
    readinessWaiters = {
      requestId,
      responded: new Set(),
      busy: new Set(),
      resolve,
      timer,
    }
    broadcast({ type: "readiness-request", clientId: CLIENT_ID, requestId })
    if (knownPeerIds.size === 0 && !channel) finish()
  })
}

export function _resetCriticalOperationsForTests(): void {
  operations.clear()
  peers.clear()
  if (readinessWaiters) {
    window.clearTimeout(readinessWaiters.timer)
    readinessWaiters = null
  }
  emit()
}
