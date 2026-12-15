export {
  captureHandledError,
  captureTelemetry,
  captureTelemetryError,
  captureTestEvent,
  durationBucket,
  logTelemetry,
  displayPostHogSurvey,
  getTelemetryStatus,
  initTelemetry,
  isTelemetryFlagEnabled,
  resetTelemetryIdentity,
  sanitizeTelemetryError,
  type TelemetryErrorExtra,
  type TelemetryLogExtra,
  type TelemetryLogLevel,
  type TelemetryErrorSource,
  type TelemetryFlagKey,
} from "./client.ts"
export type {
  FoundationSyntheticCheckProps,
  TelemetryEventMap,
  TelemetryEventName,
} from "./events.ts"
