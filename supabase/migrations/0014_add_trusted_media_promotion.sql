-- M9.2: trusted, service-role-only promotion from private staging to portfolio-public.
-- The lease is deliberately longer than the Edge Function work budget. A replaced token can
-- never complete or reset a newer reservation; deterministic destination keys make recovery safe.

ALTER TABLE public.media_assets
  ADD COLUMN promotion_token uuid,
  ADD COLUMN promotion_started_at timestamptz,
  ADD COLUMN verified_at timestamptz;


ALTER TABLE public.media_assets DROP CONSTRAINT chk_media_assets_status;
ALTER TABLE public.media_assets
  ADD CONSTRAINT chk_media_assets_status CHECK (status IN ('staged', 'promoting', 'public', 'archived', 'pending_deletion'));

ALTER TABLE public.media_assets DROP CONSTRAINT chk_media_assets_state_invariants;
ALTER TABLE public.media_assets
  ADD CONSTRAINT chk_media_assets_state_invariants CHECK (
    (status = 'staged' AND staging_object_path IS NOT NULL AND public_object_path IS NULL AND promoted_at IS NULL
      AND archived_at IS NULL AND deletion_requested_at IS NULL AND promotion_token IS NULL AND promotion_started_at IS NULL)
    OR (status = 'promoting' AND staging_object_path IS NOT NULL AND public_object_path IS NULL AND promoted_at IS NULL
      AND archived_at IS NULL AND deletion_requested_at IS NULL AND promotion_token IS NOT NULL AND promotion_started_at IS NOT NULL)
    OR (status = 'public' AND public_object_path IS NOT NULL AND promoted_at IS NOT NULL
      AND archived_at IS NULL AND deletion_requested_at IS NULL AND promotion_token IS NULL AND promotion_started_at IS NULL)
    OR (status = 'archived' AND archived_at IS NOT NULL AND deletion_requested_at IS NULL
      AND (staging_object_path IS NOT NULL OR public_object_path IS NOT NULL))
    OR (status = 'pending_deletion' AND deletion_requested_at IS NOT NULL
      AND (staging_object_path IS NOT NULL OR public_object_path IS NOT NULL))
  );

ALTER TABLE public.content_audit_events DROP CONSTRAINT IF EXISTS chk_content_audit_events_type;
ALTER TABLE public.content_audit_events ADD CONSTRAINT chk_content_audit_events_type CHECK (event_type IN (
  'content_published','content_unpublished','content_archived','content_restored',
  'media_promoted','media_archived','media_deletion_requested','media_deleted',
  'media_promotion_started','media_promotion_failed'
));

CREATE OR REPLACE FUNCTION public.reserve_media_promotion(p_media_asset_id uuid, p_actor_user_id uuid)
RETURNS TABLE (media_asset_id uuid, status text, staging_object_path text, original_filename text, promotion_token uuid)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_asset public.media_assets%ROWTYPE; v_token uuid; v_now timestamptz := pg_catalog.clock_timestamp();
BEGIN
  IF pg_catalog.current_setting('role', true) IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'reserve_media_promotion requires trusted service_role execution' USING ERRCODE = '42501'; END IF;
  IF p_actor_user_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.portfolio_admins WHERE user_id = p_actor_user_id) THEN RAISE EXCEPTION 'Actor is not an allowlisted portfolio admin' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_asset FROM public.media_assets WHERE id = p_media_asset_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Media asset not found' USING ERRCODE = 'P0002'; END IF;
  IF v_asset.status = 'public' THEN media_asset_id:=v_asset.id; status:='public'; staging_object_path:=NULL; original_filename:=NULL; promotion_token:=NULL; RETURN NEXT; RETURN; END IF;
  IF v_asset.status = 'promoting' AND v_asset.promotion_started_at > v_now - interval '10 minutes' THEN
    media_asset_id:=v_asset.id; status:='promoting'; staging_object_path:=NULL; original_filename:=NULL; promotion_token:=NULL; RETURN NEXT; RETURN;
  END IF;
  IF v_asset.status NOT IN ('staged','promoting') THEN RAISE EXCEPTION 'Media asset is not eligible for promotion' USING ERRCODE = '23514'; END IF;
  v_token := pg_catalog.gen_random_uuid();
  UPDATE public.media_assets SET status='promoting', promotion_token=v_token, promotion_started_at=v_now WHERE id=v_asset.id;
  INSERT INTO public.content_audit_events(actor_user_id,media_asset_id,event_type,event_details)
    VALUES (p_actor_user_id,v_asset.id,'media_promotion_started',pg_catalog.jsonb_build_object('attempt_at',v_now));
  media_asset_id:=v_asset.id; status:='reserved'; staging_object_path:=v_asset.staging_object_path; original_filename:=v_asset.original_filename; promotion_token:=v_token; RETURN NEXT;
END; $$;

CREATE OR REPLACE FUNCTION public.complete_media_promotion(p_media_asset_id uuid, p_promotion_token uuid, p_public_object_path text, p_mime_type text, p_byte_size bigint, p_width integer, p_height integer, p_checksum_sha256 text, p_actor_user_id uuid)
RETURNS TABLE (media_asset_id uuid, status text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_asset public.media_assets%ROWTYPE; v_now timestamptz := pg_catalog.clock_timestamp();
BEGIN
  IF pg_catalog.current_setting('role', true) IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'complete_media_promotion requires trusted service_role execution' USING ERRCODE = '42501'; END IF;
  IF p_actor_user_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.portfolio_admins WHERE user_id=p_actor_user_id) THEN RAISE EXCEPTION 'Actor is not an allowlisted portfolio admin' USING ERRCODE='42501'; END IF;
  SELECT * INTO v_asset FROM public.media_assets WHERE id=p_media_asset_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Media asset not found' USING ERRCODE='P0002'; END IF;
  IF v_asset.status='public' THEN media_asset_id:=v_asset.id; status:='public'; RETURN NEXT; RETURN; END IF;
  IF v_asset.status<>'promoting' OR v_asset.promotion_token IS DISTINCT FROM p_promotion_token THEN RAISE EXCEPTION 'Promotion reservation is no longer current' USING ERRCODE='40001'; END IF;
  UPDATE public.media_assets SET status='public', public_object_path=p_public_object_path, mime_type=p_mime_type, byte_size=p_byte_size, width=p_width, height=p_height, checksum_sha256=p_checksum_sha256, promoted_at=v_now, verified_at=v_now, promotion_token=NULL, promotion_started_at=NULL WHERE id=v_asset.id;
  INSERT INTO public.content_audit_events(actor_user_id,media_asset_id,event_type,event_details) VALUES (p_actor_user_id,v_asset.id,'media_promoted',pg_catalog.jsonb_build_object('verified_at',v_now));
  media_asset_id:=v_asset.id; status:='public'; RETURN NEXT;
END; $$;

CREATE OR REPLACE FUNCTION public.fail_media_promotion(p_media_asset_id uuid, p_promotion_token uuid, p_actor_user_id uuid, p_reset_to_staged boolean DEFAULT true)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_asset public.media_assets%ROWTYPE;
BEGIN
  IF pg_catalog.current_setting('role', true) IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'fail_media_promotion requires trusted service_role execution' USING ERRCODE='42501'; END IF;
  IF p_actor_user_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.portfolio_admins WHERE user_id=p_actor_user_id) THEN RAISE EXCEPTION 'Actor is not an allowlisted portfolio admin' USING ERRCODE='42501'; END IF;
  SELECT * INTO v_asset FROM public.media_assets WHERE id=p_media_asset_id FOR UPDATE;
  IF NOT FOUND OR v_asset.status<>'promoting' OR v_asset.promotion_token IS DISTINCT FROM p_promotion_token THEN RAISE EXCEPTION 'Promotion reservation is no longer current' USING ERRCODE='40001'; END IF;
  IF p_reset_to_staged THEN UPDATE public.media_assets SET status='staged',promotion_token=NULL,promotion_started_at=NULL WHERE id=v_asset.id; END IF;
  INSERT INTO public.content_audit_events(actor_user_id,media_asset_id,event_type,event_details) VALUES (p_actor_user_id,v_asset.id,'media_promotion_failed',pg_catalog.jsonb_build_object('recoverable',NOT p_reset_to_staged));
END; $$;

REVOKE ALL ON FUNCTION public.reserve_media_promotion(uuid,uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.complete_media_promotion(uuid,uuid,text,text,bigint,integer,integer,text,uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fail_media_promotion(uuid,uuid,uuid,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_media_promotion(uuid,uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.complete_media_promotion(uuid,uuid,text,text,bigint,integer,integer,text,uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.fail_media_promotion(uuid,uuid,uuid,boolean) TO service_role;
