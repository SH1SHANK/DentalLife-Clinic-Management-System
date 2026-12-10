import type { serviceClient } from "./clinic-edge.ts";
import {
  type AppointmentForGoogle,
  deleteGoogleEvent,
  getAccessToken,
  isTransientGoogleFailure,
  patientFor,
  retryDelaySeconds,
  safeErrorMessage,
  upsertGoogleEvent,
} from "./google-calendar.ts";

export const MAX_SYNC_ATTEMPTS = 8;
const INVITE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface SyncJob {
  id: string;
  appointment_id: string;
  revision: number;
  operation: string;
  attempts?: number;
  worker_token?: string;
  connection_generation?: number;
}

export interface SyncJobStore {
  claimJobs: (limit: number) => Promise<SyncJob[]>;
  getAppointment: (appointmentId: string) => Promise<AppointmentForGoogle | null>;
  deleteJob: (jobId: string, workerToken?: string, connectionGeneration?: number) => Promise<void>;
  markCancelled: (
    appointmentId: string,
    revision: number,
    syncedAt: string,
    jobId?: string,
    workerToken?: string,
    connectionGeneration?: number,
  ) => Promise<void>;
  markSynced: (params: {
    jobId?: string;
    workerToken?: string;
    appointmentId: string;
    revision: number;
    eventId: string;
    calendarId: string;
    syncedAt: string;
    syncError: string | null;
    connectionGeneration?: number;
  }) => Promise<void>;
  rescheduleJob: (
    jobId: string,
    availableAt: string,
    lastError: string,
    workerToken?: string,
    connectionGeneration?: number,
  ) => Promise<void>;
  markFailed: (
    appointmentId: string,
    revision: number,
    message: string,
    jobId: string,
    workerToken?: string,
    connectionGeneration?: number,
  ) => Promise<void>;
  setBackoff: (until: string) => Promise<void>;
}

export interface GoogleCalendarGateway {
  getAccessToken: () => Promise<string>;
  upsertEvent: (accessToken: string, appointment: AppointmentForGoogle) => Promise<void>;
  deleteEvent: (accessToken: string, appointment: AppointmentForGoogle) => Promise<void>;
}

export interface SyncRunSummary {
  processed: number;
  rescheduled: number;
  failed: number;
  stale_dropped: number;
  backoff_triggered: boolean;
}

export function classifySyncFailure(
  error: unknown,
  googleFailure: boolean,
  attempts: number,
  jitterRatio = 0,
): { shouldRetry: boolean; message: string; delaySeconds: number } {
  const message = safeErrorMessage(error);
  const match = message.match(/\((\d{3})\)/);
  const permanentAuthError =
    message.includes("Google authorization expired or was revoked") ||
    message.includes("Google Calendar is not connected");
  const transient = permanentAuthError
    ? false
    : googleFailure && match
    ? isTransientGoogleFailure(Number(match[1]))
    : true;
  return {
    shouldRetry: transient && attempts < MAX_SYNC_ATTEMPTS,
    message,
    delaySeconds: retryDelaySeconds(attempts, jitterRatio),
  };
}

export async function processSyncJobsDetailed(
  store: SyncJobStore,
  gateway: GoogleCalendarGateway,
  nowMs: () => number = () => Date.now(),
): Promise<SyncRunSummary> {
  const jobs = await store.claimJobs(10);
  const summary: SyncRunSummary = {
    processed: 0,
    rescheduled: 0,
    failed: 0,
    stale_dropped: 0,
    backoff_triggered: false,
  };

  for (const job of jobs) {
    let current: AppointmentForGoogle | null = null;
    try {
      current = await store.getAppointment(job.appointment_id);
    } catch (appointmentError) {
      const retried = await handleJobFailure(store, job, appointmentError, false, nowMs);
      if (retried) summary.rescheduled++;
      else summary.failed++;
      continue;
    }

    if (!current || current.google_sync_revision > job.revision) {
      await store.deleteJob(job.id, job.worker_token, job.connection_generation);
      summary.stale_dropped++;
      continue;
    }

    try {
      const accessToken = await gateway.getAccessToken();
      const nowIso = new Date(nowMs()).toISOString();

      if (current.status === "cancelled" || job.operation === "cancel") {
        await gateway.deleteEvent(accessToken, current);
        await store.markCancelled(
          current.id,
          job.revision,
          nowIso,
          job.id,
          job.worker_token,
          job.connection_generation,
        );
      } else {
        await gateway.upsertEvent(accessToken, current);
        const email = patientFor(current)?.email?.trim() ?? "";
        const invalidInvite = Boolean(email && !INVITE_EMAIL_RE.test(email));
        await store.markSynced({
          jobId: job.id,
          workerToken: job.worker_token,
          appointmentId: current.id,
          revision: job.revision,
          eventId: current.google_event_id ||
            current.id.replaceAll("-", "").toLowerCase(),
          calendarId: current.google_calendar_id || "primary",
          syncedAt: nowIso,
          syncError: invalidInvite
            ? "Patient email is invalid; invitation was skipped."
            : null,
          connectionGeneration: job.connection_generation,
        });
      }

      await store.deleteJob(job.id, job.worker_token, job.connection_generation);
      summary.processed++;
    } catch (error) {
      // If token refresh fails, set backoff and stop processing remaining jobs
      if (isTokenFailure(error)) {
        const backoffUntil = new Date(
          nowMs() + retryDelaySeconds(Number(job.attempts ?? 1), Math.random() * 0.25) * 1000,
        ).toISOString();
        await store.setBackoff(backoffUntil);
        summary.backoff_triggered = true;
        const retried = await handleJobFailure(store, job, error, true, nowMs);
        if (retried) summary.rescheduled++;
        else summary.failed++;
        break;
      }
      const retried = await handleJobFailure(store, job, error, true, nowMs);
      if (retried) summary.rescheduled++;
      else summary.failed++;
    }
  }

  return summary;
}

export async function processSyncJobs(
  store: SyncJobStore,
  gateway: GoogleCalendarGateway,
  nowMs: () => number = () => Date.now(),
): Promise<number> {
  const summary = await processSyncJobsDetailed(store, gateway, nowMs);
  return summary.processed;
}

function isTokenFailure(error: unknown): boolean {
  const message = error instanceof Error ? error.message : "";
  return message.includes("Google authorization expired or was revoked") ||
    message.includes("Google Calendar is not connected") ||
    message.includes("Google token refresh failed");
}

async function handleJobFailure(
  store: SyncJobStore,
  job: SyncJob,
  error: unknown,
  googleFailure: boolean,
  nowMs: () => number,
): Promise<boolean> {
  const attempts = Number(job.attempts ?? 1);
  const { shouldRetry, message, delaySeconds } = classifySyncFailure(
    error,
    googleFailure,
    attempts,
    Math.random() * 0.25,
  );
  if (shouldRetry) {
    const availableAt = new Date(nowMs() + delaySeconds * 1000).toISOString();
    await store.rescheduleJob(job.id, availableAt, message, job.worker_token, job.connection_generation);
    return true;
  }
  await store.markFailed(job.appointment_id, job.revision, message, job.id, job.worker_token, job.connection_generation);
  return false;
}

export function createSupabaseSyncStore(
  admin: ReturnType<typeof serviceClient>,
): SyncJobStore {
  return {
    async claimJobs(limit) {
      const { data, error } = await admin.rpc(
        "claim_google_calendar_sync_jobs",
        { p_limit: limit },
      );
      if (error) throw new Error("Queue unavailable");
      return (data ?? []) as SyncJob[];
    },

    async getAppointment(appointmentId) {
      const { data, error } = await admin
        .from("appointments")
        .select(
          "id, patient_id, start_at, end_at, status, google_event_id, google_calendar_id, google_sync_revision, patients(full_name, op_number, email)",
        )
        .eq("id", appointmentId)
        .maybeSingle();
      if (error) throw error;
      return (data as AppointmentForGoogle | null) ?? null;
    },

    async deleteJob(jobId, workerToken, connectionGeneration) {
      if (!workerToken) return;
      const { error } = await admin.rpc("drop_stale_google_calendar_sync_job", {
        p_job_id: jobId,
        p_worker_token: workerToken,
        p_connection_generation: connectionGeneration ?? null,
      });
      if (error) throw error;
    },

    async markCancelled(appointmentId, revision, syncedAt, jobId, workerToken, connectionGeneration) {
      if (!jobId || !workerToken) return;
      const { error } = await admin.rpc("complete_google_calendar_sync_job", {
        p_job_id: jobId,
        p_worker_token: workerToken,
        p_appointment_id: appointmentId,
        p_revision: revision,
        p_status: "cancelled",
        p_synced_at: syncedAt,
        p_connection_generation: connectionGeneration ?? null,
      });
      if (error) throw error;
    },

    async markSynced({
      jobId,
      workerToken,
      appointmentId,
      revision,
      eventId,
      calendarId,
      syncedAt,
      syncError,
      connectionGeneration,
    }) {
      if (!jobId || !workerToken) return;
      const { error } = await admin.rpc("complete_google_calendar_sync_job", {
        p_job_id: jobId,
        p_worker_token: workerToken,
        p_appointment_id: appointmentId,
        p_revision: revision,
        p_status: "synced",
        p_event_id: eventId,
        p_calendar_id: calendarId,
        p_synced_at: syncedAt,
        p_sync_error: syncError,
        p_connection_generation: connectionGeneration ?? null,
      });
      if (error) throw error;
    },

    async rescheduleJob(jobId, availableAt, lastError, workerToken, connectionGeneration) {
      if (!workerToken) return;
      const { error } = await admin.rpc("reschedule_google_calendar_sync_job", {
        p_job_id: jobId,
        p_worker_token: workerToken,
        p_available_at: availableAt,
        p_last_error: lastError,
        p_connection_generation: connectionGeneration ?? null,
      });
      if (error) throw error;
    },

    async markFailed(appointmentId, revision, message, jobId, workerToken, connectionGeneration) {
      if (!workerToken) return;
      const { error } = await admin.rpc("fail_google_calendar_sync_job", {
        p_job_id: jobId,
        p_worker_token: workerToken,
        p_appointment_id: appointmentId,
        p_revision: revision,
        p_error: message,
        p_connection_generation: connectionGeneration ?? null,
      });
      if (error) throw error;
    },

    async setBackoff(until) {
      const { error } = await admin.rpc("set_google_calendar_backoff", {
        p_until: until,
      });
      if (error) throw error;
    },
  };
}

export function createGoogleCalendarGateway(
  admin: ReturnType<typeof serviceClient>,
): GoogleCalendarGateway {
  return {
    getAccessToken: () => getAccessToken(admin),
    upsertEvent: (accessToken, appointment) =>
      upsertGoogleEvent(accessToken, appointment),
    deleteEvent: (accessToken, appointment) =>
      deleteGoogleEvent(accessToken, appointment),
  };
}
