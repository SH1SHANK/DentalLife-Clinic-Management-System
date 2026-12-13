/**
 * Worker authentication for background job processors.
 *
 * All workers use dedicated shared secrets with constant-time comparison.
 * No service-role bearer fallback is permitted in any environment.
 */

const encoder = new TextEncoder();

function constantTimeEqual(left: string, right: string): boolean {
  const a = encoder.encode(left);
  const b = encoder.encode(right);
  let diff = a.length ^ b.length;
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    diff |= (a[index] ?? 0) ^ (b[index] ?? 0);
  }
  return diff === 0;
}

export interface WorkerCredentials {
  secretEnv: string;
  headerName?: string;
}

export const GOOGLE_CALENDAR_WORKER_CREDENTIALS: WorkerCredentials = {
  secretEnv: "GOOGLE_SYNC_WORKER_SECRET",
  headerName: "x-worker-secret",
};

export const PATIENT_FILE_WORKER_CREDENTIALS: WorkerCredentials = {
  secretEnv: "PATIENT_FILE_WORKER_SECRET",
  headerName: "x-worker-secret",
};

/**
 * Authenticates a worker request using a dedicated shared secret.
 *
 * Returns true if the request contains a valid secret header.
 * Returns false if the secret is missing, invalid, or not configured.
 *
 * No fallback to service-role keys or other authentication mechanisms.
 */
export function authenticateWorker(
  request: Request,
  credentials: WorkerCredentials,
): boolean {
  const configuredSecret = Deno.env.get(credentials.secretEnv)?.trim();
  if (!configuredSecret) {
    return false;
  }

  const headerName = credentials.headerName ?? "x-worker-secret";
  const providedSecret = request.headers.get(headerName)?.trim() ?? "";
  if (!providedSecret) {
    return false;
  }

  return constantTimeEqual(providedSecret, configuredSecret);
}
