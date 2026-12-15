export {
  captureHandledError,
  captureTelemetry,
  captureTelemetryError,
  captureTestEvent,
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
