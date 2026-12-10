-- M7.4 Migration 0009: Optimistic-concurrency checked wrapper around public.save_content_draft.
-- Preserves existing 0007 9-argument save_content_draft signature and owner-only security boundaries
-- while allowing CMS editors to detect stale-draft conflicts atomically under FOR UPDATE locking.

CREATE OR REPLACE FUNCTION public.save_content_draft_checked(
  p_content_item_id uuid DEFAULT NULL,
  p_expected_draft_revision_id uuid DEFAULT NULL,
  p_content_type text DEFAULT NULL,
  p_payload jsonb DEFAULT NULL,
  p_schema_version integer DEFAULT 1,
  p_draft_slug text DEFAULT NULL,
  p_draft_sort_order integer DEFAULT NULL,
  p_draft_is_enabled boolean DEFAULT NULL,
  p_skill_item_ids uuid[] DEFAULT NULL,
  p_media_links jsonb DEFAULT NULL
)
RETURNS TABLE (
  content_item_id uuid,
  revision_id uuid,
  revision_number integer,
  content_type text,
  draft_slug text,
  draft_sort_order integer,
  draft_is_enabled boolean,
  updated_at timestamptz
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_current_draft_revision_id uuid;
BEGIN
  IF NOT (SELECT private.is_portfolio_admin())
     AND pg_catalog.current_setting('role', true) IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Only an authorized portfolio admin may save content drafts'
      USING ERRCODE = '42501';
  END IF;

  IF p_content_item_id IS NULL THEN
    IF p_expected_draft_revision_id IS NOT NULL THEN
      RAISE EXCEPTION 'p_expected_draft_revision_id must be NULL when creating a new content item'
        USING ERRCODE = '23514';
    END IF;
  ELSE
    SELECT ci.draft_revision_id
      INTO v_current_draft_revision_id
      FROM public.content_items ci
     WHERE ci.id = p_content_item_id
       FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Content item % not found', p_content_item_id
        USING ERRCODE = 'P0002';
    END IF;

    IF v_current_draft_revision_id IS DISTINCT FROM p_expected_draft_revision_id THEN
      RAISE EXCEPTION 'Stale draft conflict: item % currently points to draft revision %, expected %',
        p_content_item_id,
        COALESCE(v_current_draft_revision_id::text, 'NULL'),
        COALESCE(p_expected_draft_revision_id::text, 'NULL')
        USING ERRCODE = '40001';
    END IF;
  END IF;

  RETURN QUERY
  SELECT scd.content_item_id,
         scd.revision_id,
         scd.revision_number,
         scd.content_type,
         scd.draft_slug,
         scd.draft_sort_order,
         scd.draft_is_enabled,
         scd.updated_at
    FROM public.save_content_draft(
      p_content_item_id,
      p_content_type,
      p_payload,
      p_schema_version,
      p_draft_slug,
      p_draft_sort_order,
      p_draft_is_enabled,
      p_skill_item_ids,
      p_media_links
    ) AS scd;
END;
$$;

REVOKE ALL ON FUNCTION public.save_content_draft_checked(uuid, uuid, text, jsonb, integer, text, integer, boolean, uuid[], jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_content_draft_checked(uuid, uuid, text, jsonb, integer, text, integer, boolean, uuid[], jsonb) TO authenticated, service_role;

COMMENT ON FUNCTION public.save_content_draft_checked(uuid, uuid, text, jsonb, integer, text, integer, boolean, uuid[], jsonb) IS
  'Owner-only optimistic-concurrency draft save wrapper validating p_expected_draft_revision_id under FOR UPDATE before delegating to save_content_draft.';
