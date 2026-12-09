import { assertEquals } from "jsr:@std/assert";
import {
  classifySyncFailure,
  processSyncJobs,
  type GoogleCalendarGateway,
  type SyncJob,
  type SyncJobStore,
} from "./calendar-sync.ts";
import type { AppointmentForGoogle } from "./google-calendar.ts";

function makeStore(
  jobs: SyncJob[],
  appointments: Record<string, AppointmentForGoogle>,
) {
  const deleted: string[] = [];
  const synced: string[] = [];
  const rescheduled: string[] = [];
  const failed: string[] = [];

  const store: SyncJobStore = {
    async claimJobs() {
      return jobs;
    },
    async getAppointment(id) {
      return appointments[id] ?? null;
    },
    async deleteJob(id) {
      deleted.push(id);
    },
    async markCancelled() {},
    async markSynced(params) {
      synced.push(`${params.appointmentId}:${params.syncError ?? "ok"}`);
    },
    async markConnectionSynced() {},
    async rescheduleJob(id) {
      rescheduled.push(id);
    },
    async markFailed(appointmentId, _rev, _msg, jobId) {
      failed.push(`${appointmentId}:${jobId}`);
    },
  };
  return { store, deleted, synced, rescheduled, failed };
}

Deno.test("processSyncJobs skips stale revision jobs without calling Google", async () => {
  let gatewayCalled = false;
  const { store, deleted } = makeStore(
    [{ id: "job-1", appointment_id: "appt-1", revision: 1, operation: "upsert" }],
    {
      "appt-1": {
        id: "appt-1",
        patient_id: "p1",
        start_at: "2026-12-10T10:00:00+05:30",
        end_at: "2026-12-10T10:30:00+05:30",
        status: "scheduled",
        google_event_id: null,
        google_calendar_id: null,
        google_sync_revision: 2,
        patients: null,
      },
    },
  );
  const gateway: GoogleCalendarGateway = {
    async getAccessToken() {
      gatewayCalled = true;
      return "tok";
    },
    async upsertEvent() {},
    async deleteEvent() {},
  };

  const count = await processSyncJobs(store, gateway, () => 1_700_000_000_000);
  assertEquals(count, 0);
  assertEquals(gatewayCalled, false);
  assertEquals(deleted, ["job-1"]);
});

Deno.test("processSyncJobs flags invalid patient email while still marking synced", async () => {
  const { store, synced, deleted } = makeStore(
    [{ id: "job-2", appointment_id: "appt-2", revision: 1, operation: "upsert" }],
    {
      "appt-2": {
        id: "appt-2",
        patient_id: "p2",
        start_at: "2026-12-10T10:00:00+05:30",
        end_at: "2026-12-10T10:30:00+05:30",
        status: "scheduled",
        google_event_id: null,
        google_calendar_id: null,
        google_sync_revision: 1,
        patients: { full_name: "Asha", op_number: "OP-1", email: "bad-email" },
      },
    },
  );
  const gateway: GoogleCalendarGateway = {
    async getAccessToken() {
      return "tok";
    },
    async upsertEvent() {},
    async deleteEvent() {},
  };

  const count = await processSyncJobs(store, gateway, () => 1_700_000_000_000);
  assertEquals(count, 1);
  assertEquals(deleted, ["job-2"]);
  assertEquals(synced, [
    "appt-2:Patient email is invalid; invitation was skipped.",
  ]);
});

Deno.test("classifySyncFailure stops retrying on permanent auth errors or max attempts", () => {
  const revoked = classifySyncFailure(
    new Error("Google authorization expired or was revoked"),
    true,
    1,
  );
  assertEquals(revoked.shouldRetry, false);

  const transient = classifySyncFailure(
    new Error("Google Calendar request failed (503)"),
    true,
    2,
  );
  assertEquals(transient.shouldRetry, true);

  const maxExhausted = classifySyncFailure(
    new Error("Google Calendar request failed (503)"),
    true,
    8,
  );
  assertEquals(maxExhausted.shouldRetry, false);

  const nonGoogleTransient = classifySyncFailure(
    new Error("Temporary database timeout"),
    false,
    1,
  );
  assertEquals(nonGoogleTransient.shouldRetry, true);
});
