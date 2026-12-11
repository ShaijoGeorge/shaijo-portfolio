-- M8.2 Migration 0011: Versioned skill_category revision memberships, atomic checked draft save RPC,
-- and atomic published skill_category_memberships synchronization in publish_content_item().

-- 1. Enforce content_type invariants on versioned skill_category_revision_skills links.
CREATE OR REPLACE FUNCTION private.enforce_skill_category_revision_skill_types()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_revision_type text;
  v_skill_type text;
BEGIN
  SELECT ci.content_type
    INTO v_revision_type
    FROM public.content_revisions cr
    JOIN public.content_items ci ON ci.id = cr.content_item_id
   WHERE cr.id = NEW.category_revision_id;

  IF v_revision_type IS DISTINCT FROM 'skill_category' THEN
    RAISE EXCEPTION 'skill_category_revision_skills.category_revision_id (%) must belong to a skill_category item (got %)',
      NEW.category_revision_id, COALESCE(v_revision_type, 'NULL')
      USING ERRCODE = '23514';
  END IF;

  SELECT ci.content_type
    INTO v_skill_type
    FROM public.content_items ci
   WHERE ci.id = NEW.skill_item_id;

  IF v_skill_type IS DISTINCT FROM 'skill' THEN
    RAISE EXCEPTION 'skill_category_revision_skills.skill_item_id (%) must belong to a skill item (got %)',
      NEW.skill_item_id, COALESCE(v_skill_type, 'NULL')
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

-- Enforce append-only immutability on historical skill_category_revision_skills links.
CREATE OR REPLACE FUNCTION private.prevent_skill_category_revision_skill_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'skill_category_revision_skills rows are immutable and cannot be modified or deleted (revision %)',
    OLD.category_revision_id
    USING ERRCODE = '23514';
END;
$$;

-- 2. Immutable per-revision draft/historical memberships for skill_category revisions.
-- Saving a draft writes ONLY here; public.skill_category_memberships changes ONLY upon publish_content_item().
CREATE TABLE public.skill_category_revision_skills (
  category_revision_id uuid NOT NULL REFERENCES public.content_revisions (id) ON DELETE RESTRICT,
  skill_item_id uuid NOT NULL REFERENCES public.content_items (id) ON DELETE RESTRICT,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),

  PRIMARY KEY (category_revision_id, skill_item_id),
  CONSTRAINT chk_skill_category_revision_skills_sort_order CHECK (sort_order >= 0)
);

COMMENT ON TABLE public.skill_category_revision_skills IS
  'Immutable per-revision skill membership selections and ordering for skill_category revisions.';

CREATE INDEX idx_skill_category_revision_skills_order
  ON public.skill_category_revision_skills (category_revision_id, sort_order, skill_item_id);

CREATE INDEX idx_skill_category_revision_skills_skill
  ON public.skill_category_revision_skills (skill_item_id);

CREATE TRIGGER trg_skill_category_revision_skills_types
  BEFORE INSERT OR UPDATE ON public.skill_category_revision_skills
  FOR EACH ROW
  EXECUTE FUNCTION private.enforce_skill_category_revision_skill_types();

CREATE TRIGGER trg_skill_category_revision_skills_immutable
  BEFORE UPDATE OR DELETE ON public.skill_category_revision_skills
  FOR EACH ROW
  EXECUTE FUNCTION private.prevent_skill_category_revision_skill_mutation();

ALTER TABLE public.skill_category_revision_skills ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.skill_category_revision_skills FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.skill_category_revision_skills FROM authenticated;
GRANT SELECT ON TABLE public.skill_category_revision_skills TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE, REFERENCES, TRIGGER, TRUNCATE ON TABLE public.skill_category_revision_skills TO service_role;

CREATE POLICY skill_category_revision_skills_owner_select
  ON public.skill_category_revision_skills
  FOR SELECT
  TO authenticated
  USING ((SELECT private.is_portfolio_admin()));

-- 3. Idempotent backfill for existing seeded/legacy skill_category draft & published revisions
-- so historical inspection reflects existing published skill_category_memberships cleanly.
INSERT INTO public.skill_category_revision_skills (
  category_revision_id,
  skill_item_id,
  sort_order
)
SELECT DISTINCT
  rev_ref.revision_id,
  scm.skill_item_id,
  scm.sort_order
FROM public.content_items ci
CROSS JOIN LATERAL (
  VALUES (ci.draft_revision_id), (ci.published_revision_id)
) AS rev_ref(revision_id)
JOIN public.skill_category_memberships scm
  ON scm.category_item_id = ci.id
WHERE ci.content_type = 'skill_category'
  AND rev_ref.revision_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
      FROM public.skill_category_revision_skills existing
     WHERE existing.category_revision_id = rev_ref.revision_id
  )
ON CONFLICT (category_revision_id, skill_item_id) DO NOTHING;

-- 4. Atomic owner-only RPC for saving skill_category drafts with ordered member skill IDs
-- under optimistic concurrency without mutating public.skill_category_memberships.
CREATE OR REPLACE FUNCTION public.save_skill_category_draft_checked(
  p_content_item_id uuid DEFAULT NULL,
  p_expected_draft_revision_id uuid DEFAULT NULL,
  p_payload jsonb DEFAULT NULL,
  p_schema_version integer DEFAULT 1,
  p_draft_sort_order integer DEFAULT NULL,
  p_draft_is_enabled boolean DEFAULT NULL,
  p_skill_item_ids uuid[] DEFAULT NULL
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
  v_skill_ids uuid[] := COALESCE(p_skill_item_ids, ARRAY[]::uuid[]);
  v_saved record;
  v_invalid_skill_id uuid;
  v_dup_skill_id uuid;
BEGIN
  IF NOT (SELECT private.is_portfolio_admin())
     AND pg_catalog.current_setting('role', true) IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Only an authorized portfolio admin may save skill category drafts'
      USING ERRCODE = '42501';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM pg_catalog.unnest(v_skill_ids) AS u(skill_id)
     WHERE u.skill_id IS NULL
  ) THEN
    RAISE EXCEPTION 'p_skill_item_ids cannot contain NULL elements'
      USING ERRCODE = '23514';
  END IF;

  SELECT u.skill_id
    INTO v_dup_skill_id
    FROM pg_catalog.unnest(v_skill_ids) AS u(skill_id)
   GROUP BY u.skill_id
  HAVING COUNT(*) > 1
   LIMIT 1;

  IF v_dup_skill_id IS NOT NULL THEN
    RAISE EXCEPTION 'Duplicate skill_item_id % in category draft membership list', v_dup_skill_id
      USING ERRCODE = '23514';
  END IF;

  SELECT u.skill_id
    INTO v_invalid_skill_id
    FROM pg_catalog.unnest(v_skill_ids) AS u(skill_id)
    LEFT JOIN public.content_items ci ON ci.id = u.skill_id
   WHERE ci.id IS NULL
      OR ci.content_type IS DISTINCT FROM 'skill'
      OR ci.archived_at IS NOT NULL
   LIMIT 1;

  IF v_invalid_skill_id IS NOT NULL THEN
    RAISE EXCEPTION 'Skill item % is missing, archived, or not a skill item', v_invalid_skill_id
      USING ERRCODE = '23514';
  END IF;

  SELECT *
    INTO v_saved
    FROM public.save_content_draft_checked(
      p_content_item_id,
      p_expected_draft_revision_id,
      'skill_category',
      p_payload,
      p_schema_version,
      NULL,
      p_draft_sort_order,
      p_draft_is_enabled,
      NULL,
      NULL
    );

  INSERT INTO public.skill_category_revision_skills (
    category_revision_id,
    skill_item_id,
    sort_order
  )
  SELECT v_saved.revision_id, u.skill_id, (u.ord - 1)::integer
    FROM pg_catalog.unnest(v_skill_ids) WITH ORDINALITY AS u(skill_id, ord);

  content_item_id := v_saved.content_item_id;
  revision_id := v_saved.revision_id;
  revision_number := v_saved.revision_number;
  content_type := v_saved.content_type;
  draft_slug := v_saved.draft_slug;
  draft_sort_order := v_saved.draft_sort_order;
  draft_is_enabled := v_saved.draft_is_enabled;
  updated_at := v_saved.updated_at;
  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.save_skill_category_draft_checked(uuid, uuid, jsonb, integer, integer, boolean, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_skill_category_draft_checked(uuid, uuid, jsonb, integer, integer, boolean, uuid[]) TO authenticated, service_role;

COMMENT ON FUNCTION public.save_skill_category_draft_checked(uuid, uuid, jsonb, integer, integer, boolean, uuid[]) IS
  'Owner-only atomic draft save RPC for skill_category items, recording ordered versioned memberships without mutating published skill_category_memberships.';

-- 5. Extend publish_content_item() so publishing a skill_category revision validates member skills
-- and atomically materializes ONLY that revision''s skill_category_memberships rows.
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

  -- Validate skill_category memberships against the selected revision and synchronize published relationships.
  IF v_item.content_type = 'skill_category' THEN
    IF NOT EXISTS (
      SELECT 1
        FROM public.skill_category_revision_skills srs
       WHERE srs.category_revision_id = v_target_revision_id
    ) THEN
      RAISE EXCEPTION 'Cannot publish skill_category revision % without at least one assigned skill',
        v_target_revision_id
        USING ERRCODE = '23514';
    END IF;

    IF EXISTS (
      SELECT 1
        FROM public.skill_category_revision_skills srs
        JOIN public.content_items sci ON sci.id = srs.skill_item_id
       WHERE srs.category_revision_id = v_target_revision_id
         AND (
           sci.content_type IS DISTINCT FROM 'skill'
           OR sci.archived_at IS NOT NULL
           OR sci.published_revision_id IS NULL
           OR sci.published_is_enabled IS DISTINCT FROM true
         )
    ) THEN
      RAISE EXCEPTION 'Cannot publish skill_category revision % referencing an unavailable, unpublished, disabled, or archived skill',
        v_target_revision_id
        USING ERRCODE = '23514';
    END IF;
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

  IF v_item.content_type = 'skill_category' THEN
    DELETE FROM public.skill_category_memberships scm
     WHERE scm.category_item_id = p_content_item_id;

    INSERT INTO public.skill_category_memberships (
      skill_item_id,
      category_item_id,
      sort_order
    )
    SELECT
      srs.skill_item_id,
      p_content_item_id,
      srs.sort_order
    FROM public.skill_category_revision_skills srs
    WHERE srs.category_revision_id = v_target_revision_id;
  END IF;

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
