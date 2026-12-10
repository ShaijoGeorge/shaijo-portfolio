-- M7.5 Security & Concurrency Tests: portfolio_publish_state RLS and lock RPCs (pgTAP).
BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_extension WHERE extname = 'pgtap') THEN
    CREATE EXTENSION pgtap WITH SCHEMA extensions;
  END IF;
END
$$;

SELECT extensions.plan(15);

-- 1. RLS enabled and privilege grants match M5/M7 security matrix
SELECT extensions.is(
  (SELECT relrowsecurity FROM pg_catalog.pg_class WHERE relnamespace = 'public'::regnamespace AND relname = 'portfolio_publish_state'),
  true,
  'portfolio_publish_state has RLS enabled'
);

SELECT extensions.is(
  pg_catalog.has_table_privilege('anon', 'public.portfolio_publish_state', 'SELECT'),
  false,
  'anon lacks SELECT on portfolio_publish_state'
);

SELECT extensions.is(
  pg_catalog.has_table_privilege('authenticated', 'public.portfolio_publish_state', 'INSERT')
  OR pg_catalog.has_table_privilege('authenticated', 'public.portfolio_publish_state', 'UPDATE')
  OR pg_catalog.has_table_privilege('authenticated', 'public.portfolio_publish_state', 'DELETE'),
  false,
  'authenticated holds zero direct write privileges on portfolio_publish_state'
);

SELECT extensions.is(
  pg_catalog.has_function_privilege('anon', 'public.acquire_snapshot_publish_lock(integer)', 'EXECUTE')
  OR pg_catalog.has_function_privilege('authenticated', 'public.acquire_snapshot_publish_lock(integer)', 'EXECUTE'),
  false,
  'anon and authenticated lack EXECUTE on acquire_snapshot_publish_lock'
);

SELECT extensions.is(
  pg_catalog.has_function_privilege('anon', 'public.complete_snapshot_publish_lock(uuid, uuid, boolean, text, text, integer, integer, text, timestamptz, text)', 'EXECUTE')
  OR pg_catalog.has_function_privilege('authenticated', 'public.complete_snapshot_publish_lock(uuid, uuid, boolean, text, text, integer, integer, text, timestamptz, text)', 'EXECUTE'),
  false,
  'anon and authenticated lack EXECUTE on complete_snapshot_publish_lock'
);

-- 2. Non-owner authenticated cannot read or mutate portfolio_publish_state
SET LOCAL ROLE authenticated;
SELECT pg_catalog.set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-4000-a000-000000000002","role":"authenticated"}',
  true
);

SELECT extensions.is(
  (SELECT count(*)::integer FROM public.portfolio_publish_state),
  0,
  'non-owner cannot read portfolio_publish_state'
);

SELECT extensions.throws_ok(
  $$
    SELECT * FROM public.acquire_snapshot_publish_lock(30);
  $$,
  '42501',
  NULL,
  'non-owner cannot execute acquire_snapshot_publish_lock'
);

-- 3. Authenticated owner CAN read portfolio_publish_state but CANNOT write or lock directly
SELECT pg_catalog.set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-4000-a000-000000000001","role":"authenticated"}',
  true
);

SELECT extensions.is(
  (SELECT count(*)::integer FROM public.portfolio_publish_state),
  1,
  'allowlisted owner can inspect singleton portfolio_publish_state'
);

SELECT extensions.throws_ok(
  $$
    UPDATE public.portfolio_publish_state SET active_snapshot_path = 'forged.json' WHERE id = 1;
  $$,
  '42501',
  NULL,
  'owner cannot directly update portfolio_publish_state'
);

SELECT extensions.throws_ok(
  $$
    SELECT * FROM public.acquire_snapshot_publish_lock(30);
  $$,
  '42501',
  NULL,
  'owner cannot directly execute service_role-only acquire_snapshot_publish_lock'
);

RESET ROLE;
SELECT pg_catalog.set_config('request.jwt.claims', '', true);

-- 4. service_role distributed lock & completion workflow
SET LOCAL ROLE service_role;

UPDATE public.portfolio_publish_state
   SET publish_lock_token = NULL,
       publish_lock_expires_at = NULL
 WHERE id = 1;

CREATE TEMP TABLE tmp_lock_result AS
SELECT * FROM public.acquire_snapshot_publish_lock(30);

SELECT extensions.is(
  (SELECT count(*)::integer FROM tmp_lock_result WHERE lock_token IS NOT NULL AND snapshot_generation >= 1),
  1,
  'service_role acquires publish lock and increments snapshot_generation'
);

SELECT extensions.throws_ok(
  $$
    SELECT * FROM public.acquire_snapshot_publish_lock(30);
  $$,
  '40001',
  NULL,
  'concurrent acquire_snapshot_publish_lock fails cleanly with 40001 while lock active'
);

SELECT extensions.throws_ok(
  $$
    SELECT * FROM public.complete_snapshot_publish_lock(
      pg_catalog.gen_random_uuid(),
      '00000000-0000-4000-a000-000000000001',
      true,
      'snapshots/v1/portfolio-0000000000000000000000000000000000000000000000000000000000000000.json',
      '0000000000000000000000000000000000000000000000000000000000000000',
      1234,
      6,
      'not_configured',
      NULL,
      NULL
    );
  $$,
  '40001',
  NULL,
  'complete_snapshot_publish_lock rejects mismatched or superseded lock token'
);

SELECT extensions.is(
  (
    SELECT c.active_snapshot_sha256
      FROM public.complete_snapshot_publish_lock(
        (SELECT lock_token FROM tmp_lock_result),
        '00000000-0000-4000-a000-000000000001',
        true,
        'snapshots/v1/portfolio-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.json',
        'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        2048,
        6,
        'requested',
        pg_catalog.now(),
        NULL
      ) AS c
  ),
  'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  'complete_snapshot_publish_lock persists manifest metadata and releases lock'
);

SELECT extensions.is(
  (SELECT publish_lock_token IS NULL FROM public.portfolio_publish_state WHERE id = 1),
  true,
  'lock token cleared cleanly after completion'
);

RESET ROLE;

SELECT * FROM extensions.finish();

ROLLBACK;
