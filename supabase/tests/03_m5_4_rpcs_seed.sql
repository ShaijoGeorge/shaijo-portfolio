-- M5.4 Security & Functional Tests: Public/Owner/Trusted RPCs & Synthetic Seed Data (pgTAP)
BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_extension WHERE extname = 'pgtap') THEN
    CREATE EXTENSION pgtap WITH SCHEMA extensions;
  END IF;
END
$$;

SELECT extensions.plan(80);

-- ============================================================================
-- 1. Verify synthetic seed state (no real accounts, clean draft/published split)
-- ============================================================================
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.portfolio_admins WHERE user_id = '00000000-0000-4000-a000-000000000001'),
  1,
  'seed provisions synthetic portfolio owner in portfolio_admins'
);

SELECT extensions.is(
  (SELECT count(*)::integer FROM auth.users WHERE email LIKE '%@portfolio.test'),
  2,
  'seed uses synthetic .test auth user identities only'
);

-- ============================================================================
-- 2. Verify exact PostgreSQL EXECUTE privilege matrix across all 11 RPCs
-- ============================================================================
-- Public read RPCs: callable by anon, authenticated, service_role; PUBLIC revoked
SELECT extensions.is(pg_catalog.has_function_privilege('public', 'public.get_published_content(text)', 'EXECUTE'), false, 'PUBLIC lacks EXECUTE on get_published_content');
SELECT extensions.is(pg_catalog.has_function_privilege('anon', 'public.get_published_content(text)', 'EXECUTE'), true, 'anon can execute get_published_content');
SELECT extensions.is(pg_catalog.has_function_privilege('authenticated', 'public.get_published_content(text)', 'EXECUTE'), true, 'authenticated can execute get_published_content');
SELECT extensions.is(pg_catalog.has_function_privilege('service_role', 'public.get_published_content(text)', 'EXECUTE'), true, 'service_role can execute get_published_content');

SELECT extensions.is(pg_catalog.has_function_privilege('public', 'public.get_published_project_skills()', 'EXECUTE'), false, 'PUBLIC lacks EXECUTE on get_published_project_skills');
SELECT extensions.is(pg_catalog.has_function_privilege('anon', 'public.get_published_project_skills()', 'EXECUTE'), true, 'anon can execute get_published_project_skills');
SELECT extensions.is(pg_catalog.has_function_privilege('public', 'public.get_published_content_media()', 'EXECUTE'), false, 'PUBLIC lacks EXECUTE on get_published_content_media');
SELECT extensions.is(pg_catalog.has_function_privilege('anon', 'public.get_published_content_media()', 'EXECUTE'), true, 'anon can execute get_published_content_media');
SELECT extensions.is(pg_catalog.has_function_privilege('public', 'public.get_published_slug_redirects()', 'EXECUTE'), false, 'PUBLIC lacks EXECUTE on get_published_slug_redirects');
SELECT extensions.is(pg_catalog.has_function_privilege('anon', 'public.get_published_slug_redirects()', 'EXECUTE'), true, 'anon can execute get_published_slug_redirects');

-- Owner-callable RPCs: PUBLIC & anon revoked; authenticated & service_role granted
SELECT extensions.is(pg_catalog.has_function_privilege('public', 'public.save_content_draft(uuid, text, jsonb, integer, text, integer, boolean, uuid[], jsonb)', 'EXECUTE'), false, 'PUBLIC lacks EXECUTE on save_content_draft');
SELECT extensions.is(pg_catalog.has_function_privilege('anon', 'public.save_content_draft(uuid, text, jsonb, integer, text, integer, boolean, uuid[], jsonb)', 'EXECUTE'), false, 'anon lacks EXECUTE on save_content_draft');
SELECT extensions.is(pg_catalog.has_function_privilege('authenticated', 'public.save_content_draft(uuid, text, jsonb, integer, text, integer, boolean, uuid[], jsonb)', 'EXECUTE'), true, 'authenticated has EXECUTE on save_content_draft');
SELECT extensions.is(pg_catalog.has_function_privilege('service_role', 'public.save_content_draft(uuid, text, jsonb, integer, text, integer, boolean, uuid[], jsonb)', 'EXECUTE'), true, 'service_role has EXECUTE on save_content_draft');

SELECT extensions.is(pg_catalog.has_function_privilege('anon', 'public.unpublish_content_item(uuid)', 'EXECUTE'), false, 'anon lacks EXECUTE on unpublish_content_item');
SELECT extensions.is(pg_catalog.has_function_privilege('authenticated', 'public.unpublish_content_item(uuid)', 'EXECUTE'), true, 'authenticated has EXECUTE on unpublish_content_item');
SELECT extensions.is(pg_catalog.has_function_privilege('anon', 'public.register_staged_media(text, text, bigint, text, integer, integer, text, text, text)', 'EXECUTE'), false, 'anon lacks EXECUTE on register_staged_media');
SELECT extensions.is(pg_catalog.has_function_privilege('authenticated', 'public.register_staged_media(text, text, bigint, text, integer, integer, text, text, text)', 'EXECUTE'), true, 'authenticated has EXECUTE on register_staged_media');
SELECT extensions.is(pg_catalog.has_function_privilege('anon', 'public.update_staged_media_metadata(uuid, text, text, text)', 'EXECUTE'), false, 'anon lacks EXECUTE on update_staged_media_metadata');
SELECT extensions.is(pg_catalog.has_function_privilege('authenticated', 'public.update_staged_media_metadata(uuid, text, text, text)', 'EXECUTE'), true, 'authenticated has EXECUTE on update_staged_media_metadata');

-- Trusted service-role-only RPCs: PUBLIC, anon, authenticated ALL revoked; service_role only
SELECT extensions.is(pg_catalog.has_function_privilege('public', 'public.publish_content_item(uuid, uuid, uuid)', 'EXECUTE'), false, 'PUBLIC lacks EXECUTE on publish_content_item');
SELECT extensions.is(pg_catalog.has_function_privilege('anon', 'public.publish_content_item(uuid, uuid, uuid)', 'EXECUTE'), false, 'anon lacks EXECUTE on publish_content_item');
SELECT extensions.is(pg_catalog.has_function_privilege('authenticated', 'public.publish_content_item(uuid, uuid, uuid)', 'EXECUTE'), false, 'authenticated lacks EXECUTE on publish_content_item');
SELECT extensions.is(pg_catalog.has_function_privilege('service_role', 'public.publish_content_item(uuid, uuid, uuid)', 'EXECUTE'), true, 'service_role has EXECUTE on publish_content_item');

SELECT extensions.is(pg_catalog.has_function_privilege('anon', 'public.set_content_published_visibility(uuid, boolean, uuid)', 'EXECUTE'), false, 'anon lacks EXECUTE on set_content_published_visibility');
SELECT extensions.is(pg_catalog.has_function_privilege('authenticated', 'public.set_content_published_visibility(uuid, boolean, uuid)', 'EXECUTE'), false, 'authenticated lacks EXECUTE on set_content_published_visibility');
SELECT extensions.is(pg_catalog.has_function_privilege('service_role', 'public.set_content_published_visibility(uuid, boolean, uuid)', 'EXECUTE'), true, 'service_role has EXECUTE on set_content_published_visibility');

SELECT extensions.is(pg_catalog.has_function_privilege('anon', 'public.delete_unused_media(uuid, uuid)', 'EXECUTE'), false, 'anon lacks EXECUTE on delete_unused_media');
SELECT extensions.is(pg_catalog.has_function_privilege('authenticated', 'public.delete_unused_media(uuid, uuid)', 'EXECUTE'), false, 'authenticated lacks EXECUTE on delete_unused_media');
SELECT extensions.is(pg_catalog.has_function_privilege('service_role', 'public.delete_unused_media(uuid, uuid)', 'EXECUTE'), true, 'service_role has EXECUTE on delete_unused_media');

-- ============================================================================
-- 3. Public read RPC behaviour under anon (only published/enabled, no drafts)
-- ============================================================================
SET LOCAL ROLE anon;
SELECT pg_catalog.set_config('request.jwt.claims', '{"role":"anon"}', true);

-- Updated in M7.2 to match the full mockPortfolio-derived seed dataset (71 published items
-- across singletons, 6 projects, 3 skill categories, 39 skills, navigation, experience,
-- education, certifications, and links; 7 draft/disabled/archived fixtures remain excluded).
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.get_published_content()),
  71,
  'anon get_published_content returns all 71 published enabled unarchived items only'
);

SELECT extensions.is(
  (SELECT payload ->> 'headline' FROM public.get_published_content('profile')),
  'Shaijo George, software developer building web systems and mobile apps.',
  'get_published_content serves published profile revision rather than draft revision 2'
);

SELECT extensions.is(
  (SELECT slug FROM public.get_published_content('project') WHERE id = 'd0000000-0000-4000-8000-000000000010'),
  'simplifythem',
  'get_published_content exposes published_slug and hides draft_slug'
);

SELECT extensions.is(
  (SELECT count(*)::integer FROM public.get_published_content('project') WHERE id IN ('d0000000-0000-4000-8000-000000000011', 'd0000000-0000-4000-8000-000000000012', 'd0000000-0000-4000-8000-000000000013')),
  0,
  'get_published_content excludes draft-only, disabled, and archived projects'
);

SELECT extensions.is(
  (SELECT count(*)::integer FROM public.get_published_project_skills()),
  1,
  'get_published_project_skills returns published skill on published project rev and excludes unpublished skills'
);

SELECT extensions.is(
  (SELECT skill_payload ->> 'name' FROM public.get_published_project_skills() LIMIT 1),
  'PostgreSQL',
  'get_published_project_skills returns expected published skill payload'
);

SELECT extensions.is(
  (SELECT count(*)::integer FROM public.get_published_content_media()),
  1,
  'get_published_content_media returns promoted public media for published rev only and excludes staged draft media'
);

SELECT extensions.is(
  (SELECT alt_text FROM public.get_published_content_media() LIMIT 1),
  'SimplifyThem cover override alt text',
  'get_published_content_media applies alt_text_override precedence'
);

SELECT extensions.is(
  (SELECT count(*)::integer FROM public.get_published_slug_redirects()),
  1,
  'get_published_slug_redirects includes valid published redirect and excludes disabled-item redirect'
);

SELECT extensions.is(
  (SELECT old_slug FROM public.get_published_slug_redirects() LIMIT 1),
  'legacy-simplifythem',
  'get_published_slug_redirects returns expected active redirect'
);

RESET ROLE;
SELECT pg_catalog.set_config('request.jwt.claims', '', true);

-- Verify anon cannot invoke owner or trusted RPCs
SELECT extensions.throws_ok($$ SET LOCAL ROLE anon; SELECT * FROM public.save_content_draft(NULL, 'experience', '{}'::jsonb); $$, '42501', NULL, 'anon rejected by save_content_draft');
SELECT extensions.throws_ok($$ SET LOCAL ROLE anon; SELECT * FROM public.unpublish_content_item('d0000000-0000-4000-8000-000000000010'); $$, '42501', NULL, 'anon rejected by unpublish_content_item');
SELECT extensions.throws_ok($$ SET LOCAL ROLE anon; SELECT * FROM public.register_staged_media('x.png', 'image/png', 1024, 'uploads/x.png'); $$, '42501', NULL, 'anon rejected by register_staged_media');
SELECT extensions.throws_ok($$ SET LOCAL ROLE anon; SELECT * FROM public.update_staged_media_metadata('d4000000-0000-4000-8000-000000000002', 'alt'); $$, '42501', NULL, 'anon rejected by update_staged_media_metadata');
SELECT extensions.throws_ok($$ SET LOCAL ROLE anon; SELECT * FROM public.publish_content_item('d0000000-0000-4000-8000-000000000011'); $$, '42501', NULL, 'anon rejected by publish_content_item');
SELECT extensions.throws_ok($$ SET LOCAL ROLE anon; SELECT * FROM public.set_content_published_visibility('d0000000-0000-4000-8000-000000000012', true); $$, '42501', NULL, 'anon rejected by set_content_published_visibility');
SELECT extensions.throws_ok($$ SET LOCAL ROLE anon; SELECT * FROM public.delete_unused_media('d4000000-0000-4000-8000-000000000003'); $$, '42501', NULL, 'anon rejected by delete_unused_media');

-- ============================================================================
-- 4. Authenticated non-owner blocked from owner & trusted RPCs
-- ============================================================================
SELECT extensions.throws_ok(
  $$
    SET LOCAL ROLE authenticated;
    SELECT pg_catalog.set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-000000000002","role":"authenticated"}', true);
    SELECT * FROM public.save_content_draft(NULL, 'experience', '{"company":"X"}'::jsonb);
  $$,
  '42501',
  NULL,
  'non-owner rejected by save_content_draft'
);

SELECT extensions.throws_ok(
  $$
    SET LOCAL ROLE authenticated;
    SELECT pg_catalog.set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-000000000002","role":"authenticated"}', true);
    SELECT * FROM public.unpublish_content_item('d0000000-0000-4000-8000-000000000010');
  $$,
  '42501',
  NULL,
  'non-owner rejected by unpublish_content_item'
);

SELECT extensions.throws_ok(
  $$
    SET LOCAL ROLE authenticated;
    SELECT pg_catalog.set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-000000000002","role":"authenticated"}', true);
    SELECT * FROM public.register_staged_media('x.png', 'image/png', 1024, 'uploads/nonowner.png');
  $$,
  '42501',
  NULL,
  'non-owner rejected by register_staged_media'
);

SELECT extensions.throws_ok(
  $$
    SET LOCAL ROLE authenticated;
    SELECT pg_catalog.set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-000000000002","role":"authenticated"}', true);
    SELECT * FROM public.update_staged_media_metadata('d4000000-0000-4000-8000-000000000002', 'tampered');
  $$,
  '42501',
  NULL,
  'non-owner rejected by update_staged_media_metadata'
);

SELECT extensions.throws_ok(
  $$
    SET LOCAL ROLE authenticated;
    SELECT pg_catalog.set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-000000000002","role":"authenticated"}', true);
    SELECT * FROM public.publish_content_item('d0000000-0000-4000-8000-000000000011');
  $$,
  '42501',
  NULL,
  'non-owner cannot invoke publish_content_item'
);

SELECT extensions.throws_ok(
  $$
    SET LOCAL ROLE authenticated;
    SELECT pg_catalog.set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-000000000002","role":"authenticated"}', true);
    SELECT * FROM public.set_content_published_visibility('d0000000-0000-4000-8000-000000000012', true);
  $$,
  '42501',
  NULL,
  'non-owner cannot invoke set_content_published_visibility'
);

SELECT extensions.throws_ok(
  $$
    SET LOCAL ROLE authenticated;
    SELECT pg_catalog.set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-000000000002","role":"authenticated"}', true);
    SELECT * FROM public.delete_unused_media('d4000000-0000-4000-8000-000000000003');
  $$,
  '42501',
  NULL,
  'non-owner cannot invoke delete_unused_media'
);

-- ============================================================================
-- 5. Authenticated owner workflows & remaining browser boundaries
-- ============================================================================
-- Owner CANNOT invoke trusted service-role-only RPCs
SELECT extensions.throws_ok(
  $$
    SET LOCAL ROLE authenticated;
    SELECT pg_catalog.set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-000000000001","role":"authenticated"}', true);
    SELECT * FROM public.publish_content_item('d0000000-0000-4000-8000-000000000011');
  $$,
  '42501',
  NULL,
  'authenticated owner cannot bypass M7 boundary to call publish_content_item directly'
);

SELECT extensions.throws_ok(
  $$
    SET LOCAL ROLE authenticated;
    SELECT pg_catalog.set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-000000000001","role":"authenticated"}', true);
    SELECT * FROM public.set_content_published_visibility('d0000000-0000-4000-8000-000000000012', true);
  $$,
  '42501',
  NULL,
  'authenticated owner cannot call set_content_published_visibility directly'
);

SELECT extensions.throws_ok(
  $$
    SET LOCAL ROLE authenticated;
    SELECT pg_catalog.set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-000000000001","role":"authenticated"}', true);
    SELECT * FROM public.delete_unused_media('d4000000-0000-4000-8000-000000000003');
  $$,
  '42501',
  NULL,
  'authenticated owner cannot call delete_unused_media directly'
);

-- Owner registers staged media, updates metadata, saves draft revisions, and unpublishes
SET LOCAL ROLE authenticated;
SELECT pg_catalog.set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-4000-a000-000000000001","role":"authenticated"}',
  true
);

SELECT extensions.is(
  (
    SELECT status
      FROM public.register_staged_media(
        'owner-diagram.webp',
        'image/webp',
        54321,
        'owner/uploads/owner-diagram.webp',
        1200,
        800,
        'Initial alt text',
        'Initial caption'
      )
  ),
  'staged',
  'owner register_staged_media creates asset in staged status only'
);

SELECT extensions.is(
  (
    SELECT default_alt_text
      FROM public.update_staged_media_metadata(
        (SELECT id FROM public.media_assets WHERE staging_object_path = 'owner/uploads/owner-diagram.webp'),
        'Updated alt text',
        'Updated caption',
        'renamed-diagram.webp'
      )
  ),
  'Updated alt text',
  'owner update_staged_media_metadata updates staged alt text and metadata cleanly'
);

-- Owner cannot use update_staged_media_metadata on already-public asset
SELECT extensions.throws_ok(
  $$
    SELECT * FROM public.update_staged_media_metadata(
      'd4000000-0000-4000-8000-000000000001',
      'Attempted tamper'
    )
  $$,
  '23514',
  NULL,
  'update_staged_media_metadata rejects non-staged public media assets'
);

-- Owner creates a new project draft + revision 1 via save_content_draft, then appends revision 2
SELECT extensions.is(
  (
    SELECT revision_number
      FROM public.save_content_draft(
        NULL,
        'project',
        '{"title":"New Owner Draft Project","stack":["TypeScript"]}'::jsonb,
        1,
        'owner-new-draft',
        5,
        true,
        ARRAY['d0000000-0000-4000-8000-000000000021']::uuid[],
        pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object(
            'media_asset_id', (SELECT id FROM public.media_assets WHERE staging_object_path = 'owner/uploads/owner-diagram.webp'),
            'usage_role', 'project_cover'
          )
        )
      )
  ),
  1,
  'owner save_content_draft creates new content_item and immutable revision 1'
);

SELECT extensions.is(
  (
    SELECT revision_number
      FROM public.save_content_draft(
        (SELECT id FROM public.content_items WHERE draft_slug = 'owner-new-draft'),
        NULL,
        '{"title":"New Owner Draft Project v2","stack":["TypeScript","PostgreSQL"]}'::jsonb,
        1,
        NULL,
        NULL,
        NULL,
        NULL,
        pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object(
            'media_asset_id', 'd4000000-0000-4000-8000-000000000001',
            'usage_role', 'project_cover'
          )
        )
      )
  ),
  2,
  'owner save_content_draft appends revision 2 while preserving revision 1'
);

-- Unpublish existing published item preserves draft and removes public visibility
SELECT extensions.is(
  (SELECT is_published FROM public.unpublish_content_item('d0000000-0000-4000-8000-000000000010')),
  false,
  'owner unpublish_content_item clears public state'
);

SELECT extensions.is(
  (
    SELECT (published_revision_id IS NULL AND published_is_enabled = false AND draft_revision_id IS NOT NULL)
      FROM public.content_items
     WHERE id = 'd0000000-0000-4000-8000-000000000010'
  ),
  true,
  'unpublish preserves draft_revision_id while clearing published_revision_id'
);

SELECT extensions.is(
  (
    SELECT count(*)::integer
      FROM public.content_audit_events
     WHERE content_item_id = 'd0000000-0000-4000-8000-000000000010'
       AND event_type = 'content_unpublished'
  ),
  1,
  'unpublish_content_item records content_unpublished audit event'
);

RESET ROLE;
SELECT pg_catalog.set_config('request.jwt.claims', '', true);

-- Confirm public reader no longer sees unpublished project or its redirect, nor newly saved draft
SELECT extensions.is(
  (
    SELECT count(*)::integer
      FROM public.get_published_content('project')
     WHERE id = 'd0000000-0000-4000-8000-000000000010'
        OR slug = 'owner-new-draft'
  ),
  0,
  'anon public reads exclude newly saved draft and unpublished project'
);

-- ============================================================================
-- 6. Trusted service_role publishing, visibility, redirect, and media cleanup workflows
-- ============================================================================
SET LOCAL ROLE service_role;

-- Reject publishing a revision linked to unpromoted staged media
SELECT extensions.throws_ok(
  $$
    SELECT * FROM public.publish_content_item(
      (SELECT id FROM public.content_items WHERE draft_slug = 'owner-new-draft'),
      (
        SELECT cr.id
          FROM public.content_revisions cr
          JOIN public.content_items ci ON ci.id = cr.content_item_id
         WHERE ci.draft_slug = 'owner-new-draft' AND cr.revision_number = 1
      ),
      '00000000-0000-4000-a000-000000000001'
    )
  $$,
  '23514',
  NULL,
  'publish_content_item rejects stale p_expected_revision_id or staged-media links'
);

-- Save and test staged-media blocking directly on current draft rev 3
SELECT * FROM public.save_content_draft(
  (SELECT id FROM public.content_items WHERE draft_slug = 'owner-new-draft'),
  NULL,
  '{"title":"Draft With Staged Media","stack":["SQL"]}'::jsonb,
  1,
  NULL,
  NULL,
  NULL,
  NULL,
  pg_catalog.jsonb_build_array(
    pg_catalog.jsonb_build_object(
      'media_asset_id', 'd4000000-0000-4000-8000-000000000002',
      'usage_role', 'project_gallery'
    )
  )
);

SELECT extensions.throws_ok(
  $$
    SELECT * FROM public.publish_content_item(
      (SELECT id FROM public.content_items WHERE draft_slug = 'owner-new-draft'),
      NULL,
      '00000000-0000-4000-a000-000000000001'
    )
  $$,
  '23514',
  NULL,
  'publish_content_item rejects publishing current draft that references staged media'
);

-- Save valid draft rev 4 referencing promoted public media, then publish
SELECT * FROM public.save_content_draft(
  (SELECT id FROM public.content_items WHERE draft_slug = 'owner-new-draft'),
  NULL,
  '{"title":"Published Owner Project","stack":["SQL"]}'::jsonb,
  1,
  NULL,
  NULL,
  NULL,
  ARRAY['d0000000-0000-4000-8000-000000000021']::uuid[],
  pg_catalog.jsonb_build_array(
    pg_catalog.jsonb_build_object(
      'media_asset_id', 'd4000000-0000-4000-8000-000000000001',
      'usage_role', 'project_cover'
    )
  )
);

SELECT extensions.is(
  (
    SELECT published_slug
      FROM public.publish_content_item(
        (SELECT id FROM public.content_items WHERE draft_slug = 'owner-new-draft'),
        NULL,
        '00000000-0000-4000-a000-000000000001'
      )
  ),
  'owner-new-draft',
  'service_role publish_content_item atomically updates published state when validation preconditions pass'
);

-- Rename draft slug & republish to verify atomic redirect creation & retired slug preservation
SELECT * FROM public.save_content_draft(
  (SELECT id FROM public.content_items WHERE draft_slug = 'owner-new-draft'),
  NULL,
  '{"title":"Renamed Published Owner Project","stack":["SQL"]}'::jsonb,
  1,
  'owner-renamed-project'
);

SELECT extensions.is(
  (
    SELECT redirect_created
      FROM public.publish_content_item(
        (SELECT id FROM public.content_items WHERE draft_slug = 'owner-renamed-project'),
        NULL,
        '00000000-0000-4000-a000-000000000001'
      )
  ),
  true,
  'publish_content_item atomically creates content_slug_redirects entry when published slug changes'
);

SELECT extensions.throws_ok(
  $$
    SELECT * FROM public.save_content_draft(
      NULL,
      'project',
      '{"title":"Conflicting Retired Slug"}'::jsonb,
      1,
      'owner-new-draft'
    )
  $$,
  '23514',
  NULL,
  'retired slug cannot be reused while conflicting redirect exists'
);

-- Visibility control via service_role only
SELECT extensions.is(
  (
    SELECT published_is_enabled
      FROM public.set_content_published_visibility(
        'd0000000-0000-4000-8000-000000000012',
        true,
        '00000000-0000-4000-a000-000000000001'
      )
  ),
  true,
  'service_role set_content_published_visibility enables published visibility'
);

SELECT extensions.throws_ok(
  $$
    SELECT * FROM public.set_content_published_visibility(
      'd0000000-0000-4000-8000-000000000011',
      true,
      '00000000-0000-4000-a000-000000000001'
    )
  $$,
  '23514',
  NULL,
  'set_content_published_visibility rejects enabling an item with no published revision'
);

-- delete_unused_media enforces references across ALL revisions (published + historical + draft)
SELECT extensions.throws_ok(
  $$
    SELECT * FROM public.delete_unused_media(
      'd4000000-0000-4000-8000-000000000001',
      '00000000-0000-4000-a000-000000000001'
    )
  $$,
  '23514',
  NULL,
  'delete_unused_media rejects asset referenced by published revisions'
);

SELECT extensions.throws_ok(
  $$
    SELECT * FROM public.delete_unused_media(
      'd4000000-0000-4000-8000-000000000002',
      '00000000-0000-4000-a000-000000000001'
    )
  $$,
  '23514',
  NULL,
  'delete_unused_media rejects asset referenced only by draft/historical revision'
);

SELECT extensions.is(
  (
    SELECT staging_object_path
      FROM public.delete_unused_media(
        'd4000000-0000-4000-8000-000000000003',
        '00000000-0000-4000-a000-000000000001'
      )
  ),
  'seed/staging/synthetic-unused-upload.webp',
  'delete_unused_media returns eligible object path for unreferenced asset'
);

SELECT extensions.is(
  (SELECT status FROM public.media_assets WHERE id = 'd4000000-0000-4000-8000-000000000003'),
  'pending_deletion',
  'delete_unused_media marks row pending_deletion instead of prematurely deleting metadata before Storage cleanup'
);

SELECT extensions.is(
  (
    SELECT count(*)::integer
      FROM public.content_audit_events
     WHERE media_asset_id = 'd4000000-0000-4000-8000-000000000003'
       AND event_type = 'media_deletion_requested'
  ),
  1,
  'delete_unused_media logs media_deletion_requested audit event'
);

RESET ROLE;

SELECT * FROM extensions.finish();

ROLLBACK;
