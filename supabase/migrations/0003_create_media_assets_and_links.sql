-- M5.2 Migration 0003: Media asset metadata, recoverable deletion states, and revision media links.

-- Enforce usage_role, MIME type, content type, and asset status consistency on content_revision_media.
CREATE OR REPLACE FUNCTION private.enforce_content_revision_media_integrity()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_content_type text;
  v_mime_type text;
  v_media_status text;
BEGIN
  SELECT ci.content_type
    INTO v_content_type
    FROM public.content_revisions cr
    JOIN public.content_items ci ON ci.id = cr.content_item_id
   WHERE cr.id = NEW.revision_id;

  IF v_content_type IS NULL THEN
    RAISE EXCEPTION 'content_revision_media.revision_id (%) does not resolve to a content item', NEW.revision_id
      USING ERRCODE = '23514';
  END IF;

  SELECT ma.mime_type, ma.status
    INTO v_mime_type, v_media_status
    FROM public.media_assets ma
   WHERE ma.id = NEW.media_asset_id;

  IF v_mime_type IS NULL THEN
    RAISE EXCEPTION 'content_revision_media.media_asset_id (%) does not exist', NEW.media_asset_id
      USING ERRCODE = '23514';
  END IF;

  IF v_media_status = 'pending_deletion'
     OR (v_media_status = 'archived' AND (TG_OP = 'INSERT' OR NEW.media_asset_id IS DISTINCT FROM OLD.media_asset_id)) THEN
    RAISE EXCEPTION 'Cannot link % media asset (%) to content revision %',
      v_media_status, NEW.media_asset_id, NEW.revision_id
      USING ERRCODE = '23514';
  END IF;

  -- Verify usage_role matches the owning content_type.
  IF NEW.usage_role IN ('portrait', 'hero', 'cv_document') AND v_content_type <> 'profile' THEN
    RAISE EXCEPTION 'usage_role % is only valid for profile revisions (got %)',
      NEW.usage_role, v_content_type
      USING ERRCODE = '23514';
  ELSIF NEW.usage_role IN ('project_cover', 'project_gallery', 'project_social') AND v_content_type <> 'project' THEN
    RAISE EXCEPTION 'usage_role % is only valid for project revisions (got %)',
      NEW.usage_role, v_content_type
      USING ERRCODE = '23514';
  ELSIF NEW.usage_role = 'site_social' AND v_content_type <> 'site_settings' THEN
    RAISE EXCEPTION 'usage_role site_social is only valid for site_settings revisions (got %)',
      v_content_type
      USING ERRCODE = '23514';
  ELSIF NEW.usage_role = 'certificate' AND v_content_type <> 'certification' THEN
    RAISE EXCEPTION 'usage_role certificate is only valid for certification revisions (got %)',
      v_content_type
      USING ERRCODE = '23514';
  END IF;

  -- Verify MIME type matches the media role expectations.
  IF NEW.usage_role = 'cv_document' AND v_mime_type <> 'application/pdf' THEN
    RAISE EXCEPTION 'usage_role cv_document requires application/pdf media (got %)', v_mime_type
      USING ERRCODE = '23514';
  ELSIF NEW.usage_role IN ('portrait', 'hero', 'project_cover', 'project_gallery', 'project_social', 'site_social')
        AND v_mime_type NOT IN ('image/webp', 'image/png', 'image/jpeg') THEN
    RAISE EXCEPTION 'usage_role % requires image media (got %)', NEW.usage_role, v_mime_type
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

-- Media metadata registry separating staged private assets from promoted public assets and pending deletions.
CREATE TABLE public.media_assets (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  status text NOT NULL DEFAULT 'staged',
  original_filename text NOT NULL,
  mime_type text NOT NULL,
  byte_size bigint NOT NULL,
  width integer,
  height integer,
  staging_object_path text,
  public_object_path text,
  default_alt_text text,
  caption text,
  checksum_sha256 text,
  uploaded_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  promoted_at timestamptz,
  archived_at timestamptz,
  deletion_requested_at timestamptz,

  CONSTRAINT chk_media_assets_status CHECK (
    status IN ('staged', 'public', 'archived', 'pending_deletion')
  ),
  CONSTRAINT chk_media_assets_filename_safe CHECK (
    pg_catalog.length(pg_catalog.btrim(original_filename)) > 0
    AND original_filename !~ '[/\\]'
    AND pg_catalog.strpos(original_filename, '..') = 0
  ),
  CONSTRAINT chk_media_assets_mime_type CHECK (
    mime_type IN ('image/webp', 'image/png', 'image/jpeg', 'application/pdf')
  ),
  CONSTRAINT chk_media_assets_byte_size CHECK (
    byte_size > 0 AND byte_size <= 10485760
  ),
  CONSTRAINT chk_media_assets_dimensions_positive CHECK (
    (width IS NULL AND height IS NULL)
    OR (
      width IS NOT NULL
      AND height IS NOT NULL
      AND width > 0
      AND height > 0
      AND mime_type <> 'application/pdf'
    )
  ),
  CONSTRAINT chk_media_assets_staging_path_safe CHECK (
    staging_object_path IS NULL
    OR (
      pg_catalog.length(pg_catalog.btrim(staging_object_path)) > 0
      AND staging_object_path !~ '^/'
      AND pg_catalog.strpos(staging_object_path, '..') = 0
    )
  ),
  CONSTRAINT chk_media_assets_public_path_safe CHECK (
    public_object_path IS NULL
    OR (
      pg_catalog.length(pg_catalog.btrim(public_object_path)) > 0
      AND public_object_path !~ '^/'
      AND pg_catalog.strpos(public_object_path, '..') = 0
    )
  ),
  CONSTRAINT chk_media_assets_checksum_hex CHECK (
    checksum_sha256 IS NULL OR checksum_sha256 ~ '^[0-9a-f]{64}$'
  ),
  CONSTRAINT chk_media_assets_state_invariants CHECK (
    (
      status = 'staged'
      AND staging_object_path IS NOT NULL
      AND public_object_path IS NULL
      AND promoted_at IS NULL
      AND archived_at IS NULL
      AND deletion_requested_at IS NULL
    )
    OR (
      status = 'public'
      AND public_object_path IS NOT NULL
      AND promoted_at IS NOT NULL
      AND archived_at IS NULL
      AND deletion_requested_at IS NULL
    )
    OR (
      status = 'archived'
      AND archived_at IS NOT NULL
      AND deletion_requested_at IS NULL
      AND (staging_object_path IS NOT NULL OR public_object_path IS NOT NULL)
    )
    OR (
      status = 'pending_deletion'
      AND deletion_requested_at IS NOT NULL
      AND (staging_object_path IS NOT NULL OR public_object_path IS NOT NULL)
    )
  )
);

COMMENT ON TABLE public.media_assets IS 'Metadata for staging and promoted public media objects; binaries stay in Supabase Storage.';

CREATE UNIQUE INDEX uq_media_assets_staging_path
  ON public.media_assets (staging_object_path)
  WHERE staging_object_path IS NOT NULL;

CREATE UNIQUE INDEX uq_media_assets_public_path
  ON public.media_assets (public_object_path)
  WHERE public_object_path IS NOT NULL;

CREATE INDEX idx_media_assets_status_created
  ON public.media_assets (status, created_at DESC);

-- Complete audit FK deferred from 0002 now that media_assets exists.
ALTER TABLE public.content_audit_events
  ADD CONSTRAINT fk_content_audit_events_media_asset
    FOREIGN KEY (media_asset_id)
    REFERENCES public.media_assets (id)
    ON DELETE SET NULL;

CREATE INDEX idx_content_audit_events_media_asset
  ON public.content_audit_events (media_asset_id, created_at DESC)
  WHERE media_asset_id IS NOT NULL;

-- Associates media assets with specific immutable content revisions and usage roles.
CREATE TABLE public.content_revision_media (
  revision_id uuid NOT NULL REFERENCES public.content_revisions (id) ON DELETE RESTRICT,
  media_asset_id uuid NOT NULL REFERENCES public.media_assets (id) ON DELETE RESTRICT,
  usage_role text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  alt_text_override text,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),

  PRIMARY KEY (revision_id, media_asset_id, usage_role),
  CONSTRAINT chk_content_revision_media_role CHECK (
    usage_role IN (
      'portrait',
      'hero',
      'project_cover',
      'project_gallery',
      'project_social',
      'site_social',
      'certificate',
      'cv_document'
    )
  ),
  CONSTRAINT chk_content_revision_media_sort_order CHECK (sort_order >= 0)
);

COMMENT ON TABLE public.content_revision_media IS 'Links immutable content revisions to media assets with role, MIME, and reference-safety enforcement.';

CREATE INDEX idx_content_revision_media_asset
  ON public.content_revision_media (media_asset_id, revision_id);

CREATE INDEX idx_content_revision_media_rev_role_order
  ON public.content_revision_media (revision_id, usage_role, sort_order);

CREATE TRIGGER trg_content_revision_media_integrity
  BEFORE INSERT OR UPDATE ON public.content_revision_media
  FOR EACH ROW
  EXECUTE FUNCTION private.enforce_content_revision_media_integrity();
