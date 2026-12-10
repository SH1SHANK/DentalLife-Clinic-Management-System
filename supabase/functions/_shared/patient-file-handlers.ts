import {
  authErrorResponse,
  ClinicAuthError,
  getRequestId,
  json,
  logEvent,
  preflight,
  requireClinicAdmin,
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
    4320,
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

export async function retryDeletion(request: Request): Promise<Response> {
  const option = preflight(request);
  if (option) return option;
  if (request.method !== "POST") {
    return json(request, { error: "Method not allowed." }, 405);
  }

  const requestId = getRequestId(request);
  try {
    const { user, admin } = await requireClinicAdmin(request);
    const body = await request.json().catch(() => null) as {
      job_id?: string;
    } | null;

    if (!body?.job_id || !UUID_RE.test(body.job_id)) {
      return json(request, { error: "A valid job ID is required." }, 400);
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
        );
      }
      throw error;
    }

    if (!data) {
      return json(request, { error: "Job not found or not in failed state." }, 404);
    }

    logEvent("info", "patient_file_deletion_retried", { 
      job_id: body.job_id,
      actor_id: user.id,
    }, requestId);
    return json(request, { retried: true });
  } catch (error) {
    if (error instanceof Response) return error;
    if (error instanceof ClinicAuthError) {
      return authErrorResponse(request, error);
    }
    logEvent("error", "patient_file_deletion_retry_failed", {
      reason: error instanceof Error ? error.message : "unknown",
    }, requestId);
    return json(request, { error: "Retry failed." }, 500);
  }
}
