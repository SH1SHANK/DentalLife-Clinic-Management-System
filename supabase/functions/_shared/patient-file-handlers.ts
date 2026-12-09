import {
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

function constantTimeEqual(left: string, right: string): boolean {
  const a = new TextEncoder().encode(left);
  const b = new TextEncoder().encode(right);
  let diff = a.length ^ b.length;
  const max = Math.max(a.length, b.length);
  for (let index = 0; index < max; index += 1) {
    diff |= (a[index] ?? 0) ^ (b[index] ?? 0);
  }
  return diff === 0;
}

/**
 * The worker is invoked by a scheduler, never by the browser. It accepts a
 * dedicated worker secret, or the service-role bearer for local/CI runs. If
 * neither is configured the request is refused.
 */
function isAuthorizedWorker(request: Request): boolean {
  const secret = Deno.env.get("PATIENT_FILE_WORKER_SECRET")?.trim();
  const header = request.headers.get("x-worker-secret")?.trim() ?? "";
  if (secret && header && constantTimeEqual(header, secret)) return true;

  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")?.trim();
  const authorization = request.headers.get("authorization")?.trim() ?? "";
  if (serviceKey && authorization.toLowerCase().startsWith("bearer ")) {
    return constantTimeEqual(authorization.slice(7).trim(), serviceKey);
  }
  return false;
}

export async function cleanup(request: Request): Promise<Response> {
  const option = preflight(request);
  if (option) return option;
  if (request.method !== "POST") {
    return json(request, { error: "Method not allowed." }, 405);
  }
  if (!isAuthorizedWorker(request)) {
    return json(request, { error: "Unauthorized." }, 401);
  }

  try {
    const admin = serviceClient();
    const summary = await processDeletionJobs(
      createSupabaseCleanupStore(admin),
      createSupabasePatientFileObjects(admin),
    );
    logEvent("info", "patient_file_cleanup_complete", { ...summary });
    return json(request, summary);
  } catch (error) {
    logEvent("error", "patient_file_cleanup_failed", {
      reason: error instanceof Error ? error.message : "unknown",
    });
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
  if (request.method !== "GET" && request.method !== "POST") {
    return json(request, { error: "Method not allowed." }, 405);
  }
  if (!isAuthorizedWorker(request)) {
    return json(request, { error: "Unauthorized." }, 401);
  }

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
    });
    return json(request, report);
  } catch (error) {
    logEvent("error", "patient_file_reconciliation_failed", {
      reason: error instanceof Error ? error.message : "unknown",
    });
    return json(request, { error: "Reconciliation failed." }, 500);
  }
}
