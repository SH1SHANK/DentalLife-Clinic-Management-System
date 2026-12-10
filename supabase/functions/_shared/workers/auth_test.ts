import { assertEquals } from "@std/assert";
import {
  authenticateWorker,
  GOOGLE_CALENDAR_WORKER_CREDENTIALS,
  PATIENT_FILE_WORKER_CREDENTIALS,
} from "./auth.ts";

function makeRequest(headers: Record<string, string> = {}): Request {
  return new Request("https://example.com/worker", {
    method: "POST",
    headers: new Headers(headers),
  });
}

Deno.test("worker auth rejects when secret not configured", () => {
  const originalSecret = Deno.env.get("GOOGLE_SYNC_WORKER_SECRET");
  try {
    Deno.env.set("GOOGLE_SYNC_WORKER_SECRET", "");
    const request = makeRequest({ "x-worker-secret": "test-secret" });
    assertEquals(
      authenticateWorker(request, GOOGLE_CALENDAR_WORKER_CREDENTIALS),
      false,
    );
  } finally {
    if (originalSecret) {
      Deno.env.set("GOOGLE_SYNC_WORKER_SECRET", originalSecret);
    } else {
      Deno.env.delete("GOOGLE_SYNC_WORKER_SECRET");
    }
  }
});

Deno.test("worker auth rejects when header missing", () => {
  const originalSecret = Deno.env.get("GOOGLE_SYNC_WORKER_SECRET");
  try {
    Deno.env.set("GOOGLE_SYNC_WORKER_SECRET", "configured-secret");
    const request = makeRequest({});
    assertEquals(
      authenticateWorker(request, GOOGLE_CALENDAR_WORKER_CREDENTIALS),
      false,
    );
  } finally {
    if (originalSecret) {
      Deno.env.set("GOOGLE_SYNC_WORKER_SECRET", originalSecret);
    } else {
      Deno.env.delete("GOOGLE_SYNC_WORKER_SECRET");
    }
  }
});

Deno.test("worker auth rejects when header empty", () => {
  const originalSecret = Deno.env.get("GOOGLE_SYNC_WORKER_SECRET");
  try {
    Deno.env.set("GOOGLE_SYNC_WORKER_SECRET", "configured-secret");
    const request = makeRequest({ "x-worker-secret": "" });
    assertEquals(
      authenticateWorker(request, GOOGLE_CALENDAR_WORKER_CREDENTIALS),
      false,
    );
  } finally {
    if (originalSecret) {
      Deno.env.set("GOOGLE_SYNC_WORKER_SECRET", originalSecret);
    } else {
      Deno.env.delete("GOOGLE_SYNC_WORKER_SECRET");
    }
  }
});

Deno.test("worker auth rejects when secret does not match", () => {
  const originalSecret = Deno.env.get("GOOGLE_SYNC_WORKER_SECRET");
  try {
    Deno.env.set("GOOGLE_SYNC_WORKER_SECRET", "configured-secret");
    const request = makeRequest({ "x-worker-secret": "wrong-secret" });
    assertEquals(
      authenticateWorker(request, GOOGLE_CALENDAR_WORKER_CREDENTIALS),
      false,
    );
  } finally {
    if (originalSecret) {
      Deno.env.set("GOOGLE_SYNC_WORKER_SECRET", originalSecret);
    } else {
      Deno.env.delete("GOOGLE_SYNC_WORKER_SECRET");
    }
  }
});

Deno.test("worker auth accepts when secret matches", () => {
  const originalSecret = Deno.env.get("GOOGLE_SYNC_WORKER_SECRET");
  try {
    Deno.env.set("GOOGLE_SYNC_WORKER_SECRET", "configured-secret");
    const request = makeRequest({ "x-worker-secret": "configured-secret" });
    assertEquals(
      authenticateWorker(request, GOOGLE_CALENDAR_WORKER_CREDENTIALS),
      true,
    );
  } finally {
    if (originalSecret) {
      Deno.env.set("GOOGLE_SYNC_WORKER_SECRET", originalSecret);
    } else {
      Deno.env.delete("GOOGLE_SYNC_WORKER_SECRET");
    }
  }
});

Deno.test("worker auth uses separate credentials for patient files", () => {
  const originalGoogleSecret = Deno.env.get("GOOGLE_SYNC_WORKER_SECRET");
  const originalPatientSecret = Deno.env.get("PATIENT_FILE_WORKER_SECRET");
  try {
    Deno.env.set("GOOGLE_SYNC_WORKER_SECRET", "google-secret");
    Deno.env.set("PATIENT_FILE_WORKER_SECRET", "patient-secret");

    const googleRequest = makeRequest({ "x-worker-secret": "google-secret" });
    assertEquals(
      authenticateWorker(googleRequest, GOOGLE_CALENDAR_WORKER_CREDENTIALS),
      true,
    );
    assertEquals(
      authenticateWorker(googleRequest, PATIENT_FILE_WORKER_CREDENTIALS),
      false,
    );

    const patientRequest = makeRequest({ "x-worker-secret": "patient-secret" });
    assertEquals(
      authenticateWorker(patientRequest, GOOGLE_CALENDAR_WORKER_CREDENTIALS),
      false,
    );
    assertEquals(
      authenticateWorker(patientRequest, PATIENT_FILE_WORKER_CREDENTIALS),
      true,
    );
  } finally {
    if (originalGoogleSecret) {
      Deno.env.set("GOOGLE_SYNC_WORKER_SECRET", originalGoogleSecret);
    } else {
      Deno.env.delete("GOOGLE_SYNC_WORKER_SECRET");
    }
    if (originalPatientSecret) {
      Deno.env.set("PATIENT_FILE_WORKER_SECRET", originalPatientSecret);
    } else {
      Deno.env.delete("PATIENT_FILE_WORKER_SECRET");
    }
  }
});

Deno.test("worker auth trims whitespace from secret", () => {
  const originalSecret = Deno.env.get("GOOGLE_SYNC_WORKER_SECRET");
  try {
    Deno.env.set("GOOGLE_SYNC_WORKER_SECRET", "  configured-secret  ");
    const request = makeRequest({ "x-worker-secret": "  configured-secret  " });
    assertEquals(
      authenticateWorker(request, GOOGLE_CALENDAR_WORKER_CREDENTIALS),
      true,
    );
  } finally {
    if (originalSecret) {
      Deno.env.set("GOOGLE_SYNC_WORKER_SECRET", originalSecret);
    } else {
      Deno.env.delete("GOOGLE_SYNC_WORKER_SECRET");
    }
  }
});
