import {
  authErrorResponse,
  ClinicAuthError,
  elapsedMs,
  getRequestId,
  json,
  logEvent,
  preflight,
  recordTelemetry,
  requireClinicAdmin,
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

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
    const severity = summary.failed > 0 || summary.lease_lost > 0 ? "warn" : "info";
    logEvent(severity, "patient_file_cleanup_complete", {
      outcome: "ok",
      duration_ms: durationMs,
      ...summary,
    }, requestId);
    await recordTelemetry(admin, {
      component: "patient-file-cleanup",
      event: "patient_file_cleanup_complete",
      severity,
      requestId,
      outcome: "ok",
      durationMs,
      metrics: { ...summary },
    });
    return json(request, summary, 200, requestId);
  } catch (error) {
    const durationMs = elapsedMs(startedAt);
    const errorClass = sanitizeErrorClass(error);
    logEvent("error", "patient_file_cleanup_failed", {
      outcome: "failed",
      error_class: errorClass,
      duration_ms: durationMs,
      reason: error instanceof Error ? error.message : "unknown",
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
    await recordTelemetry(admin, {
      component: "patient-file-reconciliation",
      event: "patient_file_reconciliation_complete",
      severity: "info",
      requestId,
      outcome: "ok",
      durationMs,
      metrics,
    });
    return json(request, report, 200, requestId);
  } catch (error) {
    const durationMs = elapsedMs(startedAt);
    const errorClass = sanitizeErrorClass(error);
    logEvent("error", "patient_file_reconciliation_failed", {
      outcome: "failed",
      error_class: errorClass,
      duration_ms: durationMs,
      reason: error instanceof Error ? error.message : "unknown",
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

export async function retryDeletion(request: Request): Promise<Response> {
  const option = preflight(request);
  if (option) return option;
  const startedAt = performance.now();
  const requestId = getRequestId(request);
  if (request.method !== "POST") {
    return json(request, { error: "Method not allowed." }, 405, requestId);
  }

  try {
    const { user, admin } = await requireClinicAdmin(request);
    const body = await request.json().catch(() => null) as {
      job_id?: string;
    } | null;

    if (!body?.job_id || !UUID_RE.test(body.job_id)) {
      return json(request, { error: "A valid job ID is required." }, 400, requestId);
    }

    const { data, error } = await admin.rpc("retry_patient_file_deletion", {
      p_job_id: body.job_id,
      p_actor_id: user.id,
    });
    if (error) {
      if (error.code === "PT403" || error.code === "42501") {
        return json(
          request,
          { error: error.message || "Administrator access required." },
          403,
          requestId,
        );
      }
      throw error;
    }

    if (!data) {
      return json(request, { error: "Job not found or not in failed state." }, 404, requestId);
    }

    logEvent("info", "patient_file_deletion_retried", {
      outcome: "ok",
      duration_ms: elapsedMs(startedAt),
      job_id: body.job_id,
      actor_id: user.id,
    }, requestId);
    return json(request, { retried: true }, 200, requestId);
  } catch (error) {
    if (error instanceof Response) return error;
    if (error instanceof ClinicAuthError) {
      return authErrorResponse(request, error, "Retry failed.", requestId);
    }
    logEvent("error", "patient_file_deletion_retry_failed", {
      outcome: "failed",
      error_class: sanitizeErrorClass(error),
      duration_ms: elapsedMs(startedAt),
      reason: error instanceof Error ? error.message : "unknown",
    }, requestId);
    return json(request, { error: "Retry failed." }, 500, requestId);
  }
}

export async function operationalDiagnostics(request: Request): Promise<Response> {
  const option = preflight(request);
  if (option) return option;
  const startedAt = performance.now();
  const requestId = getRequestId(request);
  if (request.method !== "GET") {
    return json(request, { error: "Method not allowed." }, 405, requestId);
  }

  try {
    const { user, admin } = await requireClinicAdmin(request);
    const { data, error } = await admin.rpc("get_operational_diagnostics", {
      p_actor_id: user.id,
    });
    if (error) {
      if (error.code === "PT403" || error.code === "42501") {
        return json(
          request,
          { error: error.message || "Administrator access required." },
          403,
          requestId,
        );
      }
      throw error;
    }
    logEvent("info", "operational_diagnostics_viewed", {
      outcome: "ok",
      duration_ms: elapsedMs(startedAt),
      actor_id: user.id,
    }, requestId);
    return json(request, data, 200, requestId);
  } catch (error) {
    if (error instanceof ClinicAuthError) {
      return authErrorResponse(request, error, "Diagnostics unavailable.", requestId);
    }
    logEvent("error", "operational_diagnostics_failed", {
      outcome: "failed",
      error_class: sanitizeErrorClass(error),
      duration_ms: elapsedMs(startedAt),
    }, requestId);
    return json(request, { error: "Diagnostics unavailable." }, 500, requestId);
  }
}
