-- M9.3 fix: qualify content_revision_media.media_asset_id in claim_media_cleanup
-- and finalize_media_cleanup.
--
-- Both functions declare a media_asset_id output parameter. The unqualified
-- reference `media_asset_id` in their content_revision_media existence check is
-- therefore ambiguous ("could refer to either a PL/pgSQL variable or a table
-- column") and causes those RPCs to fail whenever the reference guard is reached.
-- delete_unused_media already qualifies the column; claim_media_cleanup and
-- finalize_media_cleanup are aligned with it here.
--
-- Migration 0015 is already applied locally, so this forward migration corrects
-- the running database without a reset (see migration-consistency notes).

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
 IF a.cleanup_token IS NOT NULL AND a.cleanup_started_at>n-interval '10 minutes' THEN media_asset_id:=a.id;status:='cleanup_in_progress';RETURN NEXT;RETURN; END IF;
 t:=pg_catalog.gen_random_uuid(); UPDATE public.media_assets SET cleanup_token=t,cleanup_started_at=n WHERE id=a.id;
 media_asset_id:=a.id;status:='claimed';staging_object_path:=a.staging_object_path;public_object_path:=a.public_object_path;cleanup_token:=t;RETURN NEXT;
END $$;

CREATE OR REPLACE FUNCTION public.finalize_media_cleanup(p_media_asset_id uuid,p_cleanup_token uuid,p_actor_user_id uuid)
RETURNS TABLE(media_asset_id uuid,status text) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
DECLARE a public.media_assets%ROWTYPE; n timestamptz:=pg_catalog.clock_timestamp();
BEGIN
 IF pg_catalog.current_setting('role',true) IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'finalize_media_cleanup requires trusted service_role execution' USING ERRCODE='42501'; END IF;
 SELECT * INTO a FROM public.media_assets WHERE id=p_media_asset_id FOR UPDATE;
 IF NOT FOUND OR a.status<>'pending_deletion' OR a.cleanup_token IS DISTINCT FROM p_cleanup_token THEN RAISE EXCEPTION 'Cleanup reservation is no longer current' USING ERRCODE='40001'; END IF;
 IF EXISTS(SELECT 1 FROM public.content_revision_media WHERE content_revision_media.media_asset_id=a.id) OR (a.staging_object_path IS NOT NULL AND a.staging_cleanup_confirmed_at IS NULL) OR (a.public_object_path IS NOT NULL AND a.public_cleanup_confirmed_at IS NULL) THEN RAISE EXCEPTION 'Cleanup is incomplete or media became referenced' USING ERRCODE='23514'; END IF;
 UPDATE public.media_assets SET status='deleted',deleted_at=n,cleanup_token=NULL,cleanup_started_at=NULL WHERE id=a.id;
 INSERT INTO public.content_audit_events(actor_user_id,media_asset_id,event_type,event_details) VALUES(p_actor_user_id,a.id,'media_deleted',pg_catalog.jsonb_build_object('deleted_at',n));
 media_asset_id:=a.id;status:='deleted';RETURN NEXT;
END $$;