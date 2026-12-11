-- M8.5 Test: Archive and restore content items with revision pointer preservation and slug conflict handling.
--
-- Coverage:
-- 1. Archive sets archived_at, disables publication, preserves revision pointers
-- 2. Archived items excluded from public snapshots
-- 3. Restore clears archived_at, preserves all pointers, item remains unpublished
-- 4. Slug collision detection and resolution on restore
-- 5. Authorization checks
-- 6. Audit event recording
-- 7. Idempotency guards

BEGIN;

SELECT plan(44);

-- ============================================================================
-- Setup: Create test owner and content items
-- ============================================================================

INSERT INTO auth.users (id, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES (
  '00000000-0000-4000-a000-000000000099'::uuid,
  'archive-test-owner@portfolio.test',
  crypt('test-password', gen_salt('bf')),
  now(),
  '{"provider":"email","providers":["email"]}',
  '{}',
  now(),
  now()
);

INSERT INTO public.portfolio_admins (user_id) VALUES ('00000000-0000-4000-a000-000000000099'::uuid);

-- Create test project with draft and published revisions
INSERT INTO public.content_items (id, content_type, draft_slug, published_slug, draft_revision_id, published_revision_id, draft_sort_order, published_sort_order, draft_is_enabled, published_is_enabled, created_by, updated_by)
VALUES (
  '10000000-0000-4000-a000-000000000001'::uuid,
  'project',
  'test-project-draft',
  'test-project-published',
  '20000000-0000-4000-a000-000000000001'::uuid,
  '20000000-0000-4000-a000-000000000002'::uuid,
  1,
  1,
  true,
  true,
  '00000000-0000-4000-a000-000000000099'::uuid,
  '00000000-0000-4000-a000-000000000099'::uuid
);

INSERT INTO public.content_revisions (id, content_item_id, revision_number, schema_version, payload, created_by)
VALUES
  ('20000000-0000-4000-a000-000000000001'::uuid, '10000000-0000-4000-a000-000000000001'::uuid, 1, 1, '{"title":"Draft Version","category":"Web","featured":false,"slug":"test-project-draft","summary":"Draft"}', '00000000-0000-4000-a000-000000000099'::uuid),
  ('20000000-0000-4000-a000-000000000002'::uuid, '10000000-0000-4000-a000-000000000001'::uuid, 2, 1, '{"title":"Published Version","category":"Web","featured":false,"slug":"test-project-published","summary":"Published"}', '00000000-0000-4000-a000-000000000099'::uuid);

-- Create second project for slug conflict test
INSERT INTO public.content_items (id, content_type, draft_slug, draft_revision_id, draft_sort_order, draft_is_enabled, created_by, updated_by)
VALUES (
  '10000000-0000-4000-a000-000000000002'::uuid,
  'project',
  'another-project',
  '20000000-0000-4000-a000-000000000003'::uuid,
  2,
  true,
  '00000000-0000-4000-a000-000000000099'::uuid,
  '00000000-0000-4000-a000-000000000099'::uuid
);

INSERT INTO public.content_revisions (id, content_item_id, revision_number, schema_version, payload, created_by)
VALUES
  ('20000000-0000-4000-a000-000000000003'::uuid, '10000000-0000-4000-a000-000000000002'::uuid, 1, 1, '{"title":"Another Project","category":"Web","featured":false,"slug":"another-project","summary":"Different"}', '00000000-0000-4000-a000-000000000099'::uuid);

-- Exercise owner-callable RPCs as an authenticated allowlisted owner rather
-- than relying on the p_actor_user_id audit parameter for authorization.
SET LOCAL ROLE authenticated;
SELECT pg_catalog.set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-000000000099","role":"authenticated"}', true);

-- ============================================================================
-- Test 1-6: Archive content item (preserves pointers, disables publication)
-- ============================================================================

SELECT lives_ok(
  $$SELECT * FROM public.archive_content_item('10000000-0000-4000-a000-000000000001'::uuid, '00000000-0000-4000-a000-000000000099'::uuid)$$,
  'Archive content item succeeds'
);

SELECT results_eq(
  $$SELECT archived_at IS NOT NULL FROM public.content_items WHERE id = '10000000-0000-4000-a000-000000000001'::uuid$$,
  $$VALUES (true)$$,
  'Archive sets archived_at'
);

SELECT results_eq(
  $$SELECT published_is_enabled FROM public.content_items WHERE id = '10000000-0000-4000-a000-000000000001'::uuid$$,
  $$VALUES (false)$$,
  'Archive disables publication'
);

SELECT results_eq(
  $$SELECT draft_revision_id::text FROM public.content_items WHERE id = '10000000-0000-4000-a000-000000000001'::uuid$$,
  $$VALUES ('20000000-0000-4000-a000-000000000001')$$,
  'Archive preserves draft_revision_id'
);

SELECT results_eq(
  $$SELECT published_revision_id::text FROM public.content_items WHERE id = '10000000-0000-4000-a000-000000000001'::uuid$$,
  $$VALUES ('20000000-0000-4000-a000-000000000002')$$,
  'Archive preserves published_revision_id'
);

SELECT results_eq(
  $$SELECT published_slug FROM public.content_items WHERE id = '10000000-0000-4000-a000-000000000001'::uuid$$,
  $$VALUES ('test-project-published')$$,
  'Archive preserves published_slug'
);

-- ============================================================================
-- Test 7: Archived items excluded from public snapshot
-- ============================================================================

SELECT results_eq(
  $$SELECT COUNT(*)::int FROM public.get_published_content() WHERE id = '10000000-0000-4000-a000-000000000001'::uuid$$,
  $$VALUES (0)$$,
  'Archived items excluded from get_published_content()'
);

-- ============================================================================
-- Test 8: Archive creates audit event
-- ============================================================================

SELECT results_eq(
  $$SELECT event_type FROM public.content_audit_events WHERE content_item_id = '10000000-0000-4000-a000-000000000001'::uuid AND event_type = 'content_archived'$$,
  $$VALUES ('content_archived')$$,
  'Archive creates content_archived audit event'
);

SELECT ok(
  (SELECT event_details->'previous_published_enabled' FROM public.content_audit_events WHERE content_item_id = '10000000-0000-4000-a000-000000000001'::uuid AND event_type = 'content_archived') = 'true'::jsonb,
  'Audit event captures previous published_enabled state'
);

-- ============================================================================
-- Test 9-10: Archive idempotency and authorization
-- ============================================================================

SELECT throws_ok(
  $$SELECT * FROM public.archive_content_item('10000000-0000-4000-a000-000000000001'::uuid, '00000000-0000-4000-a000-000000000099'::uuid)$$,
  '23514',
  NULL,
  'Archive rejects already-archived items'
);

SELECT pg_catalog.set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-000000000088","role":"authenticated"}', true);
SELECT throws_ok(
  $$SELECT * FROM public.archive_content_item('10000000-0000-4000-a000-000000000001'::uuid, '00000000-0000-4000-a000-000000000088'::uuid)$$,
  '42501',
  NULL,
  'Archive requires authorized owner'
);
SELECT pg_catalog.set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-000000000099","role":"authenticated"}', true);

-- ============================================================================
-- Test 11-16: Restore content item (preserves all pointers, remains unpublished)
-- ============================================================================

SELECT lives_ok(
  $$SELECT * FROM public.restore_content_item('10000000-0000-4000-a000-000000000001'::uuid, '00000000-0000-4000-a000-000000000099'::uuid)$$,
  'Restore content item succeeds'
);

SELECT results_eq(
  $$SELECT archived_at IS NULL FROM public.content_items WHERE id = '10000000-0000-4000-a000-000000000001'::uuid$$,
  $$VALUES (true)$$,
  'Restore clears archived_at'
);

SELECT results_eq(
  $$SELECT published_is_enabled FROM public.content_items WHERE id = '10000000-0000-4000-a000-000000000001'::uuid$$,
  $$VALUES (false)$$,
  'Restored item remains unpublished'
);

SELECT results_eq(
  $$SELECT draft_revision_id::text FROM public.content_items WHERE id = '10000000-0000-4000-a000-000000000001'::uuid$$,
  $$VALUES ('20000000-0000-4000-a000-000000000001')$$,
  'Restore preserves draft_revision_id'
);

SELECT results_eq(
  $$SELECT published_revision_id::text FROM public.content_items WHERE id = '10000000-0000-4000-a000-000000000001'::uuid$$,
  $$VALUES ('20000000-0000-4000-a000-000000000002')$$,
  'Restore preserves published_revision_id'
);

SELECT results_eq(
  $$SELECT published_slug FROM public.content_items WHERE id = '10000000-0000-4000-a000-000000000001'::uuid$$,
  $$VALUES ('test-project-published')$$,
  'Restore preserves published_slug when no conflict'
);

-- ============================================================================
-- Test 17: Restore creates audit event
-- ============================================================================

SELECT results_eq(
  $$SELECT event_type FROM public.content_audit_events WHERE content_item_id = '10000000-0000-4000-a000-000000000001'::uuid AND event_type = 'content_restored'$$,
  $$VALUES ('content_restored')$$,
  'Restore creates content_restored audit event'
);

SELECT ok(
  (SELECT event_details->'had_published_rev' FROM public.content_audit_events WHERE content_item_id = '10000000-0000-4000-a000-000000000001'::uuid AND event_type = 'content_restored') = 'true'::jsonb,
  'Restore audit event records had_published_rev'
);

-- ============================================================================
-- Test 18-19: Restore idempotency and authorization
-- ============================================================================

SELECT throws_ok(
  $$SELECT * FROM public.restore_content_item('10000000-0000-4000-a000-000000000001'::uuid, '00000000-0000-4000-a000-000000000099'::uuid)$$,
  '23514',
  'Content item 10000000-0000-4000-a000-000000000001 is not archived and cannot be restored',
  'Restore rejects non-archived items'
);

SELECT pg_catalog.set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-000000000088","role":"authenticated"}', true);
SELECT throws_ok(
  $$SELECT * FROM public.restore_content_item('10000000-0000-4000-a000-000000000002'::uuid, '00000000-0000-4000-a000-000000000088'::uuid)$$,
  '42501',
  NULL,
  'Restore requires authorized owner'
);
SELECT pg_catalog.set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-000000000099","role":"authenticated"}', true);

-- ============================================================================
-- Test 20-27: Slug collision handling on restore. Restore is fail-closed:
-- a collision leaves the item archived with every historical pointer intact.
-- ============================================================================

-- Archive the first item again, then publish the second item with the same slug
SELECT * FROM public.archive_content_item('10000000-0000-4000-a000-000000000001'::uuid, '00000000-0000-4000-a000-000000000099'::uuid);

-- Publish second item with the slug that the archived item had
SET LOCAL ROLE service_role;
UPDATE public.content_items
SET published_slug = 'test-project-published',
    published_revision_id = '20000000-0000-4000-a000-000000000003'::uuid,
    published_is_enabled = true,
    published_at = now()
WHERE id = '10000000-0000-4000-a000-000000000002'::uuid;

SELECT results_eq(
  $$SELECT published_slug FROM public.content_items WHERE id = '10000000-0000-4000-a000-000000000002'::uuid$$,
  $$VALUES ('test-project-published')$$,
  'Second item can claim archived item slug'
);

SELECT throws_ok(
  $$SELECT * FROM public.restore_content_item('10000000-0000-4000-a000-000000000001'::uuid, '00000000-0000-4000-a000-000000000099'::uuid)$$,
  '23505',
  'Cannot restore content item 10000000-0000-4000-a000-000000000001: active item already uses published slug test-project-published',
  'Restore explicitly rejects a claimed published slug'
);

SELECT results_eq(
  $$SELECT archived_at IS NOT NULL FROM public.content_items WHERE id = '10000000-0000-4000-a000-000000000001'::uuid$$,
  $$VALUES (true)$$,
  'Slug-conflicted item remains archived'
);

SELECT results_eq(
  $$SELECT published_slug FROM public.content_items WHERE id = '10000000-0000-4000-a000-000000000001'::uuid$$,
  $$VALUES ('test-project-published')$$,
  'Slug-conflicted restore preserves published_slug'
);

SELECT results_eq(
  $$SELECT published_revision_id::text FROM public.content_items WHERE id = '10000000-0000-4000-a000-000000000001'::uuid$$,
  $$VALUES ('20000000-0000-4000-a000-000000000002')$$,
  'Slug-conflicted restore preserves published_revision_id'
);

SELECT results_eq(
  $$SELECT draft_revision_id::text FROM public.content_items WHERE id = '10000000-0000-4000-a000-000000000001'::uuid$$,
  $$VALUES ('20000000-0000-4000-a000-000000000001')$$,
  'Slug-conflicted restore preserves draft_revision_id'
);

SELECT results_eq(
  $$SELECT COUNT(*)::int FROM public.content_audit_events WHERE content_item_id = '10000000-0000-4000-a000-000000000001'::uuid AND event_type = 'content_restored'$$,
  $$VALUES (1)$$,
  'Rejected restore writes no content_restored audit event'
);

SELECT results_eq(
  $$SELECT COUNT(*)::int FROM public.get_published_content() WHERE id = '10000000-0000-4000-a000-000000000001'::uuid$$,
  $$VALUES (0)$$,
  'Rejected restore remains excluded from public snapshots'
);

-- ============================================================================
-- Test 28-32: Singleton archive/restore behavior
-- ============================================================================

-- The remaining setup and publish workflow are trusted service-role operations.
SET LOCAL ROLE service_role;

-- Create singleton profile
UPDATE public.content_items
   SET archived_at = pg_catalog.clock_timestamp(),
       published_is_enabled = false
 WHERE content_type = 'profile'
   AND archived_at IS NULL;

INSERT INTO public.content_items (id, content_type, draft_revision_id, draft_is_enabled, published_revision_id, published_is_enabled, created_by, updated_by)
VALUES (
  '10000000-0000-4000-a000-000000000003'::uuid,
  'profile',
  '20000000-0000-4000-a000-000000000004'::uuid,
  true,
  '20000000-0000-4000-a000-000000000004'::uuid,
  true,
  '00000000-0000-4000-a000-000000000099'::uuid,
  '00000000-0000-4000-a000-000000000099'::uuid
);

INSERT INTO public.content_revisions (id, content_item_id, revision_number, schema_version, payload, created_by)
VALUES
  ('20000000-0000-4000-a000-000000000004'::uuid, '10000000-0000-4000-a000-000000000003'::uuid, 1, 1, '{"name":"Test Owner","title":"Developer"}', '00000000-0000-4000-a000-000000000099'::uuid);

SELECT lives_ok(
  $$SELECT * FROM public.archive_content_item('10000000-0000-4000-a000-000000000003'::uuid, '00000000-0000-4000-a000-000000000099'::uuid)$$,
  'Singleton profile can be archived'
);

SELECT results_eq(
  $$SELECT COUNT(*)::int FROM public.get_published_content() WHERE content_type = 'profile'$$,
  $$VALUES (0)$$,
  'Archived singleton excluded from public snapshot'
);

SELECT lives_ok(
  $$SELECT * FROM public.restore_content_item('10000000-0000-4000-a000-000000000003'::uuid, '00000000-0000-4000-a000-000000000099'::uuid)$$,
  'Singleton profile can be restored'
);

SELECT results_eq(
  $$SELECT published_is_enabled FROM public.content_items WHERE id = '10000000-0000-4000-a000-000000000003'::uuid$$,
  $$VALUES (false)$$,
  'Restored singleton remains unpublished'
);

SELECT results_eq(
  $$SELECT COUNT(*)::int FROM public.get_published_content() WHERE content_type = 'profile'$$,
  $$VALUES (0)$$,
  'Restored but unpublished singleton still excluded from snapshot'
);

SELECT * FROM public.archive_content_item('10000000-0000-4000-a000-000000000003'::uuid, '00000000-0000-4000-a000-000000000099'::uuid);
INSERT INTO public.content_items (id, content_type, created_by, updated_by)
VALUES ('10000000-0000-4000-a000-000000000004'::uuid, 'profile', '00000000-0000-4000-a000-000000000099'::uuid, '00000000-0000-4000-a000-000000000099'::uuid);

SELECT throws_ok(
  $$SELECT * FROM public.restore_content_item('10000000-0000-4000-a000-000000000003'::uuid, '00000000-0000-4000-a000-000000000099'::uuid)$$,
  '23505',
  'Cannot restore content item 10000000-0000-4000-a000-000000000003: an active singleton profile already exists',
  'Restore explicitly rejects a singleton collision'
);

SELECT results_eq(
  $$SELECT archived_at IS NOT NULL FROM public.content_items WHERE id = '10000000-0000-4000-a000-000000000003'::uuid$$,
  $$VALUES (true)$$,
  'Singleton-conflicted item remains archived'
);

SELECT results_eq(
  $$SELECT COUNT(*)::int FROM public.content_audit_events WHERE content_item_id = '10000000-0000-4000-a000-000000000003'::uuid AND event_type = 'content_restored'$$,
  $$VALUES (1)$$,
  'Singleton conflict writes no additional restore audit event'
);

-- ============================================================================
-- Test 33-41: Archive prevents publish, restore allows explicit republish.
-- ============================================================================

SELECT throws_ok(
  $$SELECT * FROM public.publish_content_item('10000000-0000-4000-a000-000000000001'::uuid, NULL, '00000000-0000-4000-a000-000000000099'::uuid)$$,
  '23514',
  'Cannot publish archived content item 10000000-0000-4000-a000-000000000001',
  'Cannot publish archived item'
);

-- Release the claimed slug, then restore. Restore itself stays unpublished.
SELECT * FROM public.archive_content_item('10000000-0000-4000-a000-000000000002'::uuid, '00000000-0000-4000-a000-000000000099'::uuid);
SELECT * FROM public.restore_content_item('10000000-0000-4000-a000-000000000001'::uuid, '00000000-0000-4000-a000-000000000099'::uuid);

SELECT results_eq(
  $$SELECT published_is_enabled FROM public.content_items WHERE id = '10000000-0000-4000-a000-000000000001'::uuid$$,
  $$VALUES (false)$$,
  'Conflict-free restored item remains unpublished'
);

SELECT results_eq(
  $$SELECT published_slug FROM public.content_items WHERE id = '10000000-0000-4000-a000-000000000001'::uuid$$,
  $$VALUES ('test-project-published')$$,
  'Conflict-free restore retains published_slug'
);

SELECT lives_ok(
  $$SELECT * FROM public.publish_content_item('10000000-0000-4000-a000-000000000001'::uuid, '20000000-0000-4000-a000-000000000001'::uuid, '00000000-0000-4000-a000-000000000099'::uuid)$$,
  'Restored item can be explicitly republished'
);

SELECT results_eq(
  $$SELECT published_slug FROM public.content_items WHERE id = '10000000-0000-4000-a000-000000000001'::uuid$$,
  $$VALUES ('test-project-draft')$$,
  'Republished item gets its current draft slug'
);

SELECT results_eq(
  $$SELECT COUNT(*)::int FROM public.get_published_content() WHERE id = '10000000-0000-4000-a000-000000000001'::uuid$$,
  $$VALUES (1)$$,
  'Republished item appears in public snapshot'
);

SELECT ok(
  pg_catalog.strpos(pg_catalog.pg_get_functiondef('public.restore_content_item(uuid,uuid)'::regprocedure), 'pg_advisory_xact_lock') > 0,
  'Restore uses transaction advisory locks to serialize concurrent archive/restore work'
);

SELECT * FROM finish();
ROLLBACK;
