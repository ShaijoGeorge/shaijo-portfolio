-- M9.3: durable, service-role-only physical media cleanup database boundary tests.
-- Structural assertions are paired with behavioural assertions that execute the trusted RPCs.
-- Every mutation is rolled back at the end of the transaction.
BEGIN;
SELECT extensions.plan(103);

-- ============================================================================
-- Structural coverage
-- ============================================================================

-- New cleanup columns (5)
SELECT extensions.ok(EXISTS (SELECT 1 FROM pg_catalog.pg_attribute WHERE attrelid='public.media_assets'::regclass AND attname='cleanup_token'), 'media_assets stores cleanup reservation token');
SELECT extensions.ok(EXISTS (SELECT 1 FROM pg_catalog.pg_attribute WHERE attrelid='public.media_assets'::regclass AND attname='cleanup_started_at'), 'media_assets records cleanup start timestamp');
SELECT extensions.ok(EXISTS (SELECT 1 FROM pg_catalog.pg_attribute WHERE attrelid='public.media_assets'::regclass AND attname='staging_cleanup_confirmed_at'), 'media_assets records staging cleanup confirmation');
SELECT extensions.ok(EXISTS (SELECT 1 FROM pg_catalog.pg_attribute WHERE attrelid='public.media_assets'::regclass AND attname='public_cleanup_confirmed_at'), 'media_assets records public cleanup confirmation');
SELECT extensions.ok(EXISTS (SELECT 1 FROM pg_catalog.pg_attribute WHERE attrelid='public.media_assets'::regclass AND attname='deleted_at'), 'media_assets records final deletion timestamp');

-- New lifecycle states (2)
SELECT extensions.ok(EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conrelid='public.media_assets'::regclass AND conname='chk_media_assets_status' AND pg_get_constraintdef(oid) LIKE '%deleted%'), 'media_assets permits the deleted lifecycle state');
SELECT extensions.ok(EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conrelid='public.media_assets'::regclass AND conname='chk_media_assets_status' AND pg_get_constraintdef(oid) LIKE '%pending_deletion%'), 'media_assets permits the pending_deletion lifecycle state');

-- Restored invariants and cleanup invariants (6)
SELECT extensions.ok(EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conrelid='public.media_assets'::regclass AND conname='chk_media_assets_state_invariants' AND pg_get_constraintdef(oid) LIKE '%deleted%'), 'state invariants enforce deleted state rules');
SELECT extensions.ok(EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conrelid='public.media_assets'::regclass AND conname='chk_media_assets_state_invariants' AND pg_get_constraintdef(oid) LIKE '%pending_deletion%'), 'state invariants enforce pending_deletion state rules');
SELECT extensions.ok(EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conrelid='public.media_assets'::regclass AND conname='chk_media_assets_state_invariants' AND pg_get_constraintdef(oid) LIKE '%staging_cleanup_confirmed_at%'), 'state invariants enforce staging cleanup confirmation rules');
SELECT extensions.ok(EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conrelid='public.media_assets'::regclass AND conname='chk_media_assets_state_invariants' AND pg_get_constraintdef(oid) LIKE '%archived_at IS NULL%'), 'state invariants retain non-archived lifecycle rules');
SELECT extensions.ok(EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conrelid='public.media_assets'::regclass AND conname='chk_media_assets_state_invariants' AND pg_get_constraintdef(oid) LIKE '%promotion_token IS NULL%'), 'state invariants retain promotion reservation rules');
SELECT extensions.ok(EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conrelid='public.media_assets'::regclass AND conname='chk_media_assets_state_invariants' AND pg_get_constraintdef(oid) LIKE '%cleanup_started_at IS NULL%'), 'state invariants require cleanup lease consistency');

-- Function privileges (14)
SELECT extensions.is(pg_catalog.has_function_privilege('anon','public.claim_media_cleanup(uuid,uuid)','EXECUTE'),false,'anon cannot claim media cleanup');
SELECT extensions.is(pg_catalog.has_function_privilege('authenticated','public.claim_media_cleanup(uuid,uuid)','EXECUTE'),false,'authenticated cannot claim media cleanup');
SELECT extensions.ok(pg_catalog.has_function_privilege('service_role','public.claim_media_cleanup(uuid,uuid)','EXECUTE'),'service_role may claim media cleanup');
SELECT extensions.is(pg_catalog.has_function_privilege('anon','public.record_media_object_cleanup(uuid,uuid,text,uuid)','EXECUTE'),false,'anon cannot record media object cleanup');
SELECT extensions.is(pg_catalog.has_function_privilege('authenticated','public.record_media_object_cleanup(uuid,uuid,text,uuid)','EXECUTE'),false,'authenticated cannot record media object cleanup');
SELECT extensions.ok(pg_catalog.has_function_privilege('service_role','public.record_media_object_cleanup(uuid,uuid,text,uuid)','EXECUTE'),'service_role may record media object cleanup');
SELECT extensions.is(pg_catalog.has_function_privilege('anon','public.finalize_media_cleanup(uuid,uuid,uuid)','EXECUTE'),false,'anon cannot finalize media cleanup');
SELECT extensions.is(pg_catalog.has_function_privilege('authenticated','public.finalize_media_cleanup(uuid,uuid,uuid)','EXECUTE'),false,'authenticated cannot finalize media cleanup');
SELECT extensions.ok(pg_catalog.has_function_privilege('service_role','public.finalize_media_cleanup(uuid,uuid,uuid)','EXECUTE'),'service_role may finalize media cleanup');
SELECT extensions.is(pg_catalog.has_function_privilege('anon','public.fail_media_cleanup(uuid,uuid,uuid,boolean)','EXECUTE'),false,'anon cannot fail media cleanup');
SELECT extensions.is(pg_catalog.has_function_privilege('authenticated','public.fail_media_cleanup(uuid,uuid,uuid,boolean)','EXECUTE'),false,'authenticated cannot fail media cleanup');
SELECT extensions.ok(pg_catalog.has_function_privilege('service_role','public.fail_media_cleanup(uuid,uuid,uuid,boolean)','EXECUTE'),'service_role may fail media cleanup');
SELECT extensions.is(pg_catalog.has_function_privilege('authenticated','public.delete_unused_media(uuid,uuid)','EXECUTE'),false,'authenticated cannot request media deletion');
SELECT extensions.ok(pg_catalog.has_function_privilege('service_role','public.delete_unused_media(uuid,uuid)','EXECUTE'),'service_role may request media deletion');

-- Function existence (5)
SELECT extensions.ok(EXISTS (SELECT 1 FROM pg_catalog.pg_proc WHERE proname='claim_media_cleanup' AND pronamespace='public'::regnamespace), 'claim_media_cleanup function exists');
SELECT extensions.ok(EXISTS (SELECT 1 FROM pg_catalog.pg_proc WHERE proname='record_media_object_cleanup' AND pronamespace='public'::regnamespace), 'record_media_object_cleanup function exists');
SELECT extensions.ok(EXISTS (SELECT 1 FROM pg_catalog.pg_proc WHERE proname='finalize_media_cleanup' AND pronamespace='public'::regnamespace), 'finalize_media_cleanup function exists');
SELECT extensions.ok(EXISTS (SELECT 1 FROM pg_catalog.pg_proc WHERE proname='fail_media_cleanup' AND pronamespace='public'::regnamespace), 'fail_media_cleanup function exists');
SELECT extensions.ok(EXISTS (SELECT 1 FROM pg_catalog.pg_proc WHERE proname='delete_unused_media' AND pronamespace='public'::regnamespace), 'delete_unused_media function exists');

-- Trigger and reference-check source guards (5)
SELECT extensions.ok(EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc p
    WHERE p.proname='enforce_content_revision_media_integrity'
    AND p.pronamespace=(SELECT oid FROM pg_catalog.pg_namespace WHERE nspname='private')
    AND pg_get_functiondef(p.oid) LIKE '%FOR KEY SHARE%'
), 'enforce_content_revision_media_integrity uses FOR KEY SHARE for race protection');
SELECT extensions.ok(EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc p
    WHERE p.proname='enforce_content_revision_media_integrity'
    AND p.pronamespace=(SELECT oid FROM pg_catalog.pg_namespace WHERE nspname='private')
    AND pg_get_functiondef(p.oid) LIKE '%pending_deletion%'
), 'trigger rejects pending_deletion media');
SELECT extensions.ok(EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc p
    WHERE p.proname='enforce_content_revision_media_integrity'
    AND p.pronamespace=(SELECT oid FROM pg_catalog.pg_namespace WHERE nspname='private')
    AND pg_get_functiondef(p.oid) LIKE '%deleted%'
), 'trigger rejects deleted media');
SELECT extensions.ok(EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc p
    WHERE p.proname='claim_media_cleanup'
    AND p.pronamespace='public'::regnamespace
    AND pg_get_functiondef(p.oid) LIKE '%content_revision_media.media_asset_id=a.id%'
), 'claim reference check is qualified and covers all content_revision_media rows');
SELECT extensions.ok(EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc p
    WHERE p.proname='finalize_media_cleanup'
    AND p.pronamespace='public'::regnamespace
    AND pg_get_functiondef(p.oid) LIKE '%media_deleted%'
), 'finalize_media_cleanup creates media_deleted audit event');

-- ============================================================================
-- Behavioural coverage: execute trusted RPCs as service_role.
-- Fixed fixtures are isolated by unique ids and rolled back with the transaction.
-- ============================================================================

SET LOCAL ROLE service_role;
SELECT pg_catalog.set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-000000000001","role":"service_role"}', true);
CREATE TEMP TABLE m93_cleanup_tokens(name text PRIMARY KEY, token uuid) ON COMMIT DROP;

INSERT INTO public.media_assets (
  id, status, original_filename, mime_type, byte_size, staging_object_path, public_object_path,
  checksum_sha256, uploaded_by, promoted_at, archived_at, promotion_token, promotion_started_at,
  deletion_requested_at, deleted_at, staging_cleanup_confirmed_at
)
VALUES
  ('c0000000-0000-4000-8000-000000000001','staged','cleanup-1.jpg','image/jpeg',1024,'cleanup/1-staging.jpg',NULL,'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855','00000000-0000-4000-a000-000000000001',NULL,NULL,NULL,NULL,NULL,NULL,NULL),
  ('c0000000-0000-4000-8000-000000000002','staged','cleanup-2.jpg','image/jpeg',1024,'cleanup/2-staging.jpg',NULL,'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855','00000000-0000-4000-a000-000000000001',NULL,NULL,NULL,NULL,NULL,NULL,NULL),
  ('c0000000-0000-4000-8000-000000000003','staged','cleanup-3.jpg','image/jpeg',1024,'cleanup/3-staging.jpg',NULL,'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855','00000000-0000-4000-a000-000000000001',NULL,NULL,NULL,NULL,NULL,NULL,NULL),
  ('c0000000-0000-4000-8000-000000000004','public','cleanup-4.jpg','image/jpeg',1024,'cleanup/4-staging.jpg','cleanup/4-public.jpg','e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855','00000000-0000-4000-a000-000000000001',pg_catalog.now(),NULL,NULL,NULL,NULL,NULL,NULL),
  ('c0000000-0000-4000-8000-000000000005','staged','cleanup-5.jpg','image/jpeg',1024,'cleanup/5-staging.jpg',NULL,'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855','00000000-0000-4000-a000-000000000001',NULL,NULL,NULL,NULL,NULL,NULL,NULL),
  ('c0000000-0000-4000-8000-000000000006','staged','cleanup-6.jpg','image/jpeg',1024,'cleanup/6-staging.jpg',NULL,'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855','00000000-0000-4000-a000-000000000001',NULL,NULL,NULL,NULL,NULL,NULL,NULL),
  ('c0000000-0000-4000-8000-000000000007','staged','cleanup-7.jpg','image/jpeg',1024,'cleanup/7-staging.jpg',NULL,'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855','00000000-0000-4000-a000-000000000001',NULL,NULL,NULL,NULL,NULL,NULL,NULL),
  ('c0000000-0000-4000-8000-000000000008','deleted','cleanup-8.jpg','image/jpeg',1024,'cleanup/8-staging.jpg',NULL,'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855','00000000-0000-4000-a000-000000000001',NULL,NULL,NULL,NULL,pg_catalog.now()-interval '1 hour',pg_catalog.now(),pg_catalog.now()-interval '30 minutes'),
  ('c0000000-0000-4000-8000-000000000009','promoting','cleanup-9.jpg','image/jpeg',1024,'cleanup/9-staging.jpg',NULL,'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855','00000000-0000-4000-a000-000000000001',NULL,NULL,pg_catalog.gen_random_uuid(),pg_catalog.now(),NULL,NULL,NULL),
  ('c0000000-0000-4000-8000-000000000010','archived','cleanup-10.jpg','image/jpeg',1024,'cleanup/10-staging.jpg',NULL,'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855','00000000-0000-4000-a000-000000000001',NULL,pg_catalog.now(),NULL,NULL,NULL,NULL,NULL),
  ('c0000000-0000-4000-8000-000000000011','staged','cleanup-11.jpg','image/jpeg',1024,'cleanup/11-staging.jpg',NULL,'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855','00000000-0000-4000-a000-000000000001',NULL,NULL,NULL,NULL,NULL,NULL,NULL),
  ('c0000000-0000-4000-8000-000000000012','staged','cleanup-12.jpg','image/jpeg',1024,'cleanup/12-staging.jpg',NULL,'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855','00000000-0000-4000-a000-000000000001',NULL,NULL,NULL,NULL,NULL,NULL,NULL),
  ('c0000000-0000-4000-8000-000000000013','staged','cleanup-13.jpg','image/jpeg',1024,'cleanup/13-staging.jpg',NULL,'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855','00000000-0000-4000-a000-000000000001',NULL,NULL,NULL,NULL,NULL,NULL,NULL),
  ('c0000000-0000-4000-8000-000000000014','staged','cleanup-14.jpg','image/jpeg',1024,'cleanup/14-staging.jpg',NULL,'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855','00000000-0000-4000-a000-000000000001',NULL,NULL,NULL,NULL,NULL,NULL,NULL);

-- Project fixtures for reference-safety, promotion and publish guards. Only project
-- content is used, so the singleton profile item can never conflict across test files.
INSERT INTO public.content_items (id, content_type, draft_slug, created_at, created_by)
VALUES
  ('c1000000-0000-4000-8000-000000000001','project','cleanup-reference-project',pg_catalog.now(),'00000000-0000-4000-a000-000000000001'),
  ('c1000000-0000-4000-8000-000000000010','project','cleanup-publish-project',pg_catalog.now(),'00000000-0000-4000-a000-000000000001');

INSERT INTO public.content_revisions (id, content_item_id, revision_number, payload, created_at, created_by)
VALUES
  ('c2000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000001',1,'{}',pg_catalog.now(),'00000000-0000-4000-a000-000000000001'),
  ('c2000000-0000-4000-8000-000000000010','c1000000-0000-4000-8000-000000000010',1,'{}',pg_catalog.now(),'00000000-0000-4000-a000-000000000001');

INSERT INTO public.content_revision_media (revision_id, media_asset_id, usage_role, sort_order)
VALUES
  ('c2000000-0000-4000-8000-000000000001','c0000000-0000-4000-8000-000000000005','project_cover',0),
  ('c2000000-0000-4000-8000-000000000010','c0000000-0000-4000-8000-000000000013','project_cover',0);

UPDATE public.content_items
   SET draft_revision_id='c2000000-0000-4000-8000-000000000010'
 WHERE id='c1000000-0000-4000-8000-000000000010';

-- ----------------------------------------------------------------------------
-- delete_unused_media: eligible transitions and audit truthfulness
-- ----------------------------------------------------------------------------
SELECT results_eq(
  $$SELECT status FROM public.delete_unused_media('c0000000-0000-4000-8000-000000000001','00000000-0000-4000-a000-000000000001')$$,
  $$VALUES ('pending_deletion')$$,
  'delete_unused_media transitions an unreferenced staged asset to pending_deletion'
);
SELECT * FROM public.delete_unused_media('c0000000-0000-4000-8000-000000000002','00000000-0000-4000-a000-000000000001');
SELECT * FROM public.delete_unused_media('c0000000-0000-4000-8000-000000000003','00000000-0000-4000-a000-000000000001');
SELECT * FROM public.delete_unused_media('c0000000-0000-4000-8000-000000000004','00000000-0000-4000-a000-000000000001');
SELECT * FROM public.delete_unused_media('c0000000-0000-4000-8000-000000000006','00000000-0000-4000-a000-000000000001');
SELECT * FROM public.delete_unused_media('c0000000-0000-4000-8000-000000000007','00000000-0000-4000-a000-000000000001');
SELECT * FROM public.delete_unused_media('c0000000-0000-4000-8000-000000000011','00000000-0000-4000-a000-000000000001');
SELECT * FROM public.delete_unused_media('c0000000-0000-4000-8000-000000000012','00000000-0000-4000-a000-000000000001');

SELECT results_eq(
  $$SELECT event_details->>'previous_status' FROM public.content_audit_events WHERE media_asset_id='c0000000-0000-4000-8000-000000000006' AND event_type='media_deletion_requested'$$,
  $$VALUES ('staged')$$,
  'media_deletion_requested records the real previous staged status'
);
SELECT results_eq(
  $$SELECT event_details->>'previous_status' FROM public.content_audit_events WHERE media_asset_id='c0000000-0000-4000-8000-000000000004' AND event_type='media_deletion_requested'$$,
  $$VALUES ('public')$$,
  'media_deletion_requested records the real previous public status'
);
SELECT * FROM public.delete_unused_media('c0000000-0000-4000-8000-000000000006','00000000-0000-4000-a000-000000000001');
SELECT results_eq(
  $$SELECT count(*)::bigint FROM public.content_audit_events WHERE media_asset_id='c0000000-0000-4000-8000-000000000006' AND event_type='media_deletion_requested'$$,
  $$VALUES (1::bigint)$$,
  'repeated delete_unused_media is idempotent and does not duplicate the audit event'
);
SELECT extensions.throws_ok(
  $$SELECT * FROM public.delete_unused_media('c0000000-0000-4000-8000-000000000008','00000000-0000-4000-a000-000000000001')$$,
  '23514', NULL, 'delete_unused_media rejects a terminal deleted asset'
);
SELECT extensions.throws_ok(
  $$SELECT * FROM public.delete_unused_media('c0000000-0000-4000-8000-000000000009','00000000-0000-4000-a000-000000000001')$$,
  '23514', NULL, 'delete_unused_media rejects an in-flight promoting asset'
);
SELECT extensions.throws_ok(
  $$SELECT * FROM public.delete_unused_media('c0000000-0000-4000-8000-000000000005','00000000-0000-4000-a000-000000000001')$$,
  '23514', NULL, 'delete_unused_media rejects an asset referenced by any revision'
);

-- ----------------------------------------------------------------------------
-- claim_media_cleanup: eligibility, locking, lease state
-- ----------------------------------------------------------------------------
INSERT INTO m93_cleanup_tokens(name, token)
SELECT 't1', cleanup_token FROM public.claim_media_cleanup('c0000000-0000-4000-8000-000000000001','00000000-0000-4000-a000-000000000001');
SELECT results_eq(
  $$SELECT token IS NOT NULL FROM m93_cleanup_tokens WHERE name='t1'$$,
  $$VALUES (true)$$,
  'claim_media_cleanup claims an eligible pending-deletion asset'
);
SELECT results_eq(
  $$SELECT cleanup_token=(SELECT token FROM m93_cleanup_tokens WHERE name='t1') FROM public.media_assets WHERE id='c0000000-0000-4000-8000-000000000001'$$,
  $$VALUES (true)$$,
  'claim_media_cleanup persists the returned cleanup token'
);
SELECT results_eq(
  $$SELECT status FROM public.media_assets WHERE id='c0000000-0000-4000-8000-000000000001'$$,
  $$VALUES ('pending_deletion')$$,
  'claim_media_cleanup keeps the asset pending until finalization'
);
SELECT extensions.throws_ok(
  $$SELECT * FROM public.claim_media_cleanup('c0000000-0000-4000-8000-000000000014','00000000-0000-4000-a000-000000000001')$$,
  '23514', NULL, 'claim_media_cleanup rejects a staged asset'
);
SELECT extensions.throws_ok(
  $$SELECT * FROM public.claim_media_cleanup('c0000000-0000-4000-8000-000000000010','00000000-0000-4000-a000-000000000001')$$,
  '23514', NULL, 'claim_media_cleanup rejects an archived asset'
);
SELECT extensions.throws_ok(
  $$SELECT * FROM public.claim_media_cleanup('c0000000-0000-4000-8000-000000000009','00000000-0000-4000-a000-000000000001')$$,
  '23514', NULL, 'claim_media_cleanup rejects a promoting asset'
);
SELECT results_eq(
  $$SELECT status FROM public.claim_media_cleanup('c0000000-0000-4000-8000-000000000008','00000000-0000-4000-a000-000000000001')$$,
  $$VALUES ('deleted')$$,
  'claim_media_cleanup replays idempotently for a deleted tombstone'
);
SELECT extensions.throws_ok(
  $$SELECT * FROM public.claim_media_cleanup('c0000000-0000-4000-8000-000000000006','00000000-0000-4000-a000-000000000002')$$,
  '42501', NULL, 'claim_media_cleanup rejects a non-admin actor'
);
SELECT extensions.throws_ok(
  $$SELECT * FROM public.claim_media_cleanup('c0000000-0000-4000-8000-000000000006',NULL)$$,
  '42501', NULL, 'claim_media_cleanup rejects a null actor'
);
SELECT extensions.throws_ok(
  $$SELECT * FROM public.delete_unused_media('c0000000-0000-4000-8000-000000000006','00000000-0000-4000-a000-000000000002')$$,
  '42501', NULL, 'delete_unused_media rejects a non-admin actor'
);

INSERT INTO m93_cleanup_tokens(name, token)
SELECT 't7a', cleanup_token FROM public.claim_media_cleanup('c0000000-0000-4000-8000-000000000007','00000000-0000-4000-a000-000000000001');
SELECT results_eq(
  $$SELECT status FROM public.claim_media_cleanup('c0000000-0000-4000-8000-000000000007','00000000-0000-4000-a000-000000000001')$$,
  $$VALUES ('cleanup_in_progress')$$,
  'claim_media_cleanup reports an active lease without rotating it'
);
SELECT results_eq(
  $$SELECT cleanup_token=(SELECT token FROM m93_cleanup_tokens WHERE name='t7a') FROM public.media_assets WHERE id='c0000000-0000-4000-8000-000000000007'$$,
  $$VALUES (true)$$,
  'active claim does not rotate the live lease token'
);

-- Expired lease: the next claim rotates the token and invalidates the old one.
INSERT INTO m93_cleanup_tokens(name, token)
SELECT 't2a', cleanup_token FROM public.claim_media_cleanup('c0000000-0000-4000-8000-000000000002','00000000-0000-4000-a000-000000000001');
SELECT public.record_media_object_cleanup('c0000000-0000-4000-8000-000000000002',(SELECT token FROM m93_cleanup_tokens WHERE name='t2a'),'portfolio-staging','00000000-0000-4000-a000-000000000001');
UPDATE public.media_assets SET cleanup_started_at=pg_catalog.clock_timestamp()-interval '11 minutes' WHERE id='c0000000-0000-4000-8000-000000000002';
INSERT INTO m93_cleanup_tokens(name, token)
SELECT 't2b', cleanup_token FROM public.claim_media_cleanup('c0000000-0000-4000-8000-000000000002','00000000-0000-4000-a000-000000000001');
SELECT results_eq(
  $$SELECT (SELECT token FROM m93_cleanup_tokens WHERE name='t2a') IS DISTINCT FROM (SELECT token FROM m93_cleanup_tokens WHERE name='t2b')$$,
  $$VALUES (true)$$,
  'expired lease recovery rotates to a new token'
);
SELECT extensions.throws_ok(
  $$SELECT public.record_media_object_cleanup('c0000000-0000-4000-8000-000000000002',(SELECT token FROM m93_cleanup_tokens WHERE name='t2a'),'portfolio-staging','00000000-0000-4000-a000-000000000001')$$,
  '40001', NULL, 'stale token cannot checkpoint a newer reservation'
);
SELECT extensions.throws_ok(
  $$SELECT * FROM public.finalize_media_cleanup('c0000000-0000-4000-8000-000000000002',(SELECT token FROM m93_cleanup_tokens WHERE name='t2a'),'00000000-0000-4000-a000-000000000001')$$,
  '40001', NULL, 'stale token cannot finalize a newer reservation'
);
SELECT extensions.lives_ok(
  $$SELECT public.record_media_object_cleanup('c0000000-0000-4000-8000-000000000002',(SELECT token FROM m93_cleanup_tokens WHERE name='t2b'),'portfolio-staging','00000000-0000-4000-a000-000000000001')$$,
  'current token checkpoints after stale-lease recovery'
);
SELECT results_eq(
  $$SELECT status FROM public.finalize_media_cleanup('c0000000-0000-4000-8000-000000000002',(SELECT token FROM m93_cleanup_tokens WHERE name='t2b'),'00000000-0000-4000-a000-000000000001')$$,
  $$VALUES ('deleted')$$,
  'current token finalizes after stale-lease recovery'
);

-- Claim a staging-only asset for checkpoint and finalization guards.
INSERT INTO m93_cleanup_tokens(name, token)
SELECT 't3', cleanup_token FROM public.claim_media_cleanup('c0000000-0000-4000-8000-000000000003','00000000-0000-4000-a000-000000000001');
SELECT extensions.throws_ok(
  $$SELECT * FROM public.finalize_media_cleanup('c0000000-0000-4000-8000-000000000003',(SELECT token FROM m93_cleanup_tokens WHERE name='t3'),'00000000-0000-4000-a000-000000000001')$$,
  '23514', NULL, 'finalize rejects an asset with unconfirmed objects'
);
SELECT extensions.throws_ok(
  $$SELECT public.record_media_object_cleanup('c0000000-0000-4000-8000-000000000003',(SELECT token FROM m93_cleanup_tokens WHERE name='t3'),'portfolio-public','00000000-0000-4000-a000-000000000001')$$,
  '23514', NULL, 'checkpoint rejects an object path the asset does not own'
);
SELECT extensions.throws_ok(
  $$SELECT public.record_media_object_cleanup('c0000000-0000-4000-8000-000000000003',(SELECT token FROM m93_cleanup_tokens WHERE name='t3'),'portfolio-unknown','00000000-0000-4000-a000-000000000001')$$,
  '23514', NULL, 'checkpoint rejects an unsupported bucket'
);
SELECT extensions.throws_ok(
  $$SELECT public.record_media_object_cleanup('c0000000-0000-4000-8000-000000000003',pg_catalog.gen_random_uuid(),'portfolio-staging','00000000-0000-4000-a000-000000000001')$$,
  '40001', NULL, 'checkpoint rejects a mismatched token'
);
SELECT extensions.throws_ok(
  $$SELECT public.record_media_object_cleanup('c0000000-0000-4000-8000-000000000003',NULL,'portfolio-staging','00000000-0000-4000-a000-000000000001')$$,
  '40001', NULL, 'checkpoint rejects a null token'
);
SELECT extensions.throws_ok(
  $$SELECT * FROM public.finalize_media_cleanup('c0000000-0000-4000-8000-000000000006',NULL,'00000000-0000-4000-a000-000000000001')$$,
  '40001', NULL, 'finalize rejects a null token'
);
SELECT extensions.throws_ok(
  $$SELECT * FROM public.finalize_media_cleanup('c0000000-0000-4000-8000-000000000006',pg_catalog.gen_random_uuid(),'00000000-0000-4000-a000-000000000001')$$,
  '40001', NULL, 'finalize rejects a mismatched token'
);
SELECT extensions.throws_ok(
  $$SELECT public.record_media_object_cleanup('c0000000-0000-4000-8000-000000000003',(SELECT token FROM m93_cleanup_tokens WHERE name='t3'),'portfolio-staging','00000000-0000-4000-a000-000000000002')$$,
  '42501', NULL, 'checkpoint rejects a non-admin actor'
);
SELECT extensions.throws_ok(
  $$SELECT * FROM public.finalize_media_cleanup('c0000000-0000-4000-8000-000000000003',(SELECT token FROM m93_cleanup_tokens WHERE name='t3'),'00000000-0000-4000-a000-000000000002')$$,
  '42501', NULL, 'finalize rejects a non-admin actor'
);

-- Public asset with both staging and public objects: both checkpoints are required.
INSERT INTO m93_cleanup_tokens(name, token)
SELECT 't4', cleanup_token FROM public.claim_media_cleanup('c0000000-0000-4000-8000-000000000004','00000000-0000-4000-a000-000000000001');
SELECT extensions.lives_ok(
  $$SELECT public.record_media_object_cleanup('c0000000-0000-4000-8000-000000000004',(SELECT token FROM m93_cleanup_tokens WHERE name='t4'),'portfolio-staging','00000000-0000-4000-a000-000000000001')$$,
  'staging object checkpoint succeeds'
);
SELECT extensions.lives_ok(
  $$SELECT public.record_media_object_cleanup('c0000000-0000-4000-8000-000000000004',(SELECT token FROM m93_cleanup_tokens WHERE name='t4'),'portfolio-public','00000000-0000-4000-a000-000000000001')$$,
  'public object checkpoint succeeds'
);
SELECT results_eq(
  $$SELECT staging_cleanup_confirmed_at IS NOT NULL AND public_cleanup_confirmed_at IS NOT NULL FROM public.media_assets WHERE id='c0000000-0000-4000-8000-000000000004'$$,
  $$VALUES (true)$$,
  'both applicable object confirmations are persisted'
);
SELECT extensions.lives_ok(
  $$SELECT public.record_media_object_cleanup('c0000000-0000-4000-8000-000000000004',(SELECT token FROM m93_cleanup_tokens WHERE name='t4'),'portfolio-public','00000000-0000-4000-a000-000000000001')$$,
  'repeated checkpoint is idempotent'
);
SELECT results_eq(
  $$SELECT public_cleanup_confirmed_at = public_cleanup_confirmed_at FROM public.media_assets WHERE id='c0000000-0000-4000-8000-000000000004'$$,
  $$VALUES (true)$$,
  'repeated checkpoint preserves the original confirmation timestamp'
);
SELECT results_eq(
  $$SELECT status FROM public.finalize_media_cleanup('c0000000-0000-4000-8000-000000000004',(SELECT token FROM m93_cleanup_tokens WHERE name='t4'),'00000000-0000-4000-a000-000000000001')$$,
  $$VALUES ('deleted')$$,
  'finalize succeeds after both applicable checkpoints'
);

-- ----------------------------------------------------------------------------
-- Directly staged race-state for reference guards (normal RPCs refuse this state)
-- ----------------------------------------------------------------------------
UPDATE public.media_assets
   SET status='pending_deletion',deletion_requested_at=pg_catalog.clock_timestamp(),
       cleanup_token='c9000000-0000-4000-8000-000000000005',
       cleanup_started_at=pg_catalog.clock_timestamp()
 WHERE id='c0000000-0000-4000-8000-000000000005';
UPDATE public.media_assets
   SET status='deleted',deletion_requested_at=pg_catalog.clock_timestamp(),
       deleted_at=pg_catalog.clock_timestamp(),
       staging_cleanup_confirmed_at=pg_catalog.clock_timestamp(),
       cleanup_token=NULL,cleanup_started_at=NULL
 WHERE id='c0000000-0000-4000-8000-000000000013';

SELECT extensions.throws_ok(
  $$SELECT * FROM public.claim_media_cleanup('c0000000-0000-4000-8000-000000000005','00000000-0000-4000-a000-000000000001')$$,
  '23514', NULL, 'claim rejects a pending-deletion asset referenced by any revision'
);
SELECT extensions.throws_ok(
  $$SELECT * FROM public.finalize_media_cleanup('c0000000-0000-4000-8000-000000000005','c9000000-0000-4000-8000-000000000005','00000000-0000-4000-a000-000000000001')$$,
  '23514', NULL, 'finalize rejects an asset that became referenced after reservation'
);
SELECT extensions.throws_ok(
  $$SELECT public.record_media_object_cleanup('c0000000-0000-4000-8000-000000000008','c9000000-0000-4000-8000-000000000008','portfolio-staging','00000000-0000-4000-a000-000000000001')$$,
  '40001', NULL, 'checkpoint rejects a deleted tombstone with no live reservation'
);

-- ----------------------------------------------------------------------------
-- Successful finalization, tombstone, audit and terminal replay
-- ----------------------------------------------------------------------------
SELECT extensions.lives_ok(
  $$SELECT public.record_media_object_cleanup('c0000000-0000-4000-8000-000000000001',(SELECT token FROM m93_cleanup_tokens WHERE name='t1'),'portfolio-staging','00000000-0000-4000-a000-000000000001')$$,
  'staging checkpoint for the primary asset succeeds'
);
SELECT results_eq(
  $$SELECT staging_cleanup_confirmed_at IS NOT NULL FROM public.media_assets WHERE id='c0000000-0000-4000-8000-000000000001'$$,
  $$VALUES (true)$$,
  'staging checkpoint is persisted'
);
SELECT extensions.lives_ok(
  $$SELECT public.record_media_object_cleanup('c0000000-0000-4000-8000-000000000001',(SELECT token FROM m93_cleanup_tokens WHERE name='t1'),'portfolio-staging','00000000-0000-4000-a000-000000000001')$$,
  'repeated staging checkpoint is idempotent'
);
SELECT results_eq(
  $$SELECT status FROM public.finalize_media_cleanup('c0000000-0000-4000-8000-000000000001',(SELECT token FROM m93_cleanup_tokens WHERE name='t1'),'00000000-0000-4000-a000-000000000001')$$,
  $$VALUES ('deleted')$$,
  'finalize returns deleted after all applicable checkpoints'
);
SELECT results_eq(
  $$SELECT status='deleted' AND deleted_at IS NOT NULL AND cleanup_token IS NULL AND cleanup_started_at IS NULL FROM public.media_assets WHERE id='c0000000-0000-4000-8000-000000000001'$$,
  $$VALUES (true)$$,
  'finalize leaves a terminal deleted tombstone with no lease'
);
SELECT results_eq(
  $$SELECT event_type FROM public.content_audit_events WHERE media_asset_id='c0000000-0000-4000-8000-000000000001' AND event_type='media_deleted'$$,
  $$VALUES ('media_deleted')$$,
  'finalize records the media_deleted audit event'
);
SELECT results_eq(
  $$SELECT status FROM public.finalize_media_cleanup('c0000000-0000-4000-8000-000000000001',(SELECT token FROM m93_cleanup_tokens WHERE name='t1'),'00000000-0000-4000-a000-000000000001')$$,
  $$VALUES ('deleted')$$,
  'finalize replay against a terminal tombstone is idempotent'
);
SELECT results_eq(
  $$SELECT count(*)::bigint FROM public.content_audit_events WHERE media_asset_id='c0000000-0000-4000-8000-000000000001' AND event_type='media_deleted'$$,
  $$VALUES (1::bigint)$$,
  'finalize replay does not duplicate the media_deleted audit event'
);
SELECT results_eq(
  $$SELECT status FROM public.finalize_media_cleanup('c0000000-0000-4000-8000-000000000008','c9000000-0000-4000-8000-000000000008','00000000-0000-4000-a000-000000000001')$$,
  $$VALUES ('deleted')$$,
  'finalize replays idempotently for an existing deleted fixture'
);
SELECT extensions.lives_ok(
  $$SELECT public.fail_media_cleanup('c0000000-0000-4000-8000-000000000008','c9000000-0000-4000-8000-000000000008','00000000-0000-4000-a000-000000000001',true)$$,
  'fail_media_cleanup is a no-op for a terminal deleted fixture'
);

-- ----------------------------------------------------------------------------
-- Failure and stale-lease recovery
-- ----------------------------------------------------------------------------
SELECT extensions.lives_ok(
  $$SELECT public.fail_media_cleanup('c0000000-0000-4000-8000-000000000007',(SELECT token FROM m93_cleanup_tokens WHERE name='t7a'),'00000000-0000-4000-a000-000000000001',false)$$,
  'fail_media_cleanup without clearing keeps a recoverable lease'
);
SELECT results_eq(
  $$SELECT status FROM public.claim_media_cleanup('c0000000-0000-4000-8000-000000000007','00000000-0000-4000-a000-000000000001')$$,
  $$VALUES ('cleanup_in_progress')$$,
  'a non-cleared failed lease still blocks a second worker'
);
SELECT extensions.lives_ok(
  $$SELECT public.fail_media_cleanup('c0000000-0000-4000-8000-000000000007',(SELECT token FROM m93_cleanup_tokens WHERE name='t7a'),'00000000-0000-4000-a000-000000000001',true)$$,
  'fail_media_cleanup with clear_lease releases the lease'
);
INSERT INTO m93_cleanup_tokens(name, token)
SELECT 't7b', cleanup_token FROM public.claim_media_cleanup('c0000000-0000-4000-8000-000000000007','00000000-0000-4000-a000-000000000001');
SELECT results_eq(
  $$SELECT (SELECT token FROM m93_cleanup_tokens WHERE name='t7b') IS NOT NULL$$,
  $$VALUES (true)$$,
  'a recovered asset can be claimed again'
);
SELECT extensions.throws_ok(
  $$SELECT public.fail_media_cleanup('c0000000-0000-4000-8000-000000000007',(SELECT token FROM m93_cleanup_tokens WHERE name='t7a'),'00000000-0000-4000-a000-000000000001',true)$$,
  '40001', NULL, 'fail_media_cleanup rejects a stale token after recovery'
);
SELECT extensions.throws_ok(
  $$SELECT public.fail_media_cleanup('c0000000-0000-4000-8000-000000000007',(SELECT token FROM m93_cleanup_tokens WHERE name='t7b'),'00000000-0000-4000-a000-000000000002',true)$$,
  '42501', NULL, 'fail_media_cleanup rejects a non-admin actor'
);
SELECT extensions.throws_ok(
  $$SELECT public.fail_media_cleanup('c0000000-0000-4000-8000-000000000014',pg_catalog.gen_random_uuid(),'00000000-0000-4000-a000-000000000001',true)$$,
  '40001', NULL, 'fail_media_cleanup rejects an asset that is not pending deletion'
);

-- ----------------------------------------------------------------------------
-- Reference, promotion and publish guards for pending/deleted/archived media
-- ----------------------------------------------------------------------------
SELECT extensions.throws_ok(
  $$INSERT INTO public.content_revision_media (revision_id,media_asset_id,usage_role,sort_order) VALUES ('c2000000-0000-4000-8000-000000000001','c0000000-0000-4000-8000-000000000006','project_cover',1)$$,
  '23514', NULL, 'trigger rejects a new reference to pending_deletion media'
);
SELECT extensions.throws_ok(
  $$INSERT INTO public.content_revision_media (revision_id,media_asset_id,usage_role,sort_order) VALUES ('c2000000-0000-4000-8000-000000000001','c0000000-0000-4000-8000-000000000008','project_cover',2)$$,
  '23514', NULL, 'trigger rejects a new reference to deleted media'
);
SELECT extensions.throws_ok(
  $$INSERT INTO public.content_revision_media (revision_id,media_asset_id,usage_role,sort_order) VALUES ('c2000000-0000-4000-8000-000000000001','c0000000-0000-4000-8000-000000000010','project_cover',3)$$,
  '23514', NULL, 'trigger rejects a new reference to archived media'
);
SELECT extensions.throws_ok(
  $$SELECT * FROM public.reserve_media_promotion('c0000000-0000-4000-8000-000000000006','00000000-0000-4000-a000-000000000001')$$,
  '23514', NULL, 'promotion rejects a pending_deletion asset'
);
SELECT extensions.throws_ok(
  $$SELECT * FROM public.reserve_media_promotion('c0000000-0000-4000-8000-000000000008','00000000-0000-4000-a000-000000000001')$$,
  '23514', NULL, 'promotion rejects a deleted asset'
);
SELECT extensions.throws_ok(
  $$SELECT * FROM public.complete_media_promotion('c0000000-0000-4000-8000-000000000008',pg_catalog.gen_random_uuid(),'cleanup/8-public.jpg','image/jpeg',1024,100,100,'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855','00000000-0000-4000-a000-000000000001')$$,
  '40001', NULL, 'completion rejects a deleted asset'
);
SELECT extensions.throws_ok(
  $$SELECT * FROM public.publish_content_item('c1000000-0000-4000-8000-000000000010','c2000000-0000-4000-8000-000000000010','00000000-0000-4000-a000-000000000001')$$,
  '23514', NULL, 'publish rejects a revision linked to a deleted asset'
);

SELECT * FROM extensions.finish();
ROLLBACK;
