-- M7.5 Migration 0010: Database-backed snapshot publish coordination, active manifest
-- state tracking, and service-role-only distributed locking RPCs.

CREATE TABLE public.portfolio_publish_state (
  id integer PRIMARY KEY DEFAULT 1,
  snapshot_generation bigint NOT NULL DEFAULT 0,
  publish_lock_token uuid,
  publish_lock_expires_at timestamptz,
  active_snapshot_path text,
  active_snapshot_sha256 text,
  active_snapshot_byte_size integer,
  active_snapshot_project_count integer,
  active_manifest_updated_at timestamptz,
  last_deploy_status text NOT NULL DEFAULT 'not_configured',
  last_deploy_requested_at timestamptz,
  last_deploy_error text,
  last_publish_actor_id uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),

  CONSTRAINT chk_portfolio_publish_state_singleton CHECK (id = 1),
  CONSTRAINT chk_portfolio_publish_state_generation CHECK (snapshot_generation >= 0),
  CONSTRAINT chk_portfolio_publish_state_sha256 CHECK (
    active_snapshot_sha256 IS NULL OR active_snapshot_sha256 ~ '^[0-9a-f]{64}$'
  ),
  CONSTRAINT chk_portfolio_publish_state_byte_size CHECK (
    active_snapshot_byte_size IS NULL
    OR (active_snapshot_byte_size > 0 AND active_snapshot_byte_size <= 2097152)
  ),
  CONSTRAINT chk_portfolio_publish_state_project_count CHECK (
    active_snapshot_project_count IS NULL OR active_snapshot_project_count >= 1
  ),
  CONSTRAINT chk_portfolio_publish_state_deploy_status CHECK (
    last_deploy_status IN ('not_configured', 'disabled', 'requested', 'failed')
  )
);

COMMENT ON TABLE public.portfolio_publish_state IS
  'Singleton DB-backed snapshot generation counter, active manifest state, and TTL publish lock.';

INSERT INTO public.portfolio_publish_state (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

CREATE TRIGGER trg_portfolio_publish_state_updated_at
  BEFORE UPDATE ON public.portfolio_publish_state
  FOR EACH ROW
  EXECUTE FUNCTION private.set_updated_at();

ALTER TABLE public.portfolio_publish_state ENABLE ROW LEVEL SECURITY;

CREATE POLICY portfolio_publish_state_owner_select
  ON public.portfolio_publish_state
  FOR SELECT
  TO authenticated
  USING ((SELECT private.is_portfolio_admin()));

REVOKE ALL ON TABLE public.portfolio_publish_state FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.portfolio_publish_state FROM authenticated;
GRANT SELECT ON TABLE public.portfolio_publish_state TO authenticated;
GRANT ALL ON TABLE public.portfolio_publish_state TO service_role;

-- Acquire monotonic generation + TTL lock across concurrent Edge publishing calls.
CREATE OR REPLACE FUNCTION public.acquire_snapshot_publish_lock(
  p_ttl_seconds integer DEFAULT 45
)
RETURNS TABLE (
  lock_token uuid,
  snapshot_generation bigint
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_state public.portfolio_publish_state%ROWTYPE;
  v_now timestamptz;
  v_lock_token uuid;
  v_next_generation bigint;
BEGIN
  IF pg_catalog.current_setting('role', true) IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'acquire_snapshot_publish_lock requires trusted service_role execution'
      USING ERRCODE = '42501';
  END IF;

  IF p_ttl_seconds IS NULL OR p_ttl_seconds < 5 OR p_ttl_seconds > 300 THEN
    RAISE EXCEPTION 'p_ttl_seconds must be between 5 and 300'
      USING ERRCODE = '23514';
  END IF;

  INSERT INTO public.portfolio_publish_state (id)
  VALUES (1)
  ON CONFLICT (id) DO NOTHING;

  SELECT *
    INTO v_state
    FROM public.portfolio_publish_state pps
   WHERE pps.id = 1
     FOR UPDATE;

  v_now := pg_catalog.clock_timestamp();

  IF v_state.publish_lock_token IS NOT NULL
     AND v_state.publish_lock_expires_at IS NOT NULL
     AND v_state.publish_lock_expires_at > v_now THEN
    RAISE EXCEPTION 'Snapshot publishing lock is active (generation %); retry after completion',
      v_state.snapshot_generation
      USING ERRCODE = '40001';
  END IF;

  v_lock_token := pg_catalog.gen_random_uuid();
  v_next_generation := v_state.snapshot_generation + 1;

  UPDATE public.portfolio_publish_state pps
     SET publish_lock_token = v_lock_token,
         publish_lock_expires_at = v_now + pg_catalog.make_interval(secs => p_ttl_seconds),
         snapshot_generation = v_next_generation
   WHERE pps.id = 1;

  lock_token := v_lock_token;
  snapshot_generation := v_next_generation;
  RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_snapshot_publish_lock(
  p_lock_token uuid,
  p_actor_user_id uuid DEFAULT NULL,
  p_manifest_updated boolean DEFAULT false,
  p_snapshot_path text DEFAULT NULL,
  p_snapshot_sha256 text DEFAULT NULL,
  p_snapshot_byte_size integer DEFAULT NULL,
  p_project_count integer DEFAULT NULL,
  p_deploy_status text DEFAULT NULL,
  p_deploy_requested_at timestamptz DEFAULT NULL,
  p_deploy_error text DEFAULT NULL
)
RETURNS TABLE (
  snapshot_generation bigint,
  active_snapshot_path text,
  active_snapshot_sha256 text,
  active_manifest_updated_at timestamptz,
  last_deploy_status text
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_state public.portfolio_publish_state%ROWTYPE;
  v_now timestamptz;
BEGIN
  IF pg_catalog.current_setting('role', true) IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'complete_snapshot_publish_lock requires trusted service_role execution'
      USING ERRCODE = '42501';
  END IF;

  IF p_lock_token IS NULL THEN
    RAISE EXCEPTION 'p_lock_token is required'
      USING ERRCODE = '23514';
  END IF;

  SELECT *
    INTO v_state
    FROM public.portfolio_publish_state pps
   WHERE pps.id = 1
     FOR UPDATE;

  IF NOT FOUND OR v_state.publish_lock_token IS DISTINCT FROM p_lock_token THEN
    RAISE EXCEPTION 'Snapshot publish lock has expired or was superseded'
      USING ERRCODE = '40001';
  END IF;

  v_now := pg_catalog.clock_timestamp();

  UPDATE public.portfolio_publish_state pps
     SET publish_lock_token = NULL,
         publish_lock_expires_at = NULL,
         active_snapshot_path = CASE WHEN p_manifest_updated THEN p_snapshot_path ELSE pps.active_snapshot_path END,
         active_snapshot_sha256 = CASE WHEN p_manifest_updated THEN p_snapshot_sha256 ELSE pps.active_snapshot_sha256 END,
         active_snapshot_byte_size = CASE WHEN p_manifest_updated THEN p_snapshot_byte_size ELSE pps.active_snapshot_byte_size END,
         active_snapshot_project_count = CASE WHEN p_manifest_updated THEN p_project_count ELSE pps.active_snapshot_project_count END,
         active_manifest_updated_at = CASE WHEN p_manifest_updated THEN v_now ELSE pps.active_manifest_updated_at END,
         last_deploy_status = COALESCE(p_deploy_status, pps.last_deploy_status),
         last_deploy_requested_at = CASE
           WHEN p_deploy_status = 'requested' THEN COALESCE(p_deploy_requested_at, v_now)
           ELSE pps.last_deploy_requested_at
         END,
         last_deploy_error = CASE
           WHEN p_deploy_status = 'failed' THEN p_deploy_error
           WHEN p_deploy_status IS NOT NULL THEN NULL
           ELSE pps.last_deploy_error
         END,
         last_publish_actor_id = COALESCE(p_actor_user_id, pps.last_publish_actor_id)
   WHERE pps.id = 1
  RETURNING
    pps.snapshot_generation,
    pps.active_snapshot_path,
    pps.active_snapshot_sha256,
    pps.active_manifest_updated_at,
    pps.last_deploy_status
    INTO
      snapshot_generation,
      active_snapshot_path,
      active_snapshot_sha256,
      active_manifest_updated_at,
      last_deploy_status;

  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.acquire_snapshot_publish_lock(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.complete_snapshot_publish_lock(uuid, uuid, boolean, text, text, integer, integer, text, timestamptz, text) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.acquire_snapshot_publish_lock(integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.complete_snapshot_publish_lock(uuid, uuid, boolean, text, text, integer, integer, text, timestamptz, text) TO service_role;
