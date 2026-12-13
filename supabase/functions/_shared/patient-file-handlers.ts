import {
  elapsedMs,
  json,
  logEvent,
  recordTelemetry,
  withWorkerHandler,
} from "./clinic-edge.ts";
import {
  createSupabaseCleanupStore,
  createSupabasePatientFileObjects,
  processDeletionJobs,
  reconcilePatientFiles,
} from "./patient-files.ts";
import { PATIENT_FILE_WORKER_CREDENTIALS } from "./workers/auth.ts";

export function cleanup(request: Request): Promise<Response> {
  return withWorkerHandler(
    request,
    {
      credentials: PATIENT_FILE_WORKER_CREDENTIALS,
      component: "patient-file-cleanup",
      failedEvent: "patient_file_cleanup_failed",
      failedMessage: "Cleanup failed.",
    },
    async ({ admin, requestId, startedAt }) => {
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
    },
  );
}

function boundedInt(value: string | null, fallback: number, max: number): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.min(Math.floor(parsed), max);
}

export function reconciliation(request: Request): Promise<Response> {
  return withWorkerHandler(
    request,
    {
      credentials: PATIENT_FILE_WORKER_CREDENTIALS,
      component: "patient-file-reconciliation",
      failedEvent: "patient_file_reconciliation_failed",
      failedMessage: "Reconciliation failed.",
    },
    async ({ admin, requestId, startedAt }) => {
      const url = new URL(request.url);
      const apply = url.searchParams.get("apply") === "true";
      const graceMinutes = boundedInt(
        url.searchParams.get("grace_minutes"),
        4320,
        60 * 24 * 30,
      );
      const limit = boundedInt(url.searchParams.get("limit"), 50, 200);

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
    },
  );
}
