-- M9.3 fix: preserve original status in media_deletion_requested audit event.
-- The previous migration's delete_unused_media function recorded 'pending_deletion'
-- as the previous_status because it read the updated row. Capture the actual
-- previous status before the transition.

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