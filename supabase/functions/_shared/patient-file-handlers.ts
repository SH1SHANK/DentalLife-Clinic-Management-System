import {
  elapsedMs,
  getRequestId,
  json,
  logEvent,
  preflight,
  recordTelemetry,
  sanitizeErrorClass,
  serviceClient,
} from "./clinic-edge.ts";
import {
  createSupabaseCleanupStore,
  createSupabasePatientFileObjects,
  processDeletionJobs,
  reconcilePatientFiles,
} from "./patient-files.ts";
import {
  authenticateWorker,
  PATIENT_FILE_WORKER_CREDENTIALS,
  workerUnauthorizedResponse,
} from "./workers/auth.ts";

export async function cleanup(request: Request): Promise<Response> {
  const option = preflight(request);
  if (option) return option;
  const startedAt = performance.now();
  const requestId = getRequestId(request);
  if (request.method !== "POST") {
    return json(request, { error: "Method not allowed." }, 405, requestId);
  }
  if (!authenticateWorker(request, PATIENT_FILE_WORKER_CREDENTIALS)) {
    return workerUnauthorizedResponse(request, requestId);
  }

  const admin = serviceClient();
  try {
    const summary = await processDeletionJobs(
      createSupabaseCleanupStore(admin),
      createSupabasePatientFileObjects(admin),
    );
    const durationMs = elapsedMs(startedAt);
    if (summary.failed > 0 || summary.lease_lost > 0) {
      logEvent("warn", "patient_file_cleanup_complete", { duration_ms: durationMs, ...summary }, requestId);
      await recordTelemetry(admin, {
        component: "patient-file-cleanup",
        event: "patient_file_cleanup_complete",
        severity: "warn",
        requestId,
        outcome: "partial_failure",
        durationMs,
        metrics: { ...summary },
      });
    }
    return json(request, summary, 200, requestId);
  } catch (error) {
    const durationMs = elapsedMs(startedAt);
    const errorClass = sanitizeErrorClass(error);
    logEvent("error", "patient_file_cleanup_failed", {
      outcome: "failed",
      error_class: errorClass,
      duration_ms: durationMs,
    }, requestId);
    await recordTelemetry(admin, {
      component: "patient-file-cleanup",
      event: "patient_file_cleanup_failed",
      severity: "error",
      requestId,
      outcome: "failed",
      durationMs,
      errorClass,
    });
    return json(request, { error: "Cleanup failed." }, 500, requestId);
  }
}

function boundedInt(value: string | null, fallback: number, max: number): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.min(Math.floor(parsed), max);
}

export async function reconciliation(request: Request): Promise<Response> {
  const option = preflight(request);
  if (option) return option;
  const startedAt = performance.now();
  const requestId = getRequestId(request);
  if (request.method !== "POST") {
    return json(request, { error: "Method not allowed." }, 405, requestId);
  }
  if (!authenticateWorker(request, PATIENT_FILE_WORKER_CREDENTIALS)) {
    return workerUnauthorizedResponse(request, requestId);
  }

  const url = new URL(request.url);
  const apply = url.searchParams.get("apply") === "true";
  const graceMinutes = boundedInt(
    url.searchParams.get("grace_minutes"),
    4320,
    60 * 24 * 30,
  );
  const limit = boundedInt(url.searchParams.get("limit"), 50, 200);
  const admin = serviceClient();

  try {
    const report = await reconcilePatientFiles(
      createSupabaseCleanupStore(admin),
      createSupabasePatientFileObjects(admin),
      { apply, graceMinutes, limit },
    );
    const durationMs = elapsedMs(startedAt);
    const metrics = {
      dry_run: report.dry_run,
      bounded: report.bounded,
      expired_reservations: report.expired_reservations.found,
      orphaned_objects: report.orphaned_objects.found,
      missing_metadata_objects: report.missing_metadata_objects.found,
    };
    logEvent("info", "patient_file_reconciliation_complete", {
      outcome: "ok",
      duration_ms: durationMs,
      ...metrics,
    }, requestId);
    return json(request, report, 200, requestId);
  } catch (error) {
    const durationMs = elapsedMs(startedAt);
    const errorClass = sanitizeErrorClass(error);
    logEvent("error", "patient_file_reconciliation_failed", {
      outcome: "failed",
      error_class: errorClass,
      duration_ms: durationMs,
    }, requestId);
    await recordTelemetry(admin, {
      component: "patient-file-reconciliation",
      event: "patient_file_reconciliation_failed",
      severity: "error",
      requestId,
      outcome: "failed",
      durationMs,
      errorClass,
    });
    return json(request, { error: "Reconciliation failed." }, 500, requestId);
  }
}
