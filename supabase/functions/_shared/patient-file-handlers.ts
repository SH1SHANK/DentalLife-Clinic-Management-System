import {
  getRequestId,
  json,
  logEvent,
  preflight,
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
  if (request.method !== "POST") {
    return json(request, { error: "Method not allowed." }, 405);
  }
  if (!authenticateWorker(request, PATIENT_FILE_WORKER_CREDENTIALS)) {
    return workerUnauthorizedResponse(request);
  }

  const requestId = getRequestId(request);
  try {
    const admin = serviceClient();
    const summary = await processDeletionJobs(
      createSupabaseCleanupStore(admin),
      createSupabasePatientFileObjects(admin),
    );
    logEvent("info", "patient_file_cleanup_complete", { ...summary }, requestId);
    return json(request, summary);
  } catch (error) {
    logEvent("error", "patient_file_cleanup_failed", {
      reason: error instanceof Error ? error.message : "unknown",
    }, requestId);
    return json(request, { error: "Cleanup failed." }, 500);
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
  if (request.method !== "POST") {
    return json(request, { error: "Method not allowed." }, 405);
  }
  if (!authenticateWorker(request, PATIENT_FILE_WORKER_CREDENTIALS)) {
    return workerUnauthorizedResponse(request);
  }

  const requestId = getRequestId(request);
  const url = new URL(request.url);
  const apply = url.searchParams.get("apply") === "true";
  const graceMinutes = boundedInt(
    url.searchParams.get("grace_minutes"),
    1440,
    60 * 24 * 30,
  );
  const limit = boundedInt(url.searchParams.get("limit"), 50, 200);

  try {
    const admin = serviceClient();
    const report = await reconcilePatientFiles(
      createSupabaseCleanupStore(admin),
      createSupabasePatientFileObjects(admin),
      { apply, graceMinutes, limit },
    );
    logEvent("info", "patient_file_reconciliation_complete", {
      dry_run: report.dry_run,
      bounded: report.bounded,
      expired_reservations: report.expired_reservations.found,
      orphaned_objects: report.orphaned_objects.found,
      missing_metadata_objects: report.missing_metadata_objects.found,
    }, requestId);
    return json(request, report);
  } catch (error) {
    logEvent("error", "patient_file_reconciliation_failed", {
      reason: error instanceof Error ? error.message : "unknown",
    }, requestId);
    return json(request, { error: "Reconciliation failed." }, 500);
  }
}
