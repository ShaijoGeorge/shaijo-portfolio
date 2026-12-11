-- M9.3: durable, service-role-only physical media cleanup.
ALTER TABLE public.media_assets
  ADD COLUMN cleanup_token uuid,
  ADD COLUMN cleanup_started_at timestamptz,
  ADD COLUMN staging_cleanup_confirmed_at timestamptz,
  ADD COLUMN public_cleanup_confirmed_at timestamptz,
  ADD COLUMN deleted_at timestamptz;

-- A link obtains a compatible key-share lock so a deletion reservation cannot race a new link.
-- The link trigger is the only place that can create references, so it must reject both
-- pending-deletion and terminal deleted assets after waiting for any in-flight cleanup lock.
CREATE OR REPLACE FUNCTION private.enforce_content_revision_media_integrity()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE v_content_type text; v_mime_type text; v_media_status text;
BEGIN
  SELECT ci.content_type INTO v_content_type FROM public.content_revisions cr JOIN public.content_items ci ON ci.id=cr.content_item_id WHERE cr.id=NEW.revision_id;
  IF v_content_type IS NULL THEN RAISE EXCEPTION 'content_revision_media.revision_id (%) does not resolve to a content item', NEW.revision_id USING ERRCODE='23514'; END IF;
  SELECT ma.mime_type,ma.status INTO v_mime_type,v_media_status FROM public.media_assets ma WHERE ma.id=NEW.media_asset_id FOR KEY SHARE;
  IF v_mime_type IS NULL THEN RAISE EXCEPTION 'content_revision_media.media_asset_id (%) does not exist', NEW.media_asset_id USING ERRCODE='23514'; END IF;
  IF v_media_status IN ('pending_deletion','deleted') OR (v_media_status='archived' AND (TG_OP='INSERT' OR NEW.media_asset_id IS DISTINCT FROM OLD.media_asset_id)) THEN RAISE EXCEPTION 'Cannot link % media asset (%) to content revision %',v_media_status,NEW.media_asset_id,NEW.revision_id USING ERRCODE='23514'; END IF;
  IF NEW.usage_role IN ('portrait','hero','cv_document') AND v_content_type<>'profile' THEN RAISE EXCEPTION 'usage_role % is only valid for profile revisions (got %)',NEW.usage_role,v_content_type USING ERRCODE='23514'; END IF;
  IF NEW.usage_role IN ('project_cover','project_gallery','project_social') AND v_content_type<>'project' THEN RAISE EXCEPTION 'usage_role % is only valid for project revisions (got %)',NEW.usage_role,v_content_type USING ERRCODE='23514'; END IF;
  IF NEW.usage_role='site_social' AND v_content_type<>'site_settings' THEN RAISE EXCEPTION 'usage_role site_social is only valid for site_settings revisions (got %)',v_content_type USING ERRCODE='23514'; END IF;
  IF NEW.usage_role='certificate' AND v_content_type<>'certification' THEN RAISE EXCEPTION 'usage_role certificate is only valid for certification revisions (got %)',v_content_type USING ERRCODE='23514'; END IF;
  IF NEW.usage_role='cv_document' AND v_mime_type<>'application/pdf' THEN RAISE EXCEPTION 'usage_role cv_document requires application/pdf media (got %)',v_mime_type USING ERRCODE='23514'; END IF;
  IF NEW.usage_role IN ('portrait','hero','project_cover','project_gallery','project_social','site_social') AND v_mime_type NOT IN ('image/webp','image/png','image/jpeg') THEN RAISE EXCEPTION 'usage_role % requires image media (got %)',NEW.usage_role,v_mime_type USING ERRCODE='23514'; END IF;
  RETURN NEW;
END; $$;

ALTER TABLE public.media_assets DROP CONSTRAINT chk_media_assets_status;
ALTER TABLE public.media_assets ADD CONSTRAINT chk_media_assets_status CHECK (status IN ('staged','promoting','public','archived','pending_deletion','deleted'));

-- Preserve every invariant from 0014 and add the cleanup-state invariants. In particular:
--   * a non-deleted asset never carries a cleanup lease or cleanup confirmation;
--   * a pending-deletion asset still owns at least one storage object and cannot carry a
--     promotion reservation;
--   * a deleted tombstone owns no cleanup lease and has confirmed every object it retains.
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

-- Claim a cleanup lease. The row lock serialises this against content_revision_media inserts
-- (which take FOR KEY SHARE) and against delete_unused_media (which takes FOR UPDATE).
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

-- Record that the caller has confirmed deletion of one concrete storage object. A checkpoint is
-- only accepted for the current lease and only when the asset actually owns that object path.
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

-- Finalize only when no revision still references the asset and every applicable object has a
-- confirmation. Replays against an already terminal deleted tombstone are idempotent.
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

-- Release a failed cleanup lease so the next worker can retry. A stale token can never release
-- or otherwise mutate a newer reservation.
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

-- Replace the request transition so promotion/deleted rows cannot be repurposed for cleanup.
-- The previous status is captured before the UPDATE so the audit event is truthful.
CREATE OR REPLACE FUNCTION public.delete_unused_media(p_media_asset_id uuid,p_actor_user_id uuid DEFAULT NULL)
RETURNS TABLE(media_asset_id uuid,status text,staging_object_path text,public_object_path text,deletion_requested_at timestamptz)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
DECLARE a public.media_assets%ROWTYPE; actor uuid; n timestamptz:=pg_catalog.clock_timestamp(); prev_status text;
BEGIN
 IF pg_catalog.current_setting('role',true) IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'delete_unused_media requires trusted service_role execution' USING ERRCODE='42501'; END IF;
 actor:=COALESCE(p_actor_user_id,(SELECT auth.uid()));
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.portfolio_admins WHERE user_id=actor) THEN RAISE EXCEPTION 'Actor is not an allowlisted portfolio admin' USING ERRCODE='42501'; END IF;
 SELECT * INTO a FROM public.media_assets WHERE id=p_media_asset_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Media asset not found' USING ERRCODE='P0002'; END IF;
 IF a.status='deleted' OR a.status='promoting' THEN RAISE EXCEPTION 'Media asset is not eligible for deletion request' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.content_revision_media WHERE content_revision_media.media_asset_id=a.id) THEN RAISE EXCEPTION 'Cannot mark media asset % for deletion while referenced by content revisions',a.id USING ERRCODE='23514'; END IF;
 IF a.status<>'pending_deletion' THEN
   prev_status := a.status;
   UPDATE public.media_assets SET status='pending_deletion',deletion_requested_at=n,cleanup_token=NULL,cleanup_started_at=NULL,staging_cleanup_confirmed_at=NULL,public_cleanup_confirmed_at=NULL WHERE id=a.id RETURNING * INTO a;
   INSERT INTO public.content_audit_events(actor_user_id,media_asset_id,event_type,event_details) VALUES(actor,a.id,'media_deletion_requested',pg_catalog.jsonb_build_object('previous_status',prev_status));
 END IF;
 media_asset_id:=a.id;status:=a.status;staging_object_path:=a.staging_object_path;public_object_path:=a.public_object_path;deletion_requested_at:=a.deletion_requested_at;RETURN NEXT;
END $$;
