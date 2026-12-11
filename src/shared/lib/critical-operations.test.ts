import { afterEach, describe, expect, test, vi } from "vitest"

/**
 * Minimal BroadcastChannel bus so two "tabs" can coordinate in-process.
 * Each instance receives messages posted by every OTHER instance.
 */
class FakeBroadcastChannel {
  static instances = new Set<FakeBroadcastChannel>()
  onmessage: ((event: MessageEvent) => void) | null = null
  name: string
  constructor(name: string) {
    this.name = name
    FakeBroadcastChannel.instances.add(this)
  }
  postMessage(message: unknown) {
    for (const peer of FakeBroadcastChannel.instances) {
      if (peer === this || peer.name !== this.name) continue
      peer.onmessage?.({ data: message } as MessageEvent)
    }
  }
  close() {
    FakeBroadcastChannel.instances.delete(this)
  }
}

type CriticalOpsModule = typeof import("./critical-operations.ts")

async function loadModule(): Promise<CriticalOpsModule> {
  vi.resetModules()
  FakeBroadcastChannel.instances.clear()
  vi.stubGlobal("BroadcastChannel", FakeBroadcastChannel)
  return import("./critical-operations.ts")
}

describe("critical-operation registry", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    FakeBroadcastChannel.instances.clear()
  })

  test("tracks local operations by kind and ends them idempotently", async () => {
    const ops = await loadModule()
    const endForm = ops.beginCriticalOperation("unsaved-form")
    const endSave = ops.beginCriticalOperation("patient-save")
    let state = ops.getCriticalOperationState()
    expect(state.localCount).toBe(2)
    expect(state.localByKind).toEqual({ "unsaved-form": 1, "patient-save": 1 })

    const readiness = await ops.requestUpdateReadiness(50)
    expect(readiness.safe).toBe(false)
    expect(readiness.localCount).toBe(2)

    endForm()
    endForm() // idempotent
    endSave()
    state = ops.getCriticalOperationState()
    expect(state.localCount).toBe(0)

    const safe = await ops.requestUpdateReadiness(50)
    expect(safe.safe).toBe(true)
  })

  test("a busy peer tab blocks update readiness", async () => {
    const ops = await loadModule()
    ops.beginCriticalOperation("unsaved-form") // ensure channel exists? (local only)
    const peer = new FakeBroadcastChannel("dentallife-critical-ops-v1")
    peer.onmessage = (event) => {
      const data = event.data as { type?: string; requestId?: string }
      if (data.type === "readiness-request") {
        peer.postMessage({
          type: "readiness-response",
          clientId: "peer-tab-1",
          requestId: data.requestId,
          count: 1,
        })
      }
    }
    peer.postMessage({
      type: "heartbeat",
      clientId: "peer-tab-1",
      count: 1,
      byKind: { "clinical-file-upload": 1 },
    })

    const readiness = await ops.requestUpdateReadiness(400)
    // Local tab is also busy here; clear it by checking peer fields:
    expect(readiness.peerBusy).toBe(1)
    expect(readiness.peersResponded).toBe(1)
    expect(readiness.safe).toBe(false)
    const state = ops.getCriticalOperationState()
    expect(state.peerCount).toBe(1)
    expect(state.knownPeers).toBe(1)
  })

  test("a known peer that never answers is NOT safe", async () => {
    const ops = await loadModule()
    // Subscribe first so the module channel exists to receive heartbeats.
    const unsubscribe = ops.subscribeCriticalOperations(() => {})
    const peer = new FakeBroadcastChannel("dentallife-critical-ops-v1")
    peer.postMessage({
      type: "heartbeat",
      clientId: "ghost-tab",
      count: 0,
      byKind: {},
    })
    const readiness = await ops.requestUpdateReadiness(250)
    unsubscribe()
    expect(readiness.peersSilent).toBe(1)
    expect(readiness.safe).toBe(false)
  })

  test("an abandoned peer expires and stops blocking updates", async () => {
    vi.useFakeTimers()
    try {
      const ops = await loadModule()
      const unsubscribe = ops.subscribeCriticalOperations(() => {})
      const peer = new FakeBroadcastChannel("dentallife-critical-ops-v1")
      peer.postMessage({ type: "heartbeat", clientId: "closed-tab", count: 2, byKind: {} })
      expect(ops.getCriticalOperationState().knownPeers).toBe(1)
      // No further heartbeats: peer expires after the silence window, so a
      // closed/suspended client cannot permanently block updates. (An
      // *active* peer that misses a readiness request still blocks — see
      // the silent-peer test above.)
      await vi.advanceTimersByTimeAsync(7000)
      expect(ops.getCriticalOperationState().knownPeers).toBe(0)
      unsubscribe()
    } finally {
      vi.useRealTimers()
    }
  })
})
