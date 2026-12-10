-- M7.2 Security & Seed Completeness Tests: portfolio-snapshots bucket,
-- get_published_skill_category_memberships(), and full seeded portfolio visibility (pgTAP).
BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_extension WHERE extname = 'pgtap') THEN
    CREATE EXTENSION pgtap WITH SCHEMA extensions;
  END IF;
END
$$;

SELECT extensions.plan(29);

-- ============================================================================
-- 1. Bucket configuration checks (portfolio-snapshots)
-- ============================================================================
SELECT extensions.is(
  (SELECT public FROM storage.buckets WHERE id = 'portfolio-snapshots'),
  true,
  'portfolio-snapshots bucket exists with public = true'
);

SELECT extensions.is(
  (SELECT file_size_limit FROM storage.buckets WHERE id = 'portfolio-snapshots'),
  2097152::bigint,
  'portfolio-snapshots restricts file_size_limit to 2 MiB'
);

SELECT extensions.is(
  (SELECT allowed_mime_types FROM storage.buckets WHERE id = 'portfolio-snapshots'),
  ARRAY['application/json']::text[],
  'portfolio-snapshots allows application/json uploads only'
);

-- ============================================================================
-- 2. Trusted service_role write + anon/non-owner/owner Storage boundaries
-- ============================================================================
SET LOCAL ROLE service_role;

SELECT extensions.lives_ok(
  $$
    INSERT INTO storage.objects (bucket_id, name, metadata)
    VALUES ('portfolio-snapshots', 'snapshots/v1/portfolio-test.json', '{"mimetype":"application/json"}'::jsonb)
  $$,
  'service_role can write published JSON snapshot into portfolio-snapshots'
);

RESET ROLE;

-- Anonymous visitor: cannot list bucket or objects and cannot upload or modify
SET LOCAL ROLE anon;
SELECT pg_catalog.set_config('request.jwt.claims', '{"role":"anon"}', true);

SELECT extensions.is(
  (SELECT count(*)::integer FROM storage.buckets WHERE id = 'portfolio-snapshots'),
  0,
  'anon cannot list portfolio-snapshots bucket metadata'
);

SELECT extensions.is(
  (SELECT count(*)::integer FROM storage.objects WHERE bucket_id = 'portfolio-snapshots'),
  0,
  'anon cannot enumerate objects in portfolio-snapshots'
);

SELECT extensions.throws_ok(
  $$
    SET LOCAL ROLE anon;
    INSERT INTO storage.objects (bucket_id, name) VALUES ('portfolio-snapshots', 'snapshots/v1/forged.json');
  $$,
  '42501',
  NULL,
  'anon cannot upload objects into portfolio-snapshots'
);

UPDATE storage.objects
   SET name = 'snapshots/v1/anon-tampered.json'
 WHERE bucket_id = 'portfolio-snapshots';

RESET ROLE;
SELECT extensions.is(
  (SELECT count(*)::integer FROM storage.objects WHERE bucket_id = 'portfolio-snapshots' AND name = 'snapshots/v1/portfolio-test.json'),
  1,
  'anon cannot rename or modify existing snapshot objects'
);

-- Authenticated non-owner: blocked just like anon
SET LOCAL ROLE authenticated;
SELECT pg_catalog.set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-4000-a000-000000000002","role":"authenticated"}',
  true
);

SELECT extensions.is(
  (SELECT count(*)::integer FROM storage.buckets WHERE id = 'portfolio-snapshots'),
  0,
  'authenticated non-owner cannot list portfolio-snapshots bucket'
);

SELECT extensions.is(
  (SELECT count(*)::integer FROM storage.objects WHERE bucket_id = 'portfolio-snapshots'),
  0,
  'authenticated non-owner cannot list portfolio-snapshots objects'
);

SELECT extensions.throws_ok(
  $$
    SET LOCAL ROLE authenticated;
    SELECT pg_catalog.set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-000000000002","role":"authenticated"}', true);
    INSERT INTO storage.objects (bucket_id, name) VALUES ('portfolio-snapshots', 'snapshots/v1/nonowner.json');
  $$,
  '42501',
  NULL,
  'authenticated non-owner cannot upload into portfolio-snapshots'
);

RESET ROLE;
SELECT pg_catalog.set_config('request.jwt.claims', '', true);

-- Authenticated owner: read/list only, no direct writes/updates/deletes
SET LOCAL ROLE authenticated;
SELECT pg_catalog.set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-4000-a000-000000000001","role":"authenticated"}',
  true
);

SELECT extensions.is(
  (SELECT count(*)::integer FROM storage.buckets WHERE id = 'portfolio-snapshots'),
  1,
  'authenticated owner can inspect portfolio-snapshots bucket metadata'
);

SELECT extensions.is(
  (SELECT count(*)::integer FROM storage.objects WHERE bucket_id = 'portfolio-snapshots'),
  1,
  'authenticated owner can list published objects in portfolio-snapshots'
);

SELECT extensions.throws_ok(
  $$
    SET LOCAL ROLE authenticated;
    SELECT pg_catalog.set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-000000000001","role":"authenticated"}', true);
    INSERT INTO storage.objects (bucket_id, name) VALUES ('portfolio-snapshots', 'snapshots/v1/owner-direct.json');
  $$,
  '42501',
  NULL,
  'owner cannot bypass trusted Edge publish to upload directly into portfolio-snapshots'
);

UPDATE storage.objects
   SET name = 'snapshots/v1/owner-tampered.json'
 WHERE bucket_id = 'portfolio-snapshots';

SELECT extensions.is(
  (SELECT count(*)::integer FROM storage.objects WHERE bucket_id = 'portfolio-snapshots' AND name = 'snapshots/v1/portfolio-test.json'),
  1,
  'owner cannot overwrite or rename existing snapshot objects'
);

SELECT extensions.throws_ok(
  $$ DELETE FROM storage.objects WHERE bucket_id = 'portfolio-snapshots' $$,
  'Direct deletion from storage tables is not allowed. Use the Storage API instead.',
  'owner cannot directly SQL-delete snapshot objects'
);

RESET ROLE;
SELECT pg_catalog.set_config('request.jwt.claims', '', true);

-- ============================================================================
-- 3. Public RPC skill membership & complete seed visibility checks
-- ============================================================================
SET LOCAL ROLE anon;
SELECT pg_catalog.set_config('request.jwt.claims', '{"role":"anon"}', true);

SELECT extensions.is(
  (SELECT count(*)::integer FROM public.get_published_skill_category_memberships()),
  39,
  'get_published_skill_category_memberships returns all 39 published skill links'
);

SELECT extensions.is(
  (
    SELECT count(*)::integer
      FROM public.get_published_skill_category_memberships()
     WHERE skill_item_id = 'd0000000-0000-4000-8000-000000000022'
  ),
  0,
  'get_published_skill_category_memberships excludes draft-only skills'
);

SELECT extensions.is(
  (
    SELECT count(*)::integer
      FROM public.get_published_content()
     WHERE id IN (
       'd0000000-0000-4000-8000-000000000209',
       'd0000000-0000-4000-8000-000000000309',
       'd0000000-0000-4000-8000-000000000509'
     )
  ),
  0,
  'get_published_content excludes disabled navigation, draft experience, and archived certification fixtures'
);

SELECT extensions.is((SELECT count(*)::integer FROM public.get_published_content('project')), 6, 'seed exposes all 6 published projects');
SELECT extensions.is((SELECT count(*)::integer FROM public.get_published_content('skill_category')), 3, 'seed exposes all 3 published skill categories');
SELECT extensions.is((SELECT count(*)::integer FROM public.get_published_content('skill')), 39, 'seed exposes all 39 published skills');
SELECT extensions.is((SELECT count(*)::integer FROM public.get_published_content('experience')), 1, 'seed exposes published experience');
SELECT extensions.is((SELECT count(*)::integer FROM public.get_published_content('education')), 1, 'seed exposes published education');
SELECT extensions.is((SELECT count(*)::integer FROM public.get_published_content('certification')), 7, 'seed exposes all 7 published certifications');
SELECT extensions.is((SELECT count(*)::integer FROM public.get_published_content('navigation_item')), 5, 'seed exposes all 5 published navigation items');
SELECT extensions.is((SELECT count(*)::integer FROM public.get_published_content('social_link')), 3, 'seed exposes all 3 published social links');
SELECT extensions.is((SELECT count(*)::integer FROM public.get_published_content('contact_link')), 3, 'seed exposes all 3 published contact links');
SELECT extensions.is(
  (
    SELECT count(*)::integer
      FROM public.get_published_content()
     WHERE content_type IN ('profile', 'site_settings', 'section_configuration')
  ),
  3,
  'seed exposes all 3 required published singleton items'
);

RESET ROLE;

SELECT * FROM extensions.finish();

ROLLBACK;
