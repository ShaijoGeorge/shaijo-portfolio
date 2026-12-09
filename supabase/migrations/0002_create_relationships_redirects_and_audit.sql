-- M5.2 Migration 0002: Relational skill links, slug redirects, audit events, and integrity triggers.

-- Verify project_revision_skills links a project revision to a skill content item.
CREATE OR REPLACE FUNCTION private.enforce_project_revision_skill_types()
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
   WHERE cr.id = NEW.project_revision_id;

  IF v_revision_type IS DISTINCT FROM 'project' THEN
    RAISE EXCEPTION 'project_revision_skills.project_revision_id (%) must belong to a project item (got %)',
      NEW.project_revision_id, COALESCE(v_revision_type, 'NULL')
      USING ERRCODE = '23514';
  END IF;

  SELECT ci.content_type
    INTO v_skill_type
    FROM public.content_items ci
   WHERE ci.id = NEW.skill_item_id;

  IF v_skill_type IS DISTINCT FROM 'skill' THEN
    RAISE EXCEPTION 'project_revision_skills.skill_item_id (%) must belong to a skill item (got %)',
      NEW.skill_item_id, COALESCE(v_skill_type, 'NULL')
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

-- Verify skill_category_memberships links a skill item to a skill_category item.
CREATE OR REPLACE FUNCTION private.enforce_skill_category_membership_types()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_skill_type text;
  v_category_type text;
BEGIN
  SELECT ci.content_type
    INTO v_skill_type
    FROM public.content_items ci
   WHERE ci.id = NEW.skill_item_id;

  IF v_skill_type IS DISTINCT FROM 'skill' THEN
    RAISE EXCEPTION 'skill_category_memberships.skill_item_id (%) must belong to a skill item (got %)',
      NEW.skill_item_id, COALESCE(v_skill_type, 'NULL')
      USING ERRCODE = '23514';
  END IF;

  SELECT ci.content_type
    INTO v_category_type
    FROM public.content_items ci
   WHERE ci.id = NEW.category_item_id;

  IF v_category_type IS DISTINCT FROM 'skill_category' THEN
    RAISE EXCEPTION 'skill_category_memberships.category_item_id (%) must belong to a skill_category item (got %)',
      NEW.category_item_id, COALESCE(v_category_type, 'NULL')
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

-- Verify redirect targets match the item content_type, cannot alias a currently published slug, and cannot form loops.
CREATE OR REPLACE FUNCTION private.enforce_content_slug_redirect_integrity()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_item_type text;
  v_creates_loop boolean;
BEGIN
  SELECT ci.content_type
    INTO v_item_type
    FROM public.content_items ci
   WHERE ci.id = NEW.content_item_id;

  IF v_item_type IS DISTINCT FROM NEW.content_type THEN
    RAISE EXCEPTION 'content_slug_redirects.content_item_id (%) has type %, expected %',
      NEW.content_item_id, COALESCE(v_item_type, 'NULL'), NEW.content_type
      USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM public.content_items ci
     WHERE ci.content_type = NEW.content_type
       AND ci.archived_at IS NULL
       AND ci.published_slug = NEW.old_slug
  ) THEN
    RAISE EXCEPTION 'content_slug_redirects.old_slug (%) cannot match an active published slug for content_type %',
      NEW.old_slug, NEW.content_type
      USING ERRCODE = '23514';
  END IF;

  WITH RECURSIVE redirect_walk (slug, visited) AS (
    SELECT NEW.new_slug, ARRAY[NEW.old_slug, NEW.new_slug]::text[]
    UNION ALL
    SELECT r.new_slug, rw.visited || r.new_slug
      FROM redirect_walk rw
      JOIN public.content_slug_redirects r
        ON r.content_type = NEW.content_type
       AND r.old_slug = rw.slug
       AND r.id IS DISTINCT FROM NEW.id
     WHERE NOT (r.new_slug = ANY(rw.visited))
  )
  SELECT EXISTS (
    SELECT 1
      FROM redirect_walk rw
      JOIN public.content_slug_redirects r
        ON r.content_type = NEW.content_type
       AND r.old_slug = rw.slug
       AND r.id IS DISTINCT FROM NEW.id
     WHERE r.new_slug = NEW.old_slug
  )
  INTO v_creates_loop;

  IF v_creates_loop THEN
    RAISE EXCEPTION 'content_slug_redirects entry (% -> %) would introduce a redirect loop for content_type %',
      NEW.old_slug, NEW.new_slug, NEW.content_type
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

-- Reject reusing retired slugs while a conflicting redirect exists.
CREATE OR REPLACE FUNCTION private.enforce_content_item_retired_slug()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.archived_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.published_slug IS NOT NULL AND EXISTS (
    SELECT 1
      FROM public.content_slug_redirects r
     WHERE r.content_type = NEW.content_type
       AND r.old_slug = NEW.published_slug
  ) THEN
    RAISE EXCEPTION 'published_slug (%) is retired by an existing redirect for content_type %',
      NEW.published_slug, NEW.content_type
      USING ERRCODE = '23514';
  END IF;

  IF NEW.draft_slug IS NOT NULL AND EXISTS (
    SELECT 1
      FROM public.content_slug_redirects r
     WHERE r.content_type = NEW.content_type
       AND r.old_slug = NEW.draft_slug
       AND r.content_item_id IS DISTINCT FROM NEW.id
  ) THEN
    RAISE EXCEPTION 'draft_slug (%) is retired by an existing redirect for content_type %',
      NEW.draft_slug, NEW.content_type
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

-- Optional normalized cross-reference between a project revision and skill items.
-- ProjectItem.stack string[] remains stored inside the project revision JSONB payload.
CREATE TABLE public.project_revision_skills (
  project_revision_id uuid NOT NULL REFERENCES public.content_revisions (id) ON DELETE RESTRICT,
  skill_item_id uuid NOT NULL REFERENCES public.content_items (id) ON DELETE RESTRICT,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),

  PRIMARY KEY (project_revision_id, skill_item_id),
  CONSTRAINT chk_project_revision_skills_sort_order CHECK (sort_order >= 0)
);

COMMENT ON TABLE public.project_revision_skills IS 'Optional normalized skill references for a project revision; project stack labels stay in JSONB.';

CREATE INDEX idx_project_revision_skills_skill
  ON public.project_revision_skills (skill_item_id);

CREATE INDEX idx_project_revision_skills_order
  ON public.project_revision_skills (project_revision_id, sort_order);

CREATE TRIGGER trg_project_revision_skills_types
  BEFORE INSERT OR UPDATE ON public.project_revision_skills
  FOR EACH ROW
  EXECUTE FUNCTION private.enforce_project_revision_skill_types();

-- Associates a skill content item with a skill_category content item.
CREATE TABLE public.skill_category_memberships (
  skill_item_id uuid NOT NULL REFERENCES public.content_items (id) ON DELETE RESTRICT,
  category_item_id uuid NOT NULL REFERENCES public.content_items (id) ON DELETE RESTRICT,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),

  PRIMARY KEY (skill_item_id, category_item_id),
  CONSTRAINT chk_skill_category_memberships_sort_order CHECK (sort_order >= 0)
);

COMMENT ON TABLE public.skill_category_memberships IS 'Normalized membership mapping skill items into skill_category items.';

CREATE INDEX idx_skill_category_memberships_category_order
  ON public.skill_category_memberships (category_item_id, sort_order, skill_item_id);

CREATE TRIGGER trg_skill_category_memberships_types
  BEFORE INSERT OR UPDATE ON public.skill_category_memberships
  FOR EACH ROW
  EXECUTE FUNCTION private.enforce_skill_category_membership_types();

-- Preserves prior published slugs when routed project/article slugs change.
CREATE TABLE public.content_slug_redirects (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  content_item_id uuid NOT NULL REFERENCES public.content_items (id) ON DELETE RESTRICT,
  content_type text NOT NULL,
  old_slug text NOT NULL,
  new_slug text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),

  CONSTRAINT chk_content_slug_redirects_type CHECK (content_type IN ('project', 'article')),
  CONSTRAINT chk_content_slug_redirects_old_slug_format CHECK (
    old_slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'
  ),
  CONSTRAINT chk_content_slug_redirects_new_slug_format CHECK (
    new_slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'
  ),
  CONSTRAINT chk_content_slug_redirects_no_self CHECK (old_slug <> new_slug),
  CONSTRAINT uq_content_slug_redirects_type_old_slug UNIQUE (content_type, old_slug)
);

COMMENT ON TABLE public.content_slug_redirects IS 'Redirects from retired published slugs to current slugs for projects and articles.';

CREATE INDEX idx_content_slug_redirects_item
  ON public.content_slug_redirects (content_item_id);

CREATE INDEX idx_content_slug_redirects_type_new_slug
  ON public.content_slug_redirects (content_type, new_slug);

CREATE TRIGGER trg_content_slug_redirects_integrity
  BEFORE INSERT OR UPDATE ON public.content_slug_redirects
  FOR EACH ROW
  EXECUTE FUNCTION private.enforce_content_slug_redirect_integrity();

CREATE TRIGGER trg_content_items_retired_slug
  BEFORE INSERT OR UPDATE OF draft_slug, published_slug, archived_at ON public.content_items
  FOR EACH ROW
  EXECUTE FUNCTION private.enforce_content_item_retired_slug();

-- Owner-only operational audit events for publish/unpublish/media state transitions.
-- media_asset_id foreign key is added in 0003 after media_assets is created.
CREATE TABLE public.content_audit_events (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  actor_user_id uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  content_item_id uuid REFERENCES public.content_items (id) ON DELETE SET NULL,
  media_asset_id uuid,
  event_type text NOT NULL,
  event_details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),

  CONSTRAINT chk_content_audit_events_type CHECK (
    event_type IN (
      'content_published',
      'content_unpublished',
      'media_promoted',
      'media_archived',
      'media_deletion_requested',
      'media_deleted'
    )
  ),
  CONSTRAINT chk_content_audit_events_details_object CHECK (
    pg_catalog.jsonb_typeof(event_details) = 'object'
  )
);

COMMENT ON TABLE public.content_audit_events IS 'Owner operational audit trail for publish and media state transitions.';

CREATE INDEX idx_content_audit_events_created_at
  ON public.content_audit_events (created_at DESC);

CREATE INDEX idx_content_audit_events_item
  ON public.content_audit_events (content_item_id, created_at DESC)
  WHERE content_item_id IS NOT NULL;
