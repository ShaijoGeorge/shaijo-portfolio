-- M5.2 Migration 0001: Private/public schema primitives, admin identity, content items, and immutable revisions.

CREATE SCHEMA IF NOT EXISTS private;

-- Shared updated_at trigger helper for mutable tables.
CREATE OR REPLACE FUNCTION private.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := pg_catalog.clock_timestamp();
  RETURN NEW;
END;
$$;

-- Prevent changing an existing content item's permanent content_type.
CREATE OR REPLACE FUNCTION private.prevent_content_item_type_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.content_type IS DISTINCT FROM OLD.content_type THEN
    RAISE EXCEPTION 'content_items.content_type is immutable once created (item %, old %, new %)',
      OLD.id, OLD.content_type, NEW.content_type
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

-- Enforce append-only immutability on content_revisions payload/identity columns while allowing
-- auth.users(id) ON DELETE SET NULL on created_by.
CREATE OR REPLACE FUNCTION private.prevent_content_revision_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'content_revisions are immutable and cannot be deleted (revision %)', OLD.id
      USING ERRCODE = '23514';
  END IF;

  IF ROW(NEW.id, NEW.content_item_id, NEW.revision_number, NEW.schema_version, NEW.payload, NEW.created_at)
     IS DISTINCT FROM
     ROW(OLD.id, OLD.content_item_id, OLD.revision_number, OLD.schema_version, OLD.payload, OLD.created_at) THEN
    RAISE EXCEPTION 'content_revisions are immutable and cannot be modified (revision %)', OLD.id
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

-- Explicit owner/admin allowlist. Deleting an active admin auth user is restricted to preserve provenance.
CREATE TABLE public.portfolio_admins (
  user_id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL
);

COMMENT ON TABLE public.portfolio_admins IS 'Explicit allowlist of authenticated Supabase users authorized as portfolio owners/admins.';

-- Permanent content identity and separated draft/published pointers and metadata.
CREATE TABLE public.content_items (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  content_type text NOT NULL,
  draft_slug text,
  published_slug text,
  draft_revision_id uuid,
  published_revision_id uuid,
  draft_sort_order integer NOT NULL DEFAULT 0,
  published_sort_order integer NOT NULL DEFAULT 0,
  draft_is_enabled boolean NOT NULL DEFAULT true,
  published_is_enabled boolean NOT NULL DEFAULT false,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  published_at timestamptz,
  created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,

  CONSTRAINT chk_content_items_type CHECK (
    content_type IN (
      'profile',
      'project',
      'experience',
      'skill_category',
      'skill',
      'education',
      'certification',
      'article',
      'navigation_item',
      'social_link',
      'contact_link',
      'site_settings',
      'section_configuration'
    )
  ),
  CONSTRAINT chk_content_items_draft_slug_format CHECK (
    draft_slug IS NULL OR draft_slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'
  ),
  CONSTRAINT chk_content_items_published_slug_format CHECK (
    published_slug IS NULL OR published_slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'
  ),
  CONSTRAINT chk_content_items_slug_required_for_routed_draft CHECK (
    content_type NOT IN ('project', 'article') OR draft_slug IS NOT NULL
  ),
  CONSTRAINT chk_content_items_sort_orders_non_negative CHECK (
    draft_sort_order >= 0 AND published_sort_order >= 0
  ),
  CONSTRAINT chk_content_items_published_requires_revision CHECK (
    NOT published_is_enabled OR (published_revision_id IS NOT NULL AND archived_at IS NULL)
  ),
  CONSTRAINT chk_content_items_published_slug_for_routed CHECK (
    published_revision_id IS NULL OR content_type NOT IN ('project', 'article') OR published_slug IS NOT NULL
  ),
  CONSTRAINT chk_content_items_archived_not_public CHECK (
    archived_at IS NULL OR published_is_enabled = false
  )
);

COMMENT ON TABLE public.content_items IS 'Permanent content entity records separating mutable draft state from published revision pointers.';

CREATE UNIQUE INDEX uq_content_items_singletons
  ON public.content_items (content_type)
  WHERE content_type IN ('profile', 'site_settings', 'section_configuration')
    AND archived_at IS NULL;

CREATE UNIQUE INDEX uq_content_items_draft_slug
  ON public.content_items (content_type, draft_slug)
  WHERE draft_slug IS NOT NULL
    AND archived_at IS NULL;

CREATE UNIQUE INDEX uq_content_items_published_slug
  ON public.content_items (content_type, published_slug)
  WHERE published_slug IS NOT NULL
    AND published_revision_id IS NOT NULL
    AND archived_at IS NULL;

CREATE INDEX idx_content_items_type_published_sort
  ON public.content_items (content_type, published_sort_order, id)
  WHERE published_is_enabled = true
    AND published_revision_id IS NOT NULL
    AND archived_at IS NULL;

CREATE INDEX idx_content_items_type_draft_sort
  ON public.content_items (content_type, draft_sort_order, updated_at DESC)
  WHERE archived_at IS NULL;

CREATE INDEX idx_content_items_updated_at
  ON public.content_items (updated_at DESC);

CREATE INDEX idx_content_items_draft_revision
  ON public.content_items (draft_revision_id)
  WHERE draft_revision_id IS NOT NULL;

CREATE INDEX idx_content_items_published_revision
  ON public.content_items (published_revision_id)
  WHERE published_revision_id IS NOT NULL;

CREATE TRIGGER trg_content_items_set_updated_at
  BEFORE UPDATE ON public.content_items
  FOR EACH ROW
  EXECUTE FUNCTION private.set_updated_at();

CREATE TRIGGER trg_content_items_prevent_type_change
  BEFORE UPDATE OF content_type ON public.content_items
  FOR EACH ROW
  EXECUTE FUNCTION private.prevent_content_item_type_change();

-- Immutable saved versions of each content item's JSONB payload.
CREATE TABLE public.content_revisions (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  content_item_id uuid NOT NULL REFERENCES public.content_items (id) ON DELETE RESTRICT,
  revision_number integer NOT NULL,
  schema_version integer NOT NULL DEFAULT 1,
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,

  CONSTRAINT chk_content_revisions_positive_numbers CHECK (
    revision_number > 0 AND schema_version > 0
  ),
  CONSTRAINT chk_content_revisions_payload_object CHECK (
    pg_catalog.jsonb_typeof(payload) = 'object'
  ),
  CONSTRAINT uq_content_revisions_item_revision_number UNIQUE (content_item_id, revision_number),
  CONSTRAINT uq_content_revisions_id_item UNIQUE (id, content_item_id)
);

COMMENT ON TABLE public.content_revisions IS 'Append-only versioned JSONB payloads belonging to content_items.';

CREATE INDEX idx_content_revisions_item_revision_desc
  ON public.content_revisions (content_item_id, revision_number DESC, created_at DESC);

CREATE TRIGGER trg_content_revisions_immutable
  BEFORE UPDATE OR DELETE ON public.content_revisions
  FOR EACH ROW
  EXECUTE FUNCTION private.prevent_content_revision_mutation();

-- Composite deferrable foreign keys guarantee pointers can only reference revisions belonging to the same content item.
ALTER TABLE public.content_items
  ADD CONSTRAINT fk_content_items_draft_revision
    FOREIGN KEY (draft_revision_id, id)
    REFERENCES public.content_revisions (id, content_item_id)
    ON DELETE RESTRICT
    DEFERRABLE INITIALLY DEFERRED,
  ADD CONSTRAINT fk_content_items_published_revision
    FOREIGN KEY (published_revision_id, id)
    REFERENCES public.content_revisions (id, content_item_id)
    ON DELETE RESTRICT
    DEFERRABLE INITIALLY DEFERRED;
