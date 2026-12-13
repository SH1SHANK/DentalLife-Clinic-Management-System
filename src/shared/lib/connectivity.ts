import * as React from "react"

/**
 * Application-level connectivity model (Phase 11.7 §7).
 *
 * `navigator.onLine` is treated as a hint, never proof of backend reachability:
 * actual request outcomes (reported from the query/mutation caches and from
 * long-running transfers) adjust the state between `degraded` (some failures,
 * last good data may still be shown) and `backend-unavailable` (repeated
 * failures with a positive browser-online signal).
 *
 * No polling: state derives from browser events and real request outcomes.
 * Transitions are coalesced — subscribers see state changes, not per-request
 * events, so a flapping network cannot storm notifications.
 */

export type ConnectivityState =
  | "online"
  | "reconnecting"
  | "degraded"
  | "backend-unavailable"
  | "offline"
  | "auth-expired"

type Listener = (state: ConnectivityState) => void

const listeners = new Set<Listener>()
let state: ConnectivityState =
  typeof navigator !== "undefined" && navigator.onLine === false
    ? "offline"
    : "online"
let consecutiveFailures = 0
let reconnectTimer: number | undefined
let initialized = false

function emit() {
  for (const listener of listeners) listener(state)
}

function setState(next: ConnectivityState) {
  if (next === state) return
  state = next
  emit()
}

function browserOnline(): boolean {
  return typeof navigator === "undefined" || navigator.onLine
}

function settleAfterReconnect() {
  window.clearTimeout(reconnectTimer)
  reconnectTimer = window.setTimeout(() => {
    if (state === "reconnecting") {
      consecutiveFailures = 0
      setState(browserOnline() ? "online" : "offline")
    }
  }, 1500)
}

function ensureInitialized() {
  if (initialized || typeof window === "undefined") return
  initialized = true
  window.addEventListener("online", () => {
    consecutiveFailures = 0
    setState("reconnecting")
    settleAfterReconnect()
  })
  window.addEventListener("offline", () => {
    window.clearTimeout(reconnectTimer)
    setState("offline")
  })
}

export function subscribeConnectivity(listener: Listener): () => void {
  ensureInitialized()
  listeners.add(listener)
  listener(state)
  return () => {
    listeners.delete(listener)
  }
}

export function getConnectivityState(): ConnectivityState {
  return state
}

export function useConnectivityState(): ConnectivityState {
  return React.useSyncExternalStore(
    subscribeConnectivity,
    getConnectivityState,
    () => "online" as ConnectivityState,
  )
}

/**
 * Feed real request outcomes in. Call from query/mutation cache callbacks.
 * Transient single failures degrade; repeated failures while the browser
 * claims to be online mean the backend path is unavailable.
 */
export function reportRequestOutcome(
  outcome: "success" | "network-failure" | "auth-expired",
): void {
  ensureInitialized()
  if (outcome === "success") {
    consecutiveFailures = 0
    if (state === "degraded" || state === "backend-unavailable") {
      setState("reconnecting")
      settleAfterReconnect()
    } else if (state === "reconnecting") {
      window.clearTimeout(reconnectTimer)
      consecutiveFailures = 0
      setState("online")
    }
    return
  }
  if (outcome === "auth-expired") {
    if (state !== "offline") setState("auth-expired")
    return
  }
  // network-failure
  if (!browserOnline()) {
    setState("offline")
    return
  }
  consecutiveFailures += 1
  window.clearTimeout(reconnectTimer)
  setState(consecutiveFailures >= 2 ? "backend-unavailable" : "degraded")
}

/** Reset after an auth identity change so a prior account cannot paint the UI. */
export function resetConnectivity(): void {
  consecutiveFailures = 0
  window.clearTimeout(reconnectTimer)
  setState(browserOnline() ? "online" : "offline")
}
