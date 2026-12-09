-- M5.3 Migration 0005: Storage buckets (portfolio-staging private, portfolio-public public read)
-- and strict Storage RLS policies aligned with the database permission model.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  (
    'portfolio-staging',
    'portfolio-staging',
    false,
    10485760,
    ARRAY['image/webp', 'image/png', 'image/jpeg', 'application/pdf']::text[]
  ),
  (
    'portfolio-public',
    'portfolio-public',
    true,
    10485760,
    ARRAY['image/webp', 'image/png', 'image/jpeg', 'application/pdf']::text[]
  )
ON CONFLICT (id) DO UPDATE
  SET name = EXCLUDED.name,
      public = EXCLUDED.public,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Restrict bucket metadata listing strictly to the authenticated portfolio owner.
CREATE POLICY portfolio_buckets_owner_select
  ON storage.buckets
  FOR SELECT
  TO authenticated
  USING (
    id IN ('portfolio-staging', 'portfolio-public')
    AND (SELECT private.is_portfolio_admin())
  );

-- Staging bucket: owner may read/list and upload new staged objects; no browser update or delete.
CREATE POLICY portfolio_staging_owner_select
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'portfolio-staging'
    AND (SELECT private.is_portfolio_admin())
  );

CREATE POLICY portfolio_staging_owner_insert
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'portfolio-staging'
    AND (SELECT private.is_portfolio_admin())
  );

-- Public bucket: direct public file downloads by URL bypass RLS because public = true,
-- while object listing/queries remain owner-only and all writes require server-side service_role.
CREATE POLICY portfolio_public_owner_select
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'portfolio-public'
    AND (SELECT private.is_portfolio_admin())
  );
