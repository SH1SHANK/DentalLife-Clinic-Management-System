import { useConnectivityState } from "@/shared/lib/connectivity"

/**
 * Boolean convenience over the Phase 11.7 connectivity model: "online" means
 * the browser reports connectivity and the backend path has not been proven
 * unavailable by real request outcomes. Prefer useConnectivityState for
 * richer states; this remains for the patient-form offline alert.
 */
export function useNetworkStatus(): boolean {
  const connectivity = useConnectivityState()
  return connectivity !== "offline" && connectivity !== "backend-unavailable"
}
