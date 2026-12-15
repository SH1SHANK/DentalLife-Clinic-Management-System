export {
  captureHandledError,
  captureTelemetry,
  captureTelemetryError,
  captureTestEvent,
  displayPostHogSurvey,
  getTelemetryStatus,
  initTelemetry,
  isTelemetryFlagEnabled,
  resetTelemetryIdentity,
  sanitizeTelemetryError,
  type TelemetryErrorExtra,
  type TelemetryErrorSource,
  type TelemetryFlagKey,
} from "./client.ts"
export type {
  FoundationSyntheticCheckProps,
  TelemetryEventMap,
  TelemetryEventName,
} from "./events.ts"
