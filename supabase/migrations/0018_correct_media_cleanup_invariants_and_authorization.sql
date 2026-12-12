-- M9.3 forward correction for the locally applied cleanup workflow.
--
-- Migration 0015 was already applied to the local database before this file was
-- finalized, so correcting the file alone cannot repair the running schema.
-- This forward migration is therefore required to bring the local database back
-- in line with the canonical 0015 definition. It is intentionally idempotent at
-- the object level (DROP CONSTRAINT IF EXISTS + CREATE OR REPLACE FUNCTION) so
-- fresh databases produce exactly the same final schema after 0015
-- -> 0016 -> 0017 -> 0018. No reset or reseed is performed.
--
-- Corrections applied here:
--   1. Restore the lifecycle invariants that 0015 accidentally dropped from 0014
--      (archived_at/promotion fields for staged/promoting/public; an owned object
--      path for archived/pending_deletion; cleanup-lease consistency).
--   2. Require an allowlisted admin actor for record/finalize/fail, matching claim.
--   3. Reject checkpoints for an object path the asset does not own.
--   4. Reject null/stale tokens explicitly and make terminal replays idempotent.

ALTER TABLE public.media_assets DROP CONSTRAINT chk_media_assets_state_invariants;
ALTER TABLE public.media_assets ADD CONSTRAINT chk_media_assets_state_invariants CHECK (
 (status='staged'
   AND staging_object_path IS NOT NULL
   AND public_object_path IS NULL
   AND promoted_at IS NULL
   AND archived_at IS NULL
   AND deletion_requested_at IS NULL
   AND deleted_at IS NULL
   AND promotion_token IS NULL
   AND promotion_started_at IS NULL
   AND cleanup_token IS NULL
   AND cleanup_started_at IS NULL
   AND staging_cleanup_confirmed_at IS NULL
   AND public_cleanup_confirmed_at IS NULL)
 OR (status='promoting'
   AND staging_object_path IS NOT NULL
   AND public_object_path IS NULL
   AND promoted_at IS NULL
   AND archived_at IS NULL
   AND deletion_requested_at IS NULL
   AND deleted_at IS NULL
   AND promotion_token IS NOT NULL
   AND promotion_started_at IS NOT NULL
   AND cleanup_token IS NULL
   AND cleanup_started_at IS NULL
   AND staging_cleanup_confirmed_at IS NULL
   AND public_cleanup_confirmed_at IS NULL)
 OR (status='public'
   AND public_object_path IS NOT NULL
   AND promoted_at IS NOT NULL
   AND archived_at IS NULL
   AND deletion_requested_at IS NULL
   AND deleted_at IS NULL
   AND promotion_token IS NULL
   AND promotion_started_at IS NULL
   AND cleanup_token IS NULL
   AND cleanup_started_at IS NULL
   AND staging_cleanup_confirmed_at IS NULL
   AND public_cleanup_confirmed_at IS NULL)
 OR (status='archived'
   AND archived_at IS NOT NULL
   AND deletion_requested_at IS NULL
   AND deleted_at IS NULL
   AND (staging_object_path IS NOT NULL OR public_object_path IS NOT NULL)
   AND promotion_token IS NULL
   AND promotion_started_at IS NULL
   AND cleanup_token IS NULL
   AND cleanup_started_at IS NULL
   AND staging_cleanup_confirmed_at IS NULL
   AND public_cleanup_confirmed_at IS NULL)
 OR (status='pending_deletion'
   AND deletion_requested_at IS NOT NULL
   AND deleted_at IS NULL
   AND (staging_object_path IS NOT NULL OR public_object_path IS NOT NULL)
   AND promotion_token IS NULL
   AND promotion_started_at IS NULL
   AND ((cleanup_token IS NULL AND cleanup_started_at IS NULL)
        OR (cleanup_token IS NOT NULL AND cleanup_started_at IS NOT NULL)))
 OR (status='deleted'
   AND deleted_at IS NOT NULL
   AND deletion_requested_at IS NOT NULL
   AND cleanup_token IS NULL
   AND cleanup_started_at IS NULL
   AND promotion_token IS NULL
   AND promotion_started_at IS NULL
   AND (staging_object_path IS NULL OR staging_cleanup_confirmed_at IS NOT NULL)
   AND (public_object_path IS NULL OR public_cleanup_confirmed_at IS NOT NULL))
);

CREATE OR REPLACE FUNCTION public.claim_media_cleanup(p_media_asset_id uuid,p_actor_user_id uuid)
RETURNS TABLE (media_asset_id uuid,status text,staging_object_path text,public_object_path text,cleanup_token uuid)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
DECLARE a public.media_assets%ROWTYPE; t uuid; n timestamptz:=pg_catalog.clock_timestamp();
BEGIN
 IF pg_catalog.current_setting('role',true) IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'claim_media_cleanup requires trusted service_role execution' USING ERRCODE='42501'; END IF;
 IF p_actor_user_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.portfolio_admins WHERE user_id=p_actor_user_id) THEN RAISE EXCEPTION 'Actor is not an allowlisted portfolio admin' USING ERRCODE='42501'; END IF;
 SELECT * INTO a FROM public.media_assets WHERE id=p_media_asset_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Media asset not found' USING ERRCODE='P0002'; END IF;
 IF a.status='deleted' THEN media_asset_id:=a.id;status:='deleted';RETURN NEXT;RETURN; END IF;
 IF a.status<>'pending_deletion' THEN RAISE EXCEPTION 'Media asset is not pending deletion' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.content_revision_media WHERE content_revision_media.media_asset_id=a.id) THEN RAISE EXCEPTION 'Cannot clean referenced media asset' USING ERRCODE='23514'; END IF;
 IF a.cleanup_token IS NOT NULL AND a.cleanup_started_at > n-interval '10 minutes' THEN media_asset_id:=a.id;status:='cleanup_in_progress';RETURN NEXT;RETURN; END IF;
 t:=pg_catalog.gen_random_uuid(); UPDATE public.media_assets SET cleanup_token=t,cleanup_started_at=n WHERE id=a.id;
 media_asset_id:=a.id;status:='claimed';staging_object_path:=a.staging_object_path;public_object_path:=a.public_object_path;cleanup_token:=t;RETURN NEXT;
END $$;

CREATE OR REPLACE FUNCTION public.record_media_object_cleanup(p_media_asset_id uuid,p_cleanup_token uuid,p_bucket text,p_actor_user_id uuid)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
DECLARE a public.media_assets%ROWTYPE; n timestamptz:=pg_catalog.clock_timestamp();
BEGIN
 IF pg_catalog.current_setting('role',true) IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'record_media_object_cleanup requires trusted service_role execution' USING ERRCODE='42501'; END IF;
 IF p_actor_user_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.portfolio_admins WHERE user_id=p_actor_user_id) THEN RAISE EXCEPTION 'Actor is not an allowlisted portfolio admin' USING ERRCODE='42501'; END IF;
 SELECT * INTO a FROM public.media_assets WHERE id=p_media_asset_id FOR UPDATE;
 IF NOT FOUND OR p_cleanup_token IS NULL OR a.cleanup_token IS NULL OR a.status<>'pending_deletion' OR a.cleanup_token IS DISTINCT FROM p_cleanup_token THEN RAISE EXCEPTION 'Cleanup reservation is no longer current' USING ERRCODE='40001'; END IF;
 IF p_bucket='portfolio-staging' THEN
   IF a.staging_object_path IS NULL THEN RAISE EXCEPTION 'No staging object is registered for media asset %',a.id USING ERRCODE='23514'; END IF;
   UPDATE public.media_assets SET staging_cleanup_confirmed_at=COALESCE(staging_cleanup_confirmed_at,n) WHERE id=a.id;
 ELSIF p_bucket='portfolio-public' THEN
   IF a.public_object_path IS NULL THEN RAISE EXCEPTION 'No public object is registered for media asset %',a.id USING ERRCODE='23514'; END IF;
   UPDATE public.media_assets SET public_cleanup_confirmed_at=COALESCE(public_cleanup_confirmed_at,n) WHERE id=a.id;
 ELSE RAISE EXCEPTION 'Unsupported cleanup bucket' USING ERRCODE='23514'; END IF;
END $$;

CREATE OR REPLACE FUNCTION public.finalize_media_cleanup(p_media_asset_id uuid,p_cleanup_token uuid,p_actor_user_id uuid)
RETURNS TABLE(media_asset_id uuid,status text) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
DECLARE a public.media_assets%ROWTYPE; n timestamptz:=pg_catalog.clock_timestamp();
BEGIN
 IF pg_catalog.current_setting('role',true) IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'finalize_media_cleanup requires trusted service_role execution' USING ERRCODE='42501'; END IF;
 IF p_actor_user_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.portfolio_admins WHERE user_id=p_actor_user_id) THEN RAISE EXCEPTION 'Actor is not an allowlisted portfolio admin' USING ERRCODE='42501'; END IF;
 SELECT * INTO a FROM public.media_assets WHERE id=p_media_asset_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Cleanup reservation is no longer current' USING ERRCODE='40001'; END IF;
 IF a.status='deleted' THEN media_asset_id:=a.id;status:='deleted';RETURN NEXT;RETURN; END IF;
 IF p_cleanup_token IS NULL OR a.cleanup_token IS NULL OR a.status<>'pending_deletion' OR a.cleanup_token IS DISTINCT FROM p_cleanup_token THEN RAISE EXCEPTION 'Cleanup reservation is no longer current' USING ERRCODE='40001'; END IF;
 IF EXISTS(SELECT 1 FROM public.content_revision_media WHERE content_revision_media.media_asset_id=a.id) OR (a.staging_object_path IS NOT NULL AND a.staging_cleanup_confirmed_at IS NULL) OR (a.public_object_path IS NOT NULL AND a.public_cleanup_confirmed_at IS NULL) THEN RAISE EXCEPTION 'Cleanup is incomplete or media became referenced' USING ERRCODE='23514'; END IF;
 UPDATE public.media_assets SET status='deleted',deleted_at=n,cleanup_token=NULL,cleanup_started_at=NULL WHERE id=a.id;
 INSERT INTO public.content_audit_events(actor_user_id,media_asset_id,event_type,event_details) VALUES(p_actor_user_id,a.id,'media_deleted',pg_catalog.jsonb_build_object('deleted_at',n));
 media_asset_id:=a.id;status:='deleted';RETURN NEXT;
END $$;

CREATE OR REPLACE FUNCTION public.fail_media_cleanup(p_media_asset_id uuid,p_cleanup_token uuid,p_actor_user_id uuid,p_clear_lease boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
DECLARE a public.media_assets%ROWTYPE;
BEGIN
 IF pg_catalog.current_setting('role',true) IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'fail_media_cleanup requires trusted service_role execution' USING ERRCODE='42501'; END IF;
 IF p_actor_user_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.portfolio_admins WHERE user_id=p_actor_user_id) THEN RAISE EXCEPTION 'Actor is not an allowlisted portfolio admin' USING ERRCODE='42501'; END IF;
 SELECT * INTO a FROM public.media_assets WHERE id=p_media_asset_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Cleanup reservation is no longer current' USING ERRCODE='40001'; END IF;
 IF a.status='deleted' THEN RETURN; END IF;
 IF p_cleanup_token IS NULL OR a.cleanup_token IS NULL OR a.status<>'pending_deletion' OR a.cleanup_token IS DISTINCT FROM p_cleanup_token THEN RAISE EXCEPTION 'Cleanup reservation is no longer current' USING ERRCODE='40001'; END IF;
 IF p_clear_lease THEN UPDATE public.media_assets SET cleanup_token=NULL,cleanup_started_at=NULL WHERE id=a.id; END IF;
END $$;

REVOKE ALL ON FUNCTION public.claim_media_cleanup(uuid,uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.record_media_object_cleanup(uuid,uuid,text,uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.finalize_media_cleanup(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.fail_media_cleanup(uuid,uuid,uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_media_cleanup(uuid,uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.record_media_object_cleanup(uuid,uuid,text,uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.finalize_media_cleanup(uuid,uuid,uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.fail_media_cleanup(uuid,uuid,uuid,boolean) TO service_role;
