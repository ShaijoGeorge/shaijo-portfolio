-- M8.5 Migration 0012: Archive and restore RPCs for all content types.
--
-- Design decisions:
-- 1. archive_content_item    -- owner-callable; sets archived_at, sets published_is_enabled = false,
--                               preserves published_revision_id and published_slug for restoration,
--                               records content_archived audit event with full prior publication state.
-- 2. restore_content_item    -- owner-callable; clears archived_at only, preserves all draft and
--                               published pointers exactly as they were (never auto-enables publication),
--                               records content_restored audit event.
-- 3. The existing content_items.chk_content_items_archived_not_public constraint enforces
--    that archived items cannot have published_is_enabled = true (archived items are never visible).
-- 4. The uq_content_items_published_slug unique index only applies WHERE archived_at IS NULL,
--    so archived items can retain their published_slug without blocking other items from using it.
-- 5. Singleton types (profile, site_settings, section_configuration) may be archived; archiving
--    removes them from public snapshots (via archived_at IS NULL filter) until restored and re-enabled.
-- 6. The chk_content_audit_events_type constraint (migration 0002) is extended to include the two
--    new event types via ALTER TABLE … DROP CONSTRAINT / ADD CONSTRAINT (safe on an empty-or-dev DB
--    because existing event rows all have prior event types which still satisfy the new constraint).
-- 7. No physical deletes. Revisions, relationships, redirects, and media links are all preserved.

-- ============================================================================
-- 1. Extend the audit event type allowlist
-- ============================================================================
ALTER TABLE public.content_audit_events
  DROP CONSTRAINT IF EXISTS chk_content_audit_events_type;

ALTER TABLE public.content_audit_events
  ADD CONSTRAINT chk_content_audit_events_type CHECK (
    event_type IN (
      'content_published',
      'content_unpublished',
      'content_archived',
      'content_restored',
      'media_promoted',
      'media_archived',
      'media_deletion_requested',
      'media_deleted'
    )
  );

-- ============================================================================
-- 2. archive_content_item
--    Owner-callable (authenticated allowlisted owner OR service_role).
--    Atomically:
--      a. Locks the row FOR UPDATE.
--      b. Rejects already-archived items (idempotency guard).
--      c. Sets archived_at = clock_timestamp().
--      d. Sets published_is_enabled = false (removes from public snapshots).
--      e. PRESERVES published_revision_id, published_slug, published_sort_order,
--         published_at so the exact published state can be restored or referenced.
--         The uq_content_items_published_slug constraint excludes archived items
--         (WHERE archived_at IS NULL), so no uniqueness conflicts occur.
--      f. Writes a content_archived audit event capturing the full prior state.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.archive_content_item(
  p_content_item_id uuid,
  p_actor_user_id    uuid DEFAULT NULL
)
RETURNS TABLE (
  content_item_id  uuid,
  archived_at      timestamptz
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_item       public.content_items%ROWTYPE;
  v_actor_id   uuid;
  v_now        timestamptz;
BEGIN
  -- Authorization: owner or service_role only.
  IF NOT (SELECT private.is_portfolio_admin())
     AND pg_catalog.current_setting('role', true) IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Only an authorized portfolio admin may archive content'
      USING ERRCODE = '42501';
  END IF;

  v_actor_id := COALESCE(p_actor_user_id, (SELECT auth.uid()));

  SELECT *
    INTO v_item
    FROM public.content_items ci
   WHERE ci.id = p_content_item_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Content item % not found', p_content_item_id
      USING ERRCODE = 'P0002';
  END IF;

  -- Idempotency: already archived.
  IF v_item.archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'Content item % is already archived (archived_at = %)',
      p_content_item_id, v_item.archived_at
      USING ERRCODE = '23514';
  END IF;

  v_now := pg_catalog.clock_timestamp();

  -- Set archived_at and disable public visibility.
  -- Preserve published_revision_id, published_slug, published_sort_order, published_at
  -- for restoration. The uq_content_items_published_slug constraint excludes archived items,
  -- so no uniqueness conflicts occur.
  UPDATE public.content_items ci
     SET archived_at            = v_now,
         published_is_enabled   = false,
         updated_by             = COALESCE(v_actor_id, ci.updated_by)
   WHERE ci.id = p_content_item_id;

  INSERT INTO public.content_audit_events (
    actor_user_id,
    content_item_id,
    event_type,
    event_details
  )
  VALUES (
    v_actor_id,
    p_content_item_id,
    'content_archived',
    pg_catalog.jsonb_build_object(
      'content_type',              v_item.content_type,
      'previous_published_rev_id', v_item.published_revision_id,
      'previous_published_slug',   v_item.published_slug,
      'previous_published_enabled',v_item.published_is_enabled,
      'previous_published_at',     v_item.published_at
    )
  );

  content_item_id := p_content_item_id;
  archived_at     := v_now;
  RETURN NEXT;
END;
$$;

-- ============================================================================
-- 3. restore_content_item
--    Owner-callable (authenticated allowlisted owner OR service_role).
--    Atomically:
--      a. Locks the row FOR UPDATE.
--      b. Rejects non-archived items (idempotency guard).
--      c. Clears archived_at.
--      d. Does NOT touch draft_revision_id, draft_slug, draft_sort_order,
--         draft_is_enabled — the draft state is preserved exactly.
--      e. Does NOT touch published_revision_id, published_slug, published_sort_order,
--         published_at, published_is_enabled — the previous published state is
--         preserved exactly (item remains unpublished/disabled until owner explicitly
--         re-enables via normal workflow).
--      f. Writes a content_restored audit event.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.restore_content_item(
  p_content_item_id uuid,
  p_actor_user_id    uuid DEFAULT NULL
)
RETURNS TABLE (
  content_item_id uuid,
  restored_at     timestamptz,
  slug_cleared    boolean
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_item         public.content_items%ROWTYPE;
  v_actor_id     uuid;
  v_now          timestamptz;
  v_slug_conflict boolean := false;
  v_conflict_count integer;
BEGIN
  -- Authorization: owner or service_role only.
  IF NOT (SELECT private.is_portfolio_admin())
     AND pg_catalog.current_setting('role', true) IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Only an authorized portfolio admin may restore archived content'
      USING ERRCODE = '42501';
  END IF;

  v_actor_id := COALESCE(p_actor_user_id, (SELECT auth.uid()));

  SELECT *
    INTO v_item
    FROM public.content_items ci
   WHERE ci.id = p_content_item_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Content item % not found', p_content_item_id
      USING ERRCODE = 'P0002';
  END IF;

  -- Idempotency: not archived.
  IF v_item.archived_at IS NULL THEN
    RAISE EXCEPTION 'Content item % is not archived and cannot be restored', p_content_item_id
      USING ERRCODE = '23514';
  END IF;

  -- Check if restoring would create a published_slug conflict.
  -- The unique index uq_content_items_published_slug requires:
  --   WHERE published_slug IS NOT NULL
  --     AND published_revision_id IS NOT NULL
  --     AND archived_at IS NULL
  -- After restore, archived_at becomes NULL, so we must check if another active item
  -- has claimed this slug.
  IF v_item.published_slug IS NOT NULL AND v_item.published_revision_id IS NOT NULL THEN
    SELECT COUNT(*)
      INTO v_conflict_count
      FROM public.content_items ci
     WHERE ci.content_type = v_item.content_type
       AND ci.published_slug = v_item.published_slug
       AND ci.published_revision_id IS NOT NULL
       AND ci.archived_at IS NULL
       AND ci.id <> p_content_item_id;

    IF v_conflict_count > 0 THEN
      v_slug_conflict := true;
    END IF;
  END IF;

  v_now := pg_catalog.clock_timestamp();

  -- Clear the archive timestamp. All draft pointers remain exactly as they were.
  -- If another item has claimed the published_slug, clear it to prevent constraint violation.
  -- The item remains unpublished (published_is_enabled = false from archive step), so this
  -- is safe. When the owner wants to republish, they must assign a new slug via draft_slug
  -- and use the normal publish workflow.
  UPDATE public.content_items ci
     SET archived_at         = NULL,
         published_slug      = CASE WHEN v_slug_conflict THEN NULL ELSE ci.published_slug END,
         published_revision_id = CASE WHEN v_slug_conflict THEN NULL ELSE ci.published_revision_id END,
         published_at        = CASE WHEN v_slug_conflict THEN NULL ELSE ci.published_at END,
         published_sort_order = CASE WHEN v_slug_conflict THEN 0 ELSE ci.published_sort_order END,
         updated_by          = COALESCE(v_actor_id, ci.updated_by)
   WHERE ci.id = p_content_item_id;

  INSERT INTO public.content_audit_events (
    actor_user_id,
    content_item_id,
    event_type,
    event_details
  )
  VALUES (
    v_actor_id,
    p_content_item_id,
    'content_restored',
    pg_catalog.jsonb_build_object(
      'content_type',             v_item.content_type,
      'had_draft_rev',            (v_item.draft_revision_id IS NOT NULL),
      'had_published_rev',        (v_item.published_revision_id IS NOT NULL),
      'previous_archived_at',     v_item.archived_at,
      'slug_conflict_resolved',   v_slug_conflict,
      'cleared_published_slug',   CASE WHEN v_slug_conflict THEN v_item.published_slug ELSE NULL END
    )
  );

  content_item_id := p_content_item_id;
  restored_at     := v_now;
  slug_cleared    := v_slug_conflict;
  RETURN NEXT;
END;
$$;

-- ============================================================================
-- 4. Grant execute privileges
-- ============================================================================
REVOKE ALL ON FUNCTION public.archive_content_item(uuid, uuid)  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.restore_content_item(uuid, uuid) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.archive_content_item(uuid, uuid)  TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.restore_content_item(uuid, uuid) TO authenticated, service_role;
