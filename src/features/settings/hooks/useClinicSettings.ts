import * as React from "react"
import { useQuery } from "@tanstack/react-query"
import { useAuth } from "@/features/auth"
import { ANONYMOUS_IDENTITY } from "@/shared/lib/query-identity"
import { isSupabaseConfigured } from "@/shared/config/env"
import {
  DEFAULT_CLINIC_SETTINGS,
  loadClinicSettings,
  type ClinicSettings,
} from "../api/clinic-settings"
import { settingsKeys, settingsPolicy } from "../api/query-keys"

/**
 * Shared clinic settings for booking validation, calendar hours and the
 * Today briefing. Falls back to the deployment defaults until (or unless)
 * the settings row loads, so surfaces never block on configuration.
 */
export function useClinicSettings(): {
  settings: ClinicSettings
  isLoading: boolean
  error: boolean
} {
  const { state: authState } = useAuth()
  const identity = React.useMemo(
    () =>
      authState.status === "ready"
        ? { userId: authState.userId, role: authState.access.role }
        : ANONYMOUS_IDENTITY,
    [authState],
  )
  const query = useQuery({
    queryKey: settingsKeys.clinic(identity),
    queryFn: () => {
      if (!isSupabaseConfigured) throw new Error("Supabase is not configured.")
      return loadClinicSettings()
    },
    enabled: authState.status === "ready",
    ...settingsPolicy,
  })
  return {
    settings: query.data ?? DEFAULT_CLINIC_SETTINGS,
    isLoading: authState.status === "ready" && query.isPending,
    error: query.isError,
  }
}
