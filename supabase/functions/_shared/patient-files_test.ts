import { assertEquals, assert } from "jsr:@std/assert";
import { processDeletionJobs, reconcilePatientFiles } from "./patient-files.ts";
import type {
  CleanupStore,
  DeletionJob,
  PatientFileObjectStore,
  ReconciliationScanState,
  ReconciliationStore,
} from "./patient-files.ts";

function job(overrides: Partial<DeletionJob> = {}): DeletionJob {
  return {
    id: "job-1",
    file_id: "file-1",
    patient_id: "11111111-1111-4111-8111-111111111111",
    storage_path: "11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222.pdf",
    attempts: 1,
    worker_token: "33333333-3333-4333-8333-333333333333",
    ...overrides,
  };
}

function fakeCleanupStore(jobs: DeletionJob[]) {
  const completed: string[] = [];
  const failed: string[] = [];
  const store: CleanupStore = {
    async claimJobs() {
      return jobs;
    },
    async complete(jobId, _token, objectMissing) {
      completed.push(`${jobId}:${objectMissing ? "missing" : "removed"}`);
      return true;
    },
    async fail(jobId, _token, error) {
      failed.push(`${jobId}:${error}`);
      return true;
    },
  };
  return { store, completed, failed };
}

function fakeObjects(overrides: Partial<PatientFileObjectStore> = {}): PatientFileObjectStore {
  return {
    async remove() {
      return { removed: true };
    },
    async exists() {
      return true;
    },
    async listFolders() {
      return [];
    },
    async listFiles() {
      return [];
    },
    ...overrides,
  };
}

Deno.test("processDeletionJobs completes removals and records missing objects", async () => {
  const { store, completed } = fakeCleanupStore([
    job({ id: "job-1" }),
    job({ id: "job-2" }),
  ]);
  let calls = 0;
  const summary = await processDeletionJobs(
    store,
    fakeObjects({
      async remove() {
        calls += 1;
        return { removed: calls === 1 };
      },
    }),
  );

  assertEquals(summary.claimed, 2);
  assertEquals(summary.completed, 2);
  assertEquals(summary.failed, 0);
  assert(completed.some((entry) => entry === "job-1:removed"));
  assert(completed.some((entry) => entry === "job-2:missing"));
});

Deno.test("processDeletionJobs records storage failures without losing the lease", async () => {
  const { store, failed } = fakeCleanupStore([job()]);
  const summary = await processDeletionJobs(
    store,
    fakeObjects({
      async remove() {
        throw new Error("storage unavailable");
      },
    }),
  );

  assertEquals(summary.failed, 1);
  assertEquals(failed.length, 1);
  assert(failed[0]?.endsWith("storage unavailable"));
});

Deno.test("processDeletionJobs counts a stolen lease instead of a completion", async () => {
  const store: CleanupStore = {
    async claimJobs() {
      return [job()];
    },
    async complete() {
      return false;
    },
    async fail() {
      return false;
    },
  };
  const summary = await processDeletionJobs(store, fakeObjects());
  assertEquals(summary.lease_lost, 1);
  assertEquals(summary.completed, 0);
});

Deno.test("processDeletionJobs bounds concurrency", async () => {
  let inFlight = 0;
  let maxInFlight = 0;
  const jobs = Array.from({ length: 6 }, (_, index) => job({ id: `job-${index}` }));
  const { store } = fakeCleanupStore(jobs);
  await processDeletionJobs(
    store,
    fakeObjects({
      async remove() {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await new Promise((resolve) => setTimeout(resolve, 1));
        inFlight -= 1;
        return { removed: true };
      },
    }),
    { concurrency: 2 },
  );
  assertEquals(maxInFlight, 2);
});

function fakeReconciliationStore(input: {
  reservations?: Array<{ file_id: string; patient_id: string | null; storage_path: string; reserved_at: string }>;
  candidates?: Array<{ file_id: string; patient_id: string | null; storage_path: string; upload_status: string }>;
  known?: string[];
}) {
  const enqueued: Array<{ fileId: string; storagePath: string; reason: string }> = [];
  const scanStates = new Map<string, ReconciliationScanState>();
  const rpcCalls: Array<{ cursorReservedAt: string | null; cursorId: string | null; limit: number }> = [];
  const store: ReconciliationStore = {
    async listExpiredReservationsPaginated(_graceMinutes, limit, cursorReservedAt = null, cursorId = null) {
      rpcCalls.push({ cursorReservedAt, cursorId, limit });
      const sorted = [...(input.reservations ?? [])].sort((a, b) =>
        a.reserved_at !== b.reserved_at
          ? a.reserved_at.localeCompare(b.reserved_at)
          : a.file_id.localeCompare(b.file_id)
      );
      const filtered = cursorReservedAt
        ? sorted.filter((row) =>
            row.reserved_at > cursorReservedAt ||
            (row.reserved_at === cursorReservedAt && row.file_id > (cursorId ?? ""))
          )
        : sorted;
      return {
        items: filtered.slice(0, limit),
        hasMore: filtered.length > limit,
      };
    },
    async getScanState(scanKey) {
      return scanStates.get(scanKey) ?? null;
    },
    async saveScanState(state) {
      if (state.completed) {
        scanStates.delete(state.scanKey);
      } else {
        scanStates.set(state.scanKey, {
          scan_key: state.scanKey,
          cursor_reserved_at: state.cursorReservedAt ?? null,
          cursor_id: state.cursorId ?? null,
          cursor_text: state.cursorText ?? null,
          cursor_offset: state.cursorOffset ?? 0,
        });
      }
    },
    async listIntegrityCandidates() {
      return input.candidates ?? [];
    },
    async findKnownPaths() {
      return input.known ?? [];
    },
    async enqueueOrphan(params) {
      enqueued.push({
        fileId: params.fileId,
        storagePath: params.storagePath,
        reason: params.reason,
      });
      return "job-id";
    },
  };
  return { store, enqueued, scanStates, rpcCalls };
}

const OLD = new Date(Date.now() - 3 * 86_400_000).toISOString();
const RECENT = new Date(Date.now() - 60_000).toISOString();
const patient = "11111111-1111-4111-8111-111111111111";
const pathA = `${patient}/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.pdf`;
const pathB = `${patient}/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.pdf`;
const pathC = `${patient}/cccccccc-cccc-4ccc-8ccc-cccccccccccc.pdf`;

Deno.test("reconciliation dry-run reports without enqueuing", async () => {
  const { store, enqueued } = fakeReconciliationStore({
    reservations: [
      { file_id: "file-a", patient_id: patient, storage_path: pathA, reserved_at: OLD },
    ],
    candidates: [
      { file_id: "file-b", patient_id: patient, storage_path: pathB, upload_status: "finalized" },
    ],
    known: [],
  });
  const report = await reconcilePatientFiles(
    store,
    fakeObjects({
      async exists() {
        return false;
      },
      async listFolders() {
        return [patient];
      },
      async listFiles() {
        return [{ name: pathC, created_at: OLD }];
      },
    }),
    { apply: false, graceMinutes: 60, limit: 10 },
  );

  assertEquals(report.dry_run, true);
  assertEquals(enqueued.length, 0);
  assertEquals(report.expired_reservations.missing_objects, 1);
  assertEquals(report.missing_metadata_objects.found, 1);
  assertEquals(report.orphaned_objects.eligible, 1);
});

Deno.test("reconciliation apply enqueues only missing or old orphaned objects", async () => {
  const { store, enqueued } = fakeReconciliationStore({
    reservations: [
      // Object exists: a potentially valid interrupted upload, never deleted.
      { file_id: "file-a", patient_id: patient, storage_path: pathA, reserved_at: OLD },
      { file_id: "file-b", patient_id: patient, storage_path: pathB, reserved_at: OLD },
    ],
    candidates: [],
    known: [pathC],
  });
  const report = await reconcilePatientFiles(
    store,
    fakeObjects({
      async exists(path) {
        return path === pathA;
      },
      async listFolders() {
        return [patient];
      },
      async listFiles() {
        return [
          { name: pathB, created_at: OLD },
          { name: pathC, created_at: OLD },
          { name: `${patient}/dddddddd-dddd-4ddd-8ddd-dddddddddddd.pdf`, created_at: RECENT },
        ];
      },
    }),
    { apply: true, graceMinutes: 60, limit: 10 },
  );

  assertEquals(report.expired_reservations.enqueued, 1);
  assertEquals(report.orphaned_objects.eligible, 1);
  assertEquals(report.orphaned_objects.enqueued, 1);
  assertEquals(enqueued.length, 2);
  assert(enqueued.some((entry) => entry.reason === "abandoned_reservation"));
  assert(enqueued.some((entry) => entry.reason === "orphaned_object"));
});

Deno.test("reconciliation never deletes an expired reservation whose object still exists", async () => {
  const { store, enqueued } = fakeReconciliationStore({
    reservations: [
      { file_id: "file-a", patient_id: patient, storage_path: pathA, reserved_at: OLD },
    ],
  });
  await reconcilePatientFiles(
    store,
    fakeObjects({
      async exists() {
        return true;
      },
    }),
    { apply: true, graceMinutes: 60, limit: 10 },
  );
  assertEquals(enqueued.length, 0);
});

Deno.test("reconciliation marks a bounded scan and reports privacy-safe samples", async () => {
  const { store } = fakeReconciliationStore({
    candidates: Array.from({ length: 10 }, (_, index) => ({
      file_id: `file-${index}`,
      patient_id: patient,
      storage_path: `${patient}/00000000-0000-4000-8000-00000000000${index}.pdf`,
      upload_status: "finalized",
    })),
  });
  const report = await reconcilePatientFiles(
    store,
    fakeObjects({
      async exists() {
        return false;
      },
      async listFolders() {
        return Array.from({ length: 10 }, () => patient);
      },
    }),
    { apply: false, graceMinutes: 60, limit: 10 },
  );

  assertEquals(report.bounded, true);
  assertEquals(report.missing_metadata_objects.found, 10);
  assertEquals(report.missing_metadata_objects.sample_file_ids.length, 10);
  const serialized = JSON.stringify(report);
  assert(!serialized.includes(patient));
  assert(!serialized.includes(".pdf"));
});

Deno.test("reconciliation enforces a hard minimum grace period of 60 minutes", async () => {
  const { store, enqueued } = fakeReconciliationStore({
    reservations: [],
    candidates: [],
    known: [],
  });
  const fiveMinutesAgo = new Date(Date.now() - 5 * 60_000).toISOString();

  const report = await reconcilePatientFiles(
    store,
    fakeObjects({
      async listFolders() {
        return [patient];
      },
      async listFiles() {
        return [{ name: pathA, created_at: fiveMinutesAgo }];
      },
    }),
    { apply: true, graceMinutes: 1, limit: 10 },
  );

  assertEquals(report.orphaned_objects.found, 1);
  assertEquals(report.orphaned_objects.eligible, 0);
  assertEquals(enqueued.length, 0);
});

Deno.test("reconciliation consumes paginated RPC and covers >200 records across repeated dry-run invocations", async () => {
  const total = 250;
  const baseMs = Date.parse("2026-12-01T00:00:00.000Z");
  const reservations = Array.from({ length: total }, (_, index) => {
    const id = `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`;
    return {
      file_id: id,
      patient_id: patient,
      storage_path: `${patient}/${id}.pdf`,
      reserved_at: new Date(baseMs + index * 1000).toISOString(),
    };
  });
  const { store, enqueued, scanStates, rpcCalls } = fakeReconciliationStore({ reservations });
  const objects = fakeObjects({ async exists() { return false; } });

  const run1 = await reconcilePatientFiles(store, objects, { apply: false, graceMinutes: 60, limit: 100 });
  assertEquals(run1.dry_run, true);
  assertEquals(run1.bounded, true);
  assertEquals(run1.expired_reservations.found, 100);
  assertEquals(run1.expired_reservations.missing_objects, 100);
  assert(scanStates.has("expired_reservations"));

  const run2 = await reconcilePatientFiles(store, objects, { apply: false, graceMinutes: 60, limit: 100 });
  assertEquals(run2.bounded, true);
  assertEquals(run2.expired_reservations.found, 100);
  assert(scanStates.has("expired_reservations"));

  const run3 = await reconcilePatientFiles(store, objects, { apply: false, graceMinutes: 60, limit: 100 });
  assertEquals(run3.bounded, false);
  assertEquals(run3.expired_reservations.found, 50);
  assertEquals(scanStates.has("expired_reservations"), false);

  assertEquals(enqueued.length, 0);
  assertEquals(rpcCalls.length, 3);
  assertEquals(rpcCalls[0]?.cursorId, null);
  assertEquals(rpcCalls[1]?.cursorId, reservations[99]?.file_id);
  assertEquals(rpcCalls[2]?.cursorId, reservations[199]?.file_id);
  assertEquals(
    run1.expired_reservations.found + run2.expired_reservations.found + run3.expired_reservations.found,
    total,
  );
});
