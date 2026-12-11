-- M8.5 corrective migration.  Do not alter 0012: it may already be recorded
-- in a deployed database.  A restore must be all-or-nothing; it must never
-- discard an archived item's publication pointers to work around a collision.

CREATE OR REPLACE FUNCTION public.restore_content_item(
  p_content_item_id uuid,
  p_actor_user_id uuid DEFAULT NULL
)
RETURNS TABLE (
  content_item_id uuid,
  restored_at timestamptz,
  slug_cleared boolean
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_item public.content_items%ROWTYPE;
  v_actor_id uuid;
  v_now timestamptz;
  v_is_singleton boolean;
BEGIN
  IF NOT (SELECT private.is_portfolio_admin())
     AND pg_catalog.current_setting('role', true) IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Only an authorized portfolio admin may restore archived content'
      USING ERRCODE = '42501';
  END IF;

  v_actor_id := COALESCE(p_actor_user_id, (SELECT auth.uid()));

  -- Serialise concurrent archive/restore calls for this item.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('archive-restore:item:' || p_content_item_id::text, 0)
  );

  SELECT * INTO v_item
    FROM public.content_items ci
   WHERE ci.id = p_content_item_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Content item % not found', p_content_item_id USING ERRCODE = 'P0002';
  END IF;
  IF v_item.archived_at IS NULL THEN
    RAISE EXCEPTION 'Content item % is not archived and cannot be restored', p_content_item_id
      USING ERRCODE = '23514';
  END IF;

  -- Lock each uniqueness namespace before checking it.  This prevents two
  -- concurrent restores from both passing a preflight check and racing an index.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('archive-restore:type:' || v_item.content_type, 0)
  );
  IF v_item.draft_slug IS NOT NULL THEN
    PERFORM pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('archive-restore:draft:' || v_item.content_type || ':' || v_item.draft_slug, 0)
    );
  END IF;
  IF v_item.published_slug IS NOT NULL AND v_item.published_revision_id IS NOT NULL THEN
    PERFORM pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('archive-restore:published:' || v_item.content_type || ':' || v_item.published_slug, 0)
    );
  END IF;

  v_is_singleton := v_item.content_type IN ('profile', 'site_settings', 'section_configuration');
  IF v_is_singleton AND EXISTS (
    SELECT 1 FROM public.content_items ci
     WHERE ci.content_type = v_item.content_type AND ci.archived_at IS NULL AND ci.id <> v_item.id
  ) THEN
    RAISE EXCEPTION 'Cannot restore content item %: an active singleton % already exists',
      p_content_item_id, v_item.content_type USING ERRCODE = '23505';
  END IF;

  IF v_item.draft_slug IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.content_items ci
     WHERE ci.content_type = v_item.content_type AND ci.draft_slug = v_item.draft_slug
       AND ci.archived_at IS NULL AND ci.id <> v_item.id
  ) THEN
    RAISE EXCEPTION 'Cannot restore content item %: active item already uses draft slug %',
      p_content_item_id, v_item.draft_slug USING ERRCODE = '23505';
  END IF;

  IF v_item.published_slug IS NOT NULL AND v_item.published_revision_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.content_items ci
     WHERE ci.content_type = v_item.content_type AND ci.published_slug = v_item.published_slug
       AND ci.published_revision_id IS NOT NULL AND ci.archived_at IS NULL AND ci.id <> v_item.id
  ) THEN
    RAISE EXCEPTION 'Cannot restore content item %: active item already uses published slug %',
      p_content_item_id, v_item.published_slug USING ERRCODE = '23505';
  END IF;

  -- The retired-slug trigger also applies when archived_at changes.  Report it
  -- explicitly before the update, preserving a clear RPC contract.
  IF (v_item.published_slug IS NOT NULL OR v_item.draft_slug IS NOT NULL) AND EXISTS (
    SELECT 1 FROM public.content_slug_redirects r
     WHERE r.content_type = v_item.content_type
       AND (r.old_slug = v_item.published_slug OR (r.content_item_id IS DISTINCT FROM v_item.id AND r.old_slug = v_item.draft_slug))
  ) THEN
    RAISE EXCEPTION 'Cannot restore content item %: a retained slug is now reserved by a redirect',
      p_content_item_id USING ERRCODE = '23505';
  END IF;

  v_now := pg_catalog.clock_timestamp();
  UPDATE public.content_items ci
     SET archived_at = NULL,
         -- Archive intentionally turned this off; restore never makes content public.
         published_is_enabled = false,
         updated_by = COALESCE(v_actor_id, ci.updated_by)
   WHERE ci.id = p_content_item_id;

  INSERT INTO public.content_audit_events (actor_user_id, content_item_id, event_type, event_details)
  VALUES (
    v_actor_id, p_content_item_id, 'content_restored',
    pg_catalog.jsonb_build_object(
      'content_type', v_item.content_type,
      'had_draft_rev', (v_item.draft_revision_id IS NOT NULL),
      'had_published_rev', (v_item.published_revision_id IS NOT NULL),
      'previous_archived_at', v_item.archived_at,
      'published_is_enabled_after_restore', false
    )
  );

  content_item_id := p_content_item_id;
  restored_at := v_now;
  slug_cleared := false; -- retained for the 0012 RPC response contract.
  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.restore_content_item(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.restore_content_item(uuid, uuid) TO authenticated, service_role;
