-- M5.4 Migration 0007: Owner-callable draft/media RPCs and trusted service-role-only
-- publishing, visibility, and unused-media cleanup RPCs.

-- ============================================================================
-- Owner-callable RPCs (authenticated allowlisted owner via private.is_portfolio_admin(), plus service_role)
-- ============================================================================

-- Save a new immutable draft revision and update only the content item's draft pointers and metadata.
-- Never updates published pointers, published slugs, or published visibility.
CREATE OR REPLACE FUNCTION public.save_content_draft(
  p_content_item_id uuid DEFAULT NULL,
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
  v_actor_id uuid;
  v_item_id uuid;
  v_content_type text;
  v_archived_at timestamptz;
  v_existing_slug text;
  v_existing_sort_order integer;
  v_existing_enabled boolean;
  v_next_revision_number integer;
  v_revision_id uuid;
  v_media_elem jsonb;
  v_media_ord bigint;
  v_media_asset_id uuid;
  v_usage_role text;
  v_media_sort_order integer;
  v_alt_override text;
  v_updated_at timestamptz;
  v_final_slug text;
  v_final_sort_order integer;
  v_final_enabled boolean;
BEGIN
  IF NOT (SELECT private.is_portfolio_admin())
     AND pg_catalog.current_setting('role', true) IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Only an authorized portfolio admin may save content drafts'
      USING ERRCODE = '42501';
  END IF;

  v_actor_id := (SELECT auth.uid());

  IF p_payload IS NULL OR pg_catalog.jsonb_typeof(p_payload) <> 'object' THEN
    RAISE EXCEPTION 'save_content_draft requires a JSON object payload'
      USING ERRCODE = '23514';
  END IF;

  IF p_schema_version IS NULL OR p_schema_version <= 0 THEN
    RAISE EXCEPTION 'save_content_draft requires a positive schema_version'
      USING ERRCODE = '23514';
  END IF;

  IF p_media_links IS NOT NULL AND pg_catalog.jsonb_typeof(p_media_links) <> 'array' THEN
    RAISE EXCEPTION 'save_content_draft p_media_links must be a JSON array when provided'
      USING ERRCODE = '23514';
  END IF;

  IF p_content_item_id IS NULL THEN
    IF p_content_type IS NULL THEN
      RAISE EXCEPTION 'save_content_draft requires p_content_type when creating a new item'
        USING ERRCODE = '23514';
    END IF;

    v_final_slug := p_draft_slug;
    v_final_sort_order := COALESCE(p_draft_sort_order, 0);
    v_final_enabled := COALESCE(p_draft_is_enabled, true);

    INSERT INTO public.content_items AS ci (
      content_type,
      draft_slug,
      draft_sort_order,
      draft_is_enabled,
      created_by,
      updated_by
    )
    VALUES (
      p_content_type,
      v_final_slug,
      v_final_sort_order,
      v_final_enabled,
      v_actor_id,
      v_actor_id
    )
    RETURNING ci.id, ci.content_type
      INTO v_item_id, v_content_type;
  ELSE
    SELECT ci.id, ci.content_type, ci.archived_at, ci.draft_slug, ci.draft_sort_order, ci.draft_is_enabled
      INTO v_item_id, v_content_type, v_archived_at, v_existing_slug, v_existing_sort_order, v_existing_enabled
      FROM public.content_items ci
     WHERE ci.id = p_content_item_id
       FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Content item % not found', p_content_item_id
        USING ERRCODE = 'P0002';
    END IF;

    IF v_archived_at IS NOT NULL THEN
      RAISE EXCEPTION 'Cannot save draft for archived content item %', p_content_item_id
        USING ERRCODE = '23514';
    END IF;

    IF p_content_type IS NOT NULL AND p_content_type IS DISTINCT FROM v_content_type THEN
      RAISE EXCEPTION 'Cannot change content_type of item % from % to %',
        p_content_item_id, v_content_type, p_content_type
        USING ERRCODE = '23514';
    END IF;

    v_final_slug := COALESCE(p_draft_slug, v_existing_slug);
    v_final_sort_order := COALESCE(p_draft_sort_order, v_existing_sort_order);
    v_final_enabled := COALESCE(p_draft_is_enabled, v_existing_enabled);
  END IF;

  SELECT COALESCE(pg_catalog.max(cr.revision_number), 0) + 1
    INTO v_next_revision_number
    FROM public.content_revisions cr
   WHERE cr.content_item_id = v_item_id;

  INSERT INTO public.content_revisions (
    content_item_id,
    revision_number,
    schema_version,
    payload,
    created_by
  )
  VALUES (
    v_item_id,
    v_next_revision_number,
    p_schema_version,
    p_payload,
    v_actor_id
  )
  RETURNING id
    INTO v_revision_id;

  IF p_skill_item_ids IS NOT NULL THEN
    IF EXISTS (
      SELECT 1
        FROM pg_catalog.unnest(p_skill_item_ids) AS u(skill_id)
       WHERE u.skill_id IS NULL
    ) THEN
      RAISE EXCEPTION 'p_skill_item_ids cannot contain NULL elements'
        USING ERRCODE = '23514';
    END IF;

    INSERT INTO public.project_revision_skills (
      project_revision_id,
      skill_item_id,
      sort_order
    )
    SELECT v_revision_id, u.skill_id, (u.ord - 1)::integer
      FROM pg_catalog.unnest(p_skill_item_ids) WITH ORDINALITY AS u(skill_id, ord);
  END IF;

  IF p_media_links IS NOT NULL THEN
    FOR v_media_elem, v_media_ord IN
      SELECT elem.val, elem.ord
        FROM pg_catalog.jsonb_array_elements(p_media_links) WITH ORDINALITY AS elem(val, ord)
    LOOP
      IF pg_catalog.jsonb_typeof(v_media_elem) <> 'object' THEN
        RAISE EXCEPTION 'Each p_media_links element must be a JSON object'
          USING ERRCODE = '23514';
      END IF;

      v_media_asset_id := (v_media_elem ->> 'media_asset_id')::uuid;
      v_usage_role := v_media_elem ->> 'usage_role';
      v_media_sort_order := COALESCE((v_media_elem ->> 'sort_order')::integer, (v_media_ord - 1)::integer);
      v_alt_override := v_media_elem ->> 'alt_text_override';

      IF v_media_asset_id IS NULL OR v_usage_role IS NULL THEN
        RAISE EXCEPTION 'Each media link requires media_asset_id and usage_role'
          USING ERRCODE = '23514';
      END IF;

      INSERT INTO public.content_revision_media (
        revision_id,
        media_asset_id,
        usage_role,
        sort_order,
        alt_text_override
      )
      VALUES (
        v_revision_id,
        v_media_asset_id,
        v_usage_role,
        v_media_sort_order,
        v_alt_override
      );
    END LOOP;
  END IF;

  UPDATE public.content_items ci
     SET draft_revision_id = v_revision_id,
         draft_slug = v_final_slug,
         draft_sort_order = v_final_sort_order,
         draft_is_enabled = v_final_enabled,
         updated_by = COALESCE(v_actor_id, ci.updated_by)
   WHERE ci.id = v_item_id
  RETURNING ci.updated_at
    INTO v_updated_at;

  content_item_id := v_item_id;
  revision_id := v_revision_id;
  revision_number := v_next_revision_number;
  content_type := v_content_type;
  draft_slug := v_final_slug;
  draft_sort_order := v_final_sort_order;
  draft_is_enabled := v_final_enabled;
  updated_at := v_updated_at;
  RETURN NEXT;
END;
$$;

-- Owner-callable unpublish operation: removes public pointer and public visibility while preserving
-- all draft state and revision history, and records an audit event.
CREATE OR REPLACE FUNCTION public.unpublish_content_item(
  p_content_item_id uuid
)
RETURNS TABLE (
  content_item_id uuid,
  is_published boolean,
  unpublished_at timestamptz
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid;
  v_prev_revision_id uuid;
  v_prev_slug text;
  v_prev_enabled boolean;
  v_now timestamptz;
BEGIN
  IF NOT (SELECT private.is_portfolio_admin())
     AND pg_catalog.current_setting('role', true) IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Only an authorized portfolio admin may unpublish content'
      USING ERRCODE = '42501';
  END IF;

  v_actor_id := (SELECT auth.uid());

  SELECT ci.published_revision_id, ci.published_slug, ci.published_is_enabled
    INTO v_prev_revision_id, v_prev_slug, v_prev_enabled
    FROM public.content_items ci
   WHERE ci.id = p_content_item_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Content item % not found', p_content_item_id
      USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.content_items ci
     SET published_revision_id = NULL,
         published_slug = NULL,
         published_is_enabled = false,
         published_at = NULL,
         updated_by = COALESCE(v_actor_id, ci.updated_by)
   WHERE ci.id = p_content_item_id
  RETURNING ci.updated_at
    INTO v_now;

  IF v_prev_revision_id IS NOT NULL OR v_prev_enabled THEN
    INSERT INTO public.content_audit_events (
      actor_user_id,
      content_item_id,
      event_type,
      event_details
    )
    VALUES (
      v_actor_id,
      p_content_item_id,
      'content_unpublished',
      pg_catalog.jsonb_build_object(
        'previous_published_revision_id', v_prev_revision_id,
        'previous_published_slug', v_prev_slug
      )
    );
  END IF;

  content_item_id := p_content_item_id;
  is_published := false;
  unpublished_at := v_now;
  RETURN NEXT;
END;
$$;

-- Owner-callable media registration: records staged upload metadata only.
-- Never creates public media rows directly.
CREATE OR REPLACE FUNCTION public.register_staged_media(
  p_original_filename text,
  p_mime_type text,
  p_byte_size bigint,
  p_staging_object_path text,
  p_width integer DEFAULT NULL,
  p_height integer DEFAULT NULL,
  p_default_alt_text text DEFAULT NULL,
  p_caption text DEFAULT NULL,
  p_checksum_sha256 text DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  status text,
  original_filename text,
  mime_type text,
  byte_size bigint,
  width integer,
  height integer,
  staging_object_path text,
  default_alt_text text,
  caption text,
  checksum_sha256 text,
  created_at timestamptz
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid;
  v_row public.media_assets%ROWTYPE;
BEGIN
  IF NOT (SELECT private.is_portfolio_admin())
     AND pg_catalog.current_setting('role', true) IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Only an authorized portfolio admin may register staged media'
      USING ERRCODE = '42501';
  END IF;

  v_actor_id := (SELECT auth.uid());

  IF p_staging_object_path IS NULL OR p_staging_object_path ~ '\\' THEN
    RAISE EXCEPTION 'Invalid staging_object_path'
      USING ERRCODE = '23514';
  END IF;

  INSERT INTO public.media_assets (
    status,
    original_filename,
    mime_type,
    byte_size,
    width,
    height,
    staging_object_path,
    public_object_path,
    default_alt_text,
    caption,
    checksum_sha256,
    uploaded_by
  )
  VALUES (
    'staged',
    p_original_filename,
    p_mime_type,
    p_byte_size,
    p_width,
    p_height,
    p_staging_object_path,
    NULL,
    p_default_alt_text,
    p_caption,
    p_checksum_sha256,
    v_actor_id
  )
  RETURNING *
    INTO v_row;

  id := v_row.id;
  status := v_row.status;
  original_filename := v_row.original_filename;
  mime_type := v_row.mime_type;
  byte_size := v_row.byte_size;
  width := v_row.width;
  height := v_row.height;
  staging_object_path := v_row.staging_object_path;
  default_alt_text := v_row.default_alt_text;
  caption := v_row.caption;
  checksum_sha256 := v_row.checksum_sha256;
  created_at := v_row.created_at;
  RETURN NEXT;
END;
$$;

-- Owner-callable staged media metadata editor: updates alt text, caption, and display filename
-- for assets in staged status only. Cannot promote media or alter storage paths/MIME/size.
CREATE OR REPLACE FUNCTION public.update_staged_media_metadata(
  p_media_asset_id uuid,
  p_default_alt_text text DEFAULT NULL,
  p_caption text DEFAULT NULL,
  p_original_filename text DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  status text,
  original_filename text,
  default_alt_text text,
  caption text
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_row public.media_assets%ROWTYPE;
BEGIN
  IF NOT (SELECT private.is_portfolio_admin())
     AND pg_catalog.current_setting('role', true) IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Only an authorized portfolio admin may update staged media metadata'
      USING ERRCODE = '42501';
  END IF;

  SELECT *
    INTO v_row
    FROM public.media_assets ma
   WHERE ma.id = p_media_asset_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Media asset % not found', p_media_asset_id
      USING ERRCODE = 'P0002';
  END IF;

  IF v_row.status <> 'staged' THEN
    RAISE EXCEPTION 'Metadata can only be updated via update_staged_media_metadata when status is staged (got %)',
      v_row.status
      USING ERRCODE = '23514';
  END IF;

  UPDATE public.media_assets ma
     SET default_alt_text = p_default_alt_text,
         caption = p_caption,
         original_filename = COALESCE(p_original_filename, ma.original_filename)
   WHERE ma.id = p_media_asset_id
  RETURNING *
    INTO v_row;

  id := v_row.id;
  status := v_row.status;
  original_filename := v_row.original_filename;
  default_alt_text := v_row.default_alt_text;
  caption := v_row.caption;
  RETURN NEXT;
END;
$$;

-- ============================================================================
-- Trusted service-role-only RPCs (NEVER browser-callable)
-- ============================================================================

-- PUBLISHING SECURITY BOUNDARY:
-- publish_content_item must ONLY be invoked by the trusted M7 server-side publishing workflow
-- running with service_role credentials AFTER complete TypeScript schema validation
-- (validatePortfolioData() in apps/portfolio/src/lib/validatePortfolio.ts) succeeds on the
-- candidate published snapshot. Do not grant EXECUTE to anon or authenticated.
CREATE OR REPLACE FUNCTION public.publish_content_item(
  p_content_item_id uuid,
  p_expected_revision_id uuid DEFAULT NULL,
  p_actor_user_id uuid DEFAULT NULL
)
RETURNS TABLE (
  content_item_id uuid,
  published_revision_id uuid,
  published_slug text,
  published_sort_order integer,
  published_is_enabled boolean,
  published_at timestamptz,
  redirect_created boolean
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_item public.content_items%ROWTYPE;
  v_target_revision_id uuid;
  v_schema_version integer;
  v_actor_id uuid;
  v_old_slug text;
  v_new_slug text;
  v_published_at timestamptz;
  v_redirect_created boolean := false;
BEGIN
  IF pg_catalog.current_setting('role', true) IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'publish_content_item requires trusted service_role execution'
      USING ERRCODE = '42501';
  END IF;

  v_actor_id := COALESCE(p_actor_user_id, (SELECT auth.uid()));
  IF v_actor_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.portfolio_admins pa WHERE pa.user_id = v_actor_id
  ) THEN
    RAISE EXCEPTION 'Actor % is not an allowlisted portfolio admin', v_actor_id
      USING ERRCODE = '42501';
  END IF;

  SELECT *
    INTO v_item
    FROM public.content_items ci
   WHERE ci.id = p_content_item_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Content item % not found', p_content_item_id
      USING ERRCODE = 'P0002';
  END IF;

  IF v_item.archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'Cannot publish archived content item %', p_content_item_id
      USING ERRCODE = '23514';
  END IF;

  v_target_revision_id := COALESCE(p_expected_revision_id, v_item.draft_revision_id);
  IF v_target_revision_id IS NULL THEN
    RAISE EXCEPTION 'Content item % has no draft revision to publish', p_content_item_id
      USING ERRCODE = '23514';
  END IF;

  IF p_expected_revision_id IS NOT NULL AND v_item.draft_revision_id IS DISTINCT FROM p_expected_revision_id THEN
    RAISE EXCEPTION 'Draft revision changed concurrently (expected %, actual %)',
      p_expected_revision_id, v_item.draft_revision_id
      USING ERRCODE = '23514';
  END IF;

  SELECT cr.schema_version
    INTO v_schema_version
    FROM public.content_revisions cr
   WHERE cr.id = v_target_revision_id
     AND cr.content_item_id = v_item.id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target revision % does not belong to content item %',
      v_target_revision_id, p_content_item_id
      USING ERRCODE = '23514';
  END IF;

  IF v_schema_version <> 1 THEN
    RAISE EXCEPTION 'Unsupported revision schema_version % for publication', v_schema_version
      USING ERRCODE = '23514';
  END IF;

  -- Every media asset linked to the published revision must already be promoted to portfolio-public.
  IF EXISTS (
    SELECT 1
      FROM public.content_revision_media crm
      JOIN public.media_assets ma ON ma.id = crm.media_asset_id
     WHERE crm.revision_id = v_target_revision_id
       AND (
         ma.status <> 'public'
         OR ma.public_object_path IS NULL
         OR ma.archived_at IS NOT NULL
         OR ma.deletion_requested_at IS NOT NULL
       )
  ) THEN
    RAISE EXCEPTION 'Cannot publish revision % because one or more linked media assets are not public',
      v_target_revision_id
      USING ERRCODE = '23514';
  END IF;

  -- Reject links to archived skill items on project revisions.
  IF EXISTS (
    SELECT 1
      FROM public.project_revision_skills prs
      JOIN public.content_items sci ON sci.id = prs.skill_item_id
     WHERE prs.project_revision_id = v_target_revision_id
       AND sci.archived_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Cannot publish project revision % referencing an archived skill',
      v_target_revision_id
      USING ERRCODE = '23514';
  END IF;

  v_old_slug := v_item.published_slug;
  v_new_slug := v_item.draft_slug;

  UPDATE public.content_items ci
     SET published_revision_id = v_target_revision_id,
         published_slug = v_new_slug,
         published_sort_order = v_item.draft_sort_order,
         published_is_enabled = v_item.draft_is_enabled,
         published_at = pg_catalog.clock_timestamp(),
         updated_by = COALESCE(v_actor_id, ci.updated_by)
   WHERE ci.id = p_content_item_id
  RETURNING ci.published_at
    INTO v_published_at;

  IF v_item.content_type IN ('project', 'article')
     AND v_old_slug IS NOT NULL
     AND v_new_slug IS DISTINCT FROM v_old_slug THEN
    UPDATE public.content_slug_redirects r
       SET new_slug = v_new_slug
     WHERE r.content_item_id = p_content_item_id
       AND r.content_type = v_item.content_type
       AND r.new_slug IS DISTINCT FROM v_new_slug;

    INSERT INTO public.content_slug_redirects (
      content_item_id,
      content_type,
      old_slug,
      new_slug
    )
    VALUES (
      p_content_item_id,
      v_item.content_type,
      v_old_slug,
      v_new_slug
    );

    v_redirect_created := true;
  END IF;

  INSERT INTO public.content_audit_events (
    actor_user_id,
    content_item_id,
    event_type,
    event_details
  )
  VALUES (
    v_actor_id,
    p_content_item_id,
    'content_published',
    pg_catalog.jsonb_build_object(
      'published_revision_id', v_target_revision_id,
      'published_slug', v_new_slug,
      'previous_published_slug', v_old_slug,
      'published_is_enabled', v_item.draft_is_enabled,
      'redirect_created', v_redirect_created
    )
  );

  content_item_id := p_content_item_id;
  published_revision_id := v_target_revision_id;
  published_slug := v_new_slug;
  published_sort_order := v_item.draft_sort_order;
  published_is_enabled := v_item.draft_is_enabled;
  published_at := v_published_at;
  redirect_created := v_redirect_created;
  RETURN NEXT;
END;
$$;

-- PUBLISHING VISIBILITY SECURITY BOUNDARY:
-- Making published content publicly visible (even re-enabling a previously published revision)
-- is restricted to trusted service_role callers after M7 snapshot validation succeeds.
CREATE OR REPLACE FUNCTION public.set_content_published_visibility(
  p_content_item_id uuid,
  p_is_enabled boolean,
  p_actor_user_id uuid DEFAULT NULL
)
RETURNS TABLE (
  content_item_id uuid,
  published_is_enabled boolean,
  updated_at timestamptz
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_item public.content_items%ROWTYPE;
  v_actor_id uuid;
  v_updated_at timestamptz;
  v_event_type text;
BEGIN
  IF pg_catalog.current_setting('role', true) IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'set_content_published_visibility requires trusted service_role execution'
      USING ERRCODE = '42501';
  END IF;

  IF p_is_enabled IS NULL THEN
    RAISE EXCEPTION 'p_is_enabled cannot be NULL'
      USING ERRCODE = '23514';
  END IF;

  v_actor_id := COALESCE(p_actor_user_id, (SELECT auth.uid()));
  IF v_actor_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.portfolio_admins pa WHERE pa.user_id = v_actor_id
  ) THEN
    RAISE EXCEPTION 'Actor % is not an allowlisted portfolio admin', v_actor_id
      USING ERRCODE = '42501';
  END IF;

  SELECT *
    INTO v_item
    FROM public.content_items ci
   WHERE ci.id = p_content_item_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Content item % not found', p_content_item_id
      USING ERRCODE = 'P0002';
  END IF;

  IF v_item.archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'Cannot change published visibility of archived item %', p_content_item_id
      USING ERRCODE = '23514';
  END IF;

  IF p_is_enabled AND v_item.published_revision_id IS NULL THEN
    RAISE EXCEPTION 'Cannot enable visibility when item % has no published revision', p_content_item_id
      USING ERRCODE = '23514';
  END IF;

  UPDATE public.content_items ci
     SET published_is_enabled = p_is_enabled,
         updated_by = COALESCE(v_actor_id, ci.updated_by)
   WHERE ci.id = p_content_item_id
  RETURNING ci.updated_at
    INTO v_updated_at;

  v_event_type := CASE WHEN p_is_enabled THEN 'content_published' ELSE 'content_unpublished' END;

  INSERT INTO public.content_audit_events (
    actor_user_id,
    content_item_id,
    event_type,
    event_details
  )
  VALUES (
    v_actor_id,
    p_content_item_id,
    v_event_type,
    pg_catalog.jsonb_build_object(
      'visibility_only', true,
      'published_is_enabled', p_is_enabled
    )
  );

  content_item_id := p_content_item_id;
  published_is_enabled := p_is_enabled;
  updated_at := v_updated_at;
  RETURN NEXT;
END;
$$;

-- TRUSTED STORAGE DELETION PREPARATION BOUNDARY:
-- Verifies zero references across ALL content_revisions (draft, published, and historical),
-- marks the asset pending_deletion while preserving staging_object_path and public_object_path,
-- logs a media_deletion_requested audit event, and returns eligible object paths to M9 Edge Function.
-- Does NOT directly delete objects from Supabase Storage.
CREATE OR REPLACE FUNCTION public.delete_unused_media(
  p_media_asset_id uuid,
  p_actor_user_id uuid DEFAULT NULL
)
RETURNS TABLE (
  media_asset_id uuid,
  status text,
  staging_object_path text,
  public_object_path text,
  deletion_requested_at timestamptz
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_asset public.media_assets%ROWTYPE;
  v_actor_id uuid;
  v_prev_status text;
  v_req_at timestamptz;
BEGIN
  IF pg_catalog.current_setting('role', true) IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'delete_unused_media requires trusted service_role execution'
      USING ERRCODE = '42501';
  END IF;

  v_actor_id := COALESCE(p_actor_user_id, (SELECT auth.uid()));
  IF v_actor_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.portfolio_admins pa WHERE pa.user_id = v_actor_id
  ) THEN
    RAISE EXCEPTION 'Actor % is not an allowlisted portfolio admin', v_actor_id
      USING ERRCODE = '42501';
  END IF;

  SELECT *
    INTO v_asset
    FROM public.media_assets ma
   WHERE ma.id = p_media_asset_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Media asset % not found', p_media_asset_id
      USING ERRCODE = 'P0002';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM public.content_revision_media crm
     WHERE crm.media_asset_id = p_media_asset_id
  ) THEN
    RAISE EXCEPTION 'Cannot mark media asset % for deletion while referenced by content revisions',
      p_media_asset_id
      USING ERRCODE = '23514';
  END IF;

  v_prev_status := v_asset.status;
  v_req_at := COALESCE(v_asset.deletion_requested_at, pg_catalog.clock_timestamp());

  UPDATE public.media_assets ma
     SET status = 'pending_deletion',
         deletion_requested_at = v_req_at
   WHERE ma.id = p_media_asset_id
  RETURNING *
    INTO v_asset;

  IF v_prev_status IS DISTINCT FROM 'pending_deletion' THEN
    INSERT INTO public.content_audit_events (
      actor_user_id,
      media_asset_id,
      event_type,
      event_details
    )
    VALUES (
      v_actor_id,
      p_media_asset_id,
      'media_deletion_requested',
      pg_catalog.jsonb_build_object(
        'previous_status', v_prev_status,
        'staging_object_path', v_asset.staging_object_path,
        'public_object_path', v_asset.public_object_path
      )
    );
  END IF;

  media_asset_id := v_asset.id;
  status := v_asset.status;
  staging_object_path := v_asset.staging_object_path;
  public_object_path := v_asset.public_object_path;
  deletion_requested_at := v_asset.deletion_requested_at;
  RETURN NEXT;
END;
$$;

-- ============================================================================
-- Explicit Function Execute Privileges
-- ============================================================================
REVOKE ALL ON FUNCTION public.save_content_draft(uuid, text, jsonb, integer, text, integer, boolean, uuid[], jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.unpublish_content_item(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.register_staged_media(text, text, bigint, text, integer, integer, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.update_staged_media_metadata(uuid, text, text, text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.save_content_draft(uuid, text, jsonb, integer, text, integer, boolean, uuid[], jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.unpublish_content_item(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.register_staged_media(text, text, bigint, text, integer, integer, text, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.update_staged_media_metadata(uuid, text, text, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.publish_content_item(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_content_published_visibility(uuid, boolean, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delete_unused_media(uuid, uuid) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.publish_content_item(uuid, uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.set_content_published_visibility(uuid, boolean, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.delete_unused_media(uuid, uuid) TO service_role;
