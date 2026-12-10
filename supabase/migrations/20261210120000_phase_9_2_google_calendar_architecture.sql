-- Phase 9.2: Google Calendar Architecture
-- Transactional disconnect, connection-generation fencing, durable backoff

-- 1) Schema changes

-- Connection generation for fencing (prevents stale worker updates after reconnect)
ALTER TABLE internal.google_calendar_connections
  ADD COLUMN IF NOT EXISTS generation bigint NOT NULL DEFAULT 1;

-- Connection-level backoff (prevents hammering Google API when down)
ALTER TABLE internal.google_calendar_connections
  ADD COLUMN IF NOT EXISTS backoff_until timestamptz;

-- Connection generation on sync jobs (records which generation the job was claimed under)
ALTER TABLE internal.google_calendar_sync_jobs
  ADD COLUMN IF NOT EXISTS connection_generation bigint;

-- 2) Atomic disconnect (replaces delete_google_calendar_connection for Edge Function use)

CREATE OR REPLACE FUNCTION public.disconnect_google_calendar(p_actor_id uuid DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM internal.assert_service_role();

  -- Delete all pending sync jobs atomically with the connection
  DELETE FROM internal.google_calendar_sync_jobs;

  -- Delete the connection row
  DELETE FROM internal.google_calendar_connections WHERE id = 1;

  -- Log audit event
  PERFORM internal.log_audit_event(
    p_actor_id,
    'admin',
    'google_calendar_disconnected',
    'google_calendar_connections',
    '1',
    '{}'::jsonb
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.disconnect_google_calendar(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.disconnect_google_calendar(uuid) TO service_role;

-- 3) Set connection backoff

CREATE OR REPLACE FUNCTION public.set_google_calendar_backoff(p_until timestamptz)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM internal.assert_service_role();

  UPDATE internal.google_calendar_connections
  SET backoff_until = p_until
  WHERE id = 1;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.set_google_calendar_backoff(timestamptz) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_google_calendar_backoff(timestamptz) TO service_role;

-- 4) Modify upsert to increment generation on reconnect

CREATE OR REPLACE FUNCTION public.upsert_google_calendar_connection(
  p_account_email text,
  p_encrypted_refresh_token text,
  p_token_iv text,
  p_actor_id uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM internal.assert_service_role();

  INSERT INTO internal.google_calendar_connections (
    id, account_email, encrypted_refresh_token, token_iv, status, last_error, generation
  )
  VALUES (
    1, lower(btrim(p_account_email)), p_encrypted_refresh_token, p_token_iv, 'connected', NULL, 1
  )
  ON CONFLICT (id) DO UPDATE
  SET account_email = excluded.account_email,
      encrypted_refresh_token = excluded.encrypted_refresh_token,
      token_iv = excluded.token_iv,
      status = 'connected',
      last_error = NULL,
      generation = internal.google_calendar_connections.generation + 1,
      backoff_until = NULL;

  PERFORM internal.log_audit_event(
    p_actor_id,
    'admin',
    'google_calendar_connected',
    'google_calendar_connections',
    '1',
    jsonb_build_object('account_email', lower(btrim(p_account_email)))
  );
END;
$$;

-- 5) Modify claim to include connection_generation

DROP FUNCTION IF EXISTS public.claim_google_calendar_sync_jobs(integer);

CREATE OR REPLACE FUNCTION public.claim_google_calendar_sync_jobs(p_limit integer DEFAULT 10)
RETURNS TABLE (
  id uuid,
  appointment_id uuid,
  revision bigint,
  operation text,
  attempts integer,
  worker_token uuid,
  connection_generation bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_connection_generation bigint;
BEGIN
  PERFORM internal.assert_service_role();

  -- Get current connection generation
  SELECT generation INTO v_connection_generation
  FROM internal.google_calendar_connections
  WHERE id = 1;

  -- If no connection, return empty
  IF v_connection_generation IS NULL THEN
    RETURN;
  END IF;

  -- Check backoff
  IF EXISTS (
    SELECT 1 FROM internal.google_calendar_connections
    WHERE id = 1 AND backoff_until > now()
  ) THEN
    RETURN;
  END IF;

  -- Claim jobs and return with connection_generation
  RETURN QUERY
  WITH ready AS (
    SELECT j.id
    FROM internal.google_calendar_sync_jobs j
    WHERE j.available_at <= now()
      AND (j.locked_until IS NULL OR j.locked_until < now())
    ORDER BY j.available_at, j.created_at, j.id
    FOR UPDATE SKIP LOCKED
    LIMIT greatest(1, least(coalesce(p_limit, 10), 25))
  ),
  updated AS (
    UPDATE internal.google_calendar_sync_jobs j
    SET attempts = j.attempts + 1,
        locked_until = now() + INTERVAL '3 minutes',
        worker_token = gen_random_uuid(),
        connection_generation = v_connection_generation
    FROM ready
    WHERE j.id = ready.id
    RETURNING j.id, j.appointment_id, j.revision, j.operation, j.attempts, j.worker_token
  )
  SELECT
    u.id,
    u.appointment_id,
    u.revision,
    u.operation,
    u.attempts,
    u.worker_token,
    v_connection_generation
  FROM updated u;
END;
$$;

-- 6) Modify completion RPCs to verify connection_generation

CREATE OR REPLACE FUNCTION public.complete_google_calendar_sync_job(
  p_job_id uuid,
  p_worker_token uuid,
  p_appointment_id uuid,
  p_revision bigint,
  p_status text,
  p_event_id text DEFAULT NULL,
  p_calendar_id text DEFAULT NULL,
  p_synced_at timestamptz DEFAULT now(),
  p_sync_error text DEFAULT NULL,
  p_connection_generation bigint DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_deleted uuid;
  v_current_generation bigint;
BEGIN
  PERFORM internal.assert_service_role();

  -- Verify connection generation if provided
  IF p_connection_generation IS NOT NULL THEN
    SELECT generation INTO v_current_generation
    FROM internal.google_calendar_connections
    WHERE id = 1;

    IF v_current_generation IS DISTINCT FROM p_connection_generation THEN
      -- Generation mismatch: job is stale, delete it without updating appointment
      DELETE FROM internal.google_calendar_sync_jobs j
      WHERE j.id = p_job_id
        AND j.worker_token = p_worker_token;
      RETURN FALSE;
    END IF;
  END IF;

  DELETE FROM internal.google_calendar_sync_jobs j
  WHERE j.id = p_job_id
    AND j.worker_token = p_worker_token
  RETURNING j.id INTO v_deleted;

  IF v_deleted IS NULL THEN
    -- Lease expired or stolen by another worker
    RETURN FALSE;
  END IF;

  IF p_status = 'cancelled' THEN
    UPDATE public.appointments
    SET google_sync_status = 'cancelled',
        google_synced_at = p_synced_at,
        google_sync_error = NULL
    WHERE id = p_appointment_id
      AND google_sync_revision = p_revision;
  ELSE
    UPDATE public.appointments
    SET google_event_id = coalesce(p_event_id, google_event_id),
        google_calendar_id = coalesce(p_calendar_id, google_calendar_id),
        google_sync_status = 'synced',
        google_synced_at = p_synced_at,
        google_sync_error = p_sync_error
    WHERE id = p_appointment_id
      AND google_sync_revision = p_revision;
  END IF;

  -- Clear backoff on success
  UPDATE internal.google_calendar_connections
  SET last_synced_at = p_synced_at,
      last_error = NULL,
      backoff_until = NULL
  WHERE id = 1;

  RETURN TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION public.reschedule_google_calendar_sync_job(
  p_job_id uuid,
  p_worker_token uuid,
  p_available_at timestamptz,
  p_last_error text,
  p_connection_generation bigint DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_updated uuid;
  v_current_generation bigint;
BEGIN
  PERFORM internal.assert_service_role();

  -- Verify connection generation if provided
  IF p_connection_generation IS NOT NULL THEN
    SELECT generation INTO v_current_generation
    FROM internal.google_calendar_connections
    WHERE id = 1;

    IF v_current_generation IS DISTINCT FROM p_connection_generation THEN
      -- Generation mismatch: job is stale, delete it
      DELETE FROM internal.google_calendar_sync_jobs j
      WHERE j.id = p_job_id
        AND j.worker_token = p_worker_token;
      RETURN FALSE;
    END IF;
  END IF;

  UPDATE internal.google_calendar_sync_jobs
  SET available_at = p_available_at,
      locked_until = NULL,
      worker_token = NULL,
      last_error = p_last_error
  WHERE id = p_job_id
    AND worker_token = p_worker_token
  RETURNING id INTO v_updated;

  RETURN v_updated IS NOT NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.fail_google_calendar_sync_job(
  p_job_id uuid,
  p_worker_token uuid,
  p_appointment_id uuid,
  p_revision bigint,
  p_error text,
  p_connection_generation bigint DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_deleted uuid;
  v_current_generation bigint;
BEGIN
  PERFORM internal.assert_service_role();

  -- Verify connection generation if provided
  IF p_connection_generation IS NOT NULL THEN
    SELECT generation INTO v_current_generation
    FROM internal.google_calendar_connections
    WHERE id = 1;

    IF v_current_generation IS DISTINCT FROM p_connection_generation THEN
      -- Generation mismatch: job is stale, delete it without updating appointment
      DELETE FROM internal.google_calendar_sync_jobs j
      WHERE j.id = p_job_id
        AND j.worker_token = p_worker_token;
      RETURN FALSE;
    END IF;
  END IF;

  DELETE FROM internal.google_calendar_sync_jobs j
  WHERE j.id = p_job_id
    AND j.worker_token = p_worker_token
  RETURNING j.id INTO v_deleted;

  IF v_deleted IS NULL THEN
    RETURN FALSE;
  END IF;

  UPDATE public.appointments
  SET google_sync_status = 'failed',
      google_sync_error = p_error
  WHERE id = p_appointment_id
    AND google_sync_revision = p_revision;

  UPDATE internal.google_calendar_connections
  SET last_error = p_error
  WHERE id = 1;

  RETURN TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION public.drop_stale_google_calendar_sync_job(
  p_job_id uuid,
  p_worker_token uuid,
  p_connection_generation bigint DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_deleted uuid;
  v_current_generation bigint;
BEGIN
  PERFORM internal.assert_service_role();

  -- Verify connection generation if provided
  IF p_connection_generation IS NOT NULL THEN
    SELECT generation INTO v_current_generation
    FROM internal.google_calendar_connections
    WHERE id = 1;

    IF v_current_generation IS DISTINCT FROM p_connection_generation THEN
      -- Generation mismatch: job is stale, delete it
      DELETE FROM internal.google_calendar_sync_jobs j
      WHERE j.id = p_job_id
        AND j.worker_token = p_worker_token;
      RETURN FALSE;
    END IF;
  END IF;

  DELETE FROM internal.google_calendar_sync_jobs j
  WHERE j.id = p_job_id
    AND j.worker_token = p_worker_token
  RETURNING j.id INTO v_deleted;

  RETURN v_deleted IS NOT NULL;
END;
$$;

-- 7) Update get_google_calendar_connection to return backoff_until

DROP FUNCTION IF EXISTS public.get_google_calendar_connection(boolean);

CREATE OR REPLACE FUNCTION public.get_google_calendar_connection(p_include_secret boolean DEFAULT FALSE)
RETURNS TABLE (
  account_email text,
  status text,
  last_synced_at timestamptz,
  last_error text,
  encrypted_refresh_token text,
  token_iv text,
  backoff_until timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM internal.assert_service_role();

  RETURN QUERY
  SELECT
    c.account_email,
    c.status,
    c.last_synced_at,
    c.last_error,
    CASE WHEN p_include_secret THEN c.encrypted_refresh_token ELSE NULL END,
    CASE WHEN p_include_secret THEN c.token_iv ELSE NULL END,
    c.backoff_until
  FROM internal.google_calendar_connections c
  WHERE c.id = 1;
END;
$$;

-- 8) Grant execute on new RPCs

DO $$
DECLARE
  v_sig text;
  v_sigs text[] := array[
    'public.disconnect_google_calendar(uuid)',
    'public.set_google_calendar_backoff(timestamptz)'
  ];
BEGIN
  FOREACH v_sig IN ARRAY v_sigs LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM public, anon, authenticated', v_sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', v_sig);
  END LOOP;
END;
$$;
