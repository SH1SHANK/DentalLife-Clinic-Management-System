import { serviceClient } from "./clinic-edge.ts";

export interface DeletionJob {
  id: string;
  file_id: string;
  patient_id: string | null;
  storage_path: string;
  attempts: number;
  worker_token: string;
}

export interface CleanupStore {
  claimJobs(limit: number): Promise<DeletionJob[]>;
  complete(jobId: string, workerToken: string, objectMissing: boolean): Promise<boolean>;
  fail(jobId: string, workerToken: string, error: string): Promise<boolean>;
}

export interface PatientFileObjectStore {
  remove(path: string): Promise<{ removed: boolean }>;
  exists(path: string): Promise<boolean>;
  listFolders(limit: number): Promise<string[]>;
  listFiles(folder: string, limit: number): Promise<Array<{ name: string; created_at: string }>>;
}

export interface ExpiredReservation {
  file_id: string;
  patient_id: string | null;
  storage_path: string;
  reserved_at: string;
}

export interface PaginatedExpiredReservations {
  items: ExpiredReservation[];
  hasMore: boolean;
}

export interface ReconciliationScanState {
  scan_key: string;
  cursor_reserved_at: string | null;
  cursor_id: string | null;
  cursor_text: string | null;
  cursor_offset: number;
}

export interface IntegrityCandidate {
  file_id: string;
  patient_id: string | null;
  storage_path: string;
  upload_status: string;
}

export interface ReconciliationStore {
  listExpiredReservationsPaginated(
    graceMinutes: number,
    limit: number,
    cursorReservedAt?: string | null,
    cursorId?: string | null,
  ): Promise<PaginatedExpiredReservations>;
  getScanState?(scanKey: string): Promise<ReconciliationScanState | null>;
  saveScanState?(state: {
    scanKey: string;
    cursorReservedAt?: string | null;
    cursorId?: string | null;
    cursorText?: string | null;
    cursorOffset?: number;
    completed: boolean;
  }): Promise<void>;
  listIntegrityCandidates(limit: number): Promise<IntegrityCandidate[]>;
  findKnownPaths(paths: string[]): Promise<string[]>;
  enqueueOrphan(params: {
    fileId: string;
    patientId: string | null;
    storagePath: string;
    reason: string;
    graceMinutes?: number;
  }): Promise<string>;
}

export interface CleanupSummary {
  claimed: number;
  completed: number;
  failed: number;
  lease_lost: number;
}

/**
 * Processes claimed deletion jobs with bounded concurrency. The database lease
 * is the authority: a job whose token was stolen or expired is left to the new
 * lease holder, and a failed object removal is rescheduled by the store.
 */
export async function processDeletionJobs(
  store: CleanupStore,
  objects: PatientFileObjectStore,
  options: { limit?: number; concurrency?: number } = {},
): Promise<CleanupSummary> {
  const limit = Math.max(1, Math.min(options.limit ?? 10, 50));
  const concurrency = Math.max(1, Math.min(options.concurrency ?? 4, 10));
  const jobs = await store.claimJobs(limit);
  const summary: CleanupSummary = {
    claimed: jobs.length,
    completed: 0,
    failed: 0,
    lease_lost: 0,
  };
  let cursor = 0;

  const worker = async () => {
    while (cursor < jobs.length) {
      const job = jobs[cursor++];
      if (!job) continue;
      try {
        const result = await objects.remove(job.storage_path);
        const completed = await store.complete(job.id, job.worker_token, !result.removed);
        if (completed) summary.completed += 1;
        else summary.lease_lost += 1;
      } catch (error) {
        const message = error instanceof Error ? error.message : "object removal failed";
        const recorded = await store.fail(job.id, job.worker_token, message);
        if (recorded) summary.failed += 1;
        else summary.lease_lost += 1;
      }
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(concurrency, jobs.length || 1) }, () => worker()),
  );
  return summary;
}

export interface ReconciliationReport {
  dry_run: boolean;
  bounded: boolean;
  expired_reservations: {
    found: number;
    missing_objects: number;
    enqueued: number;
  };
  orphaned_objects: {
    found: number;
    eligible: number;
    enqueued: number;
  };
  missing_metadata_objects: {
    found: number;
    sample_file_ids: string[];
  };
}

function fileIdFromPath(path: string): string | null {
  const name = path.split("/")[1] ?? "";
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[a-z]+$/i.test(name)
    ? name.slice(0, 36)
    : null;
}

function patientIdFromPath(path: string): string | null {
  const folder = path.split("/")[0] ?? "";
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(folder)
    ? folder
    : null;
}

/**
 * Detects orphaned objects and expired reservations. Dry-run is the default:
 * nothing is enqueued unless `apply` is true. Objects are only considered
 * orphaned after the grace period and are never removed from here — an
 * enqueued job is processed by the Storage-API worker.
 */
export async function reconcilePatientFiles(
  store: ReconciliationStore,
  objects: PatientFileObjectStore,
  options: { apply: boolean; graceMinutes: number; limit: number },
): Promise<ReconciliationReport> {
  const apply = options.apply;
  const graceMinutes = Math.max(60, Math.min(options.graceMinutes, 60 * 24 * 30));
  const limit = Math.max(1, Math.min(options.limit, 200));
  const cutoff = Date.now() - graceMinutes * 60_000;
  const report: ReconciliationReport = {
    dry_run: !apply,
    bounded: false,
    expired_reservations: { found: 0, missing_objects: 0, enqueued: 0 },
    orphaned_objects: { found: 0, eligible: 0, enqueued: 0 },
    missing_metadata_objects: { found: 0, sample_file_ids: [] },
  };

  const savedState = await store.getScanState?.("expired_reservations") ?? null;
  const reservationPage = await store.listExpiredReservationsPaginated(
    graceMinutes,
    limit,
    savedState?.cursor_reserved_at ?? null,
    savedState?.cursor_id ?? null,
  );
  const reservations = reservationPage.items;
  report.expired_reservations.found = reservations.length;
  report.bounded ||= reservationPage.hasMore || reservations.length >= limit;
  for (const reservation of reservations) {
    // A reservation without its object cannot become a clinical file.
    if (await objects.exists(reservation.storage_path)) continue;
    report.expired_reservations.missing_objects += 1;
    if (apply) {
      await store.enqueueOrphan({
        fileId: reservation.file_id,
        patientId: reservation.patient_id,
        storagePath: reservation.storage_path,
        reason: "abandoned_reservation",
        graceMinutes,
      });
      report.expired_reservations.enqueued += 1;
    }
  }
  if (store.saveScanState) {
    if (reservationPage.hasMore && reservations.length > 0) {
      const last = reservations[reservations.length - 1]!;
      await store.saveScanState({
        scanKey: "expired_reservations",
        cursorReservedAt: last.reserved_at,
        cursorId: last.file_id,
        completed: false,
      });
    } else {
      await store.saveScanState({
        scanKey: "expired_reservations",
        completed: true,
      });
    }
  }

  const candidates = await store.listIntegrityCandidates(limit);
  report.bounded ||= candidates.length >= limit;
  for (const candidate of candidates) {
    if (await objects.exists(candidate.storage_path)) continue;
    report.missing_metadata_objects.found += 1;
    if (report.missing_metadata_objects.sample_file_ids.length < 10) {
      report.missing_metadata_objects.sample_file_ids.push(candidate.file_id);
    }
  }

  // Orphan scan is bounded per run: top-level patient folders, then files.
  const folders = await objects.listFolders(limit);
  if (folders.length >= limit) report.bounded = true;
  const scanned: Array<{ path: string; created_at: string }> = [];
  for (const folder of folders) {
    const files = await objects.listFiles(folder, limit);
    if (files.length >= limit) report.bounded = true;
    for (const file of files) scanned.push({ path: file.name, created_at: file.created_at });
  }

  const eligible = scanned.filter(
    (entry) => Date.parse(entry.created_at) < cutoff,
  );
  report.orphaned_objects.found = scanned.length;
  if (eligible.length > 0) {
    const known = new Set(await store.findKnownPaths(eligible.map((entry) => entry.path)));
    const orphans = eligible.filter((entry) => !known.has(entry.path));
    report.orphaned_objects.eligible = orphans.length;
    if (apply) {
      for (const orphan of orphans) {
        const fileId = fileIdFromPath(orphan.path) ?? crypto.randomUUID();
        await store.enqueueOrphan({
          fileId,
          patientId: patientIdFromPath(orphan.path),
          storagePath: orphan.path,
          reason: "orphaned_object",
          graceMinutes,
        });
        report.orphaned_objects.enqueued += 1;
      }
    }
  }

  return report;
}

export function createSupabaseCleanupStore(
  admin: ReturnType<typeof serviceClient>,
): CleanupStore & ReconciliationStore {
  return {
    async claimJobs(limit) {
      const { data, error } = await admin.rpc("claim_patient_file_deletion_jobs", {
        p_limit: limit,
      });
      if (error) throw new Error("Deletion queue unavailable");
      return (data ?? []) as DeletionJob[];
    },

    async complete(jobId, workerToken, objectMissing) {
      const { data, error } = await admin.rpc("complete_patient_file_deletion", {
        p_job_id: jobId,
        p_worker_token: workerToken,
        p_object_missing: objectMissing,
      });
      if (error) throw new Error(error.message);
      return data === true;
    },

    async fail(jobId, workerToken, error_) {
      const { data, error } = await admin.rpc("fail_patient_file_deletion_job", {
        p_job_id: jobId,
        p_worker_token: workerToken,
        p_error: error_.slice(0, 500),
      });
      if (error) throw new Error(error.message);
      return data === true;
    },

    async listExpiredReservationsPaginated(
      graceMinutes,
      limit,
      cursorReservedAt = null,
      cursorId = null,
    ) {
      const { data, error } = await admin.rpc(
        "list_expired_patient_file_reservations_paginated",
        {
          p_grace_minutes: graceMinutes,
          p_limit: limit,
          p_cursor_reserved_at: cursorReservedAt,
          p_cursor_id: cursorId,
        },
      );
      if (error) throw new Error(error.message);
      const rows = (data ?? []) as Array<ExpiredReservation & { has_more?: boolean }>;
      return {
        items: rows.map(({ file_id, patient_id, storage_path, reserved_at }) => ({
          file_id,
          patient_id,
          storage_path,
          reserved_at,
        })),
        hasMore: rows.some((row) => row.has_more === true),
      };
    },

    async getScanState(scanKey) {
      const { data, error } = await admin.rpc(
        "get_patient_file_reconciliation_state",
        { p_scan_key: scanKey },
      );
      if (error) throw new Error(error.message);
      const rows = (data ?? []) as ReconciliationScanState[];
      return rows[0] ?? null;
    },

    async saveScanState(state) {
      const { error } = await admin.rpc(
        "save_patient_file_reconciliation_state",
        {
          p_scan_key: state.scanKey,
          p_cursor_reserved_at: state.cursorReservedAt ?? null,
          p_cursor_id: state.cursorId ?? null,
          p_cursor_text: state.cursorText ?? null,
          p_cursor_offset: state.cursorOffset ?? 0,
          p_completed: state.completed,
        },
      );
      if (error) throw new Error(error.message);
    },

    async listIntegrityCandidates(limit) {
      const { data, error } = await admin.rpc("list_patient_files_for_integrity", {
        p_limit: limit,
      });
      if (error) throw new Error(error.message);
      return (data ?? []) as IntegrityCandidate[];
    },

    async findKnownPaths(paths) {
      if (paths.length === 0) return [];
      const { data, error } = await admin.rpc("find_patient_file_paths", {
        p_paths: paths,
      });
      if (error) throw new Error(error.message);
      return ((data ?? []) as Array<{ storage_path: string }>).map(
        (row) => row.storage_path,
      );
    },

    async enqueueOrphan({ fileId, patientId, storagePath, reason, graceMinutes }) {
      const { data, error } = await admin.rpc(
        "enqueue_orphaned_patient_file_deletion",
        {
          p_file_id: fileId,
          p_patient_id: patientId,
          p_storage_path: storagePath,
          p_requested_by: null,
          p_reason: reason,
          p_grace_minutes: graceMinutes ?? 4320,
        },
      );
      if (error) throw new Error(error.message);
      return String(data);
    },
  };
}

export function createSupabasePatientFileObjects(
  admin: ReturnType<typeof serviceClient>,
): PatientFileObjectStore {
  const bucket = admin.storage.from("patient-files");

  return {
    async remove(path) {
      const { data, error } = await bucket.remove([path]);
      if (error) throw new Error(error.message);
      return { removed: (data ?? []).length > 0 };
    },

    async exists(path) {
      const [folder, name] = path.split("/");
      if (!folder || !name) return false;
      const { data, error } = await bucket.list(folder, { search: name, limit: 5 });
      if (error) throw new Error(error.message);
      return (data ?? []).some((entry) => `${folder}/${entry.name}` === path);
    },

    async listFolders(limit) {
      const { data, error } = await bucket.list("", { limit });
      if (error) throw new Error(error.message);
      return (data ?? [])
        .filter((entry) => entry.id === null)
        .map((entry) => entry.name);
    },

    async listFiles(folder, limit) {
      const { data, error } = await bucket.list(folder, {
        limit,
        sortBy: { column: "name", order: "asc" },
      });
      if (error) throw new Error(error.message);
      return (data ?? [])
        .filter((entry) => entry.id !== null)
        .map((entry) => ({
          name: `${folder}/${entry.name}`,
          created_at:
            (entry as { created_at?: string }).created_at ??
            (entry as { updated_at?: string }).updated_at ??
            new Date(0).toISOString(),
        }));
    },
  };
}
