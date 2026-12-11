#!/usr/bin/env node
/**
 * M9.3 media cleanup concurrency integration test.
 *
 * This file deliberately lives outside supabase/tests/ so `supabase test db`
 * never runs it as a pgTAP file. It requires the local Supabase Docker stack
 * and coordinates two independent psql sessions against the same database.
 *
 * Run:
 *   node supabase/tests-integration/media_cleanup_concurrency.mjs
 *
 * Optional:
 *   SUPABASE_DB_CONTAINER=supabase_db_<project> node ...
 *
 * The test proves both lock orderings:
 *   1. Reference insert (FOR KEY SHARE) wins; deletion request (FOR UPDATE) waits,
 *      then fails because a reference exists.
 *   2. Deletion request (FOR UPDATE) wins; reference insert (FOR KEY SHARE) waits,
 *      then fails because the asset is pending_deletion.
 *
 * Each ordering is exercised by genuinely separate database sessions. The
 * script waits for pg_stat_activity to report an actual lock wait before the
 * holder commits, so this is not sequential SQL masquerading as concurrency.
 * Fixtures use unique UUIDs and are removed in a finally block.
 */

import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

const ADMIN_ID = '00000000-0000-4000-a000-000000000001';
const CHECKSUM = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
const HOLD_MS = 8000;
const SECOND_SESSION_DELAY_MS = 2000;
const LOCK_WAIT_TIMEOUT_MS = 7000;
const PSQL_ARGS = ['-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'postgres'];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function findContainer() {
  if (process.env.SUPABASE_DB_CONTAINER) return process.env.SUPABASE_DB_CONTAINER;
  const result = spawnSync('docker', ['ps', '--filter', 'name=supabase_db_', '--format', '{{.Names}}'], {
    encoding: 'utf8',
  });
  if (result.error) {
    throw new Error(`Cannot run docker: ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error(`docker ps failed: ${result.stderr.trim()}`);
  }
  const name = result.stdout.split(/\r?\n/).map((value) => value.trim()).find(Boolean);
  if (!name) {
    throw new Error('No supabase_db_* container is running. Start the local Supabase stack first.');
  }
  return name;
}

function createClient(container) {
  const runSql = (sql) =>
    new Promise((resolve, reject) => {
      const child = spawn('docker', ['exec', '-i', container, 'psql', ...PSQL_ARGS], {
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (chunk) => {
        stdout += chunk.toString();
      });
      child.stderr.on('data', (chunk) => {
        stderr += chunk.toString();
      });
      child.on('error', reject);
      child.on('close', (code) => resolve({ code, stdout, stderr }));
      child.stdin.end(sql);
    });

  const startSession = (sql) => {
    const child = spawn('docker', ['exec', '-i', container, 'psql', ...PSQL_ARGS], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    const done = new Promise((resolve, reject) => {
      child.on('error', reject);
      child.on('close', (code) => resolve({ code, stdout, stderr }));
    });
    child.stdin.end(sql);
    return { done };
  };

  return { runSql, startSession };
}

function sqlLiteral(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

function expectSuccess(label, result, extra = '') {
  if (result.code !== 0) {
    throw new Error(`${label} failed (exit ${result.code})\n${result.stderr}${extra ? `\n${extra}` : ''}`);
  }
}

function expectFailure(label, result, expectedFragment) {
  if (result.code === 0) {
    throw new Error(`${label} unexpectedly succeeded\n${result.stdout}`);
  }
  if (!result.stderr.includes(expectedFragment)) {
    throw new Error(`${label} failed for an unexpected reason; expected "${expectedFragment}"\n${result.stderr}`);
  }
}

async function waitForLockWait(client, applicationName) {
  const deadline = Date.now() + LOCK_WAIT_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const result = await client.runSql(
      `SELECT count(*)::bigint FROM pg_catalog.pg_stat_activity
        WHERE application_name = ${sqlLiteral(applicationName)}
          AND wait_event_type = 'Lock';`,
    );
    expectSuccess('pg_stat_activity lock probe', result);
    if (Number.parseInt(result.stdout.trim(), 10) > 0) return true;
    await sleep(250);
  }
  return false;
}

const runId = randomUUID();
const mediaRefFirst = randomUUID();
const mediaDeleteFirst = randomUUID();
// Reuse seeded project revisions. content_revisions are immutable by design, so
// creating throwaway revision rows would leave unremovable fixtures behind.
// The only rows this test mutates are its own media assets and a temporary
// content_revision_media link, both of which are removed in cleanup.
const revisionRefFirst = 'd1000000-0000-4000-8000-000000000011';
const revisionDeleteFirst = 'd1000000-0000-4000-8000-000000000012';
const mediaIds = [mediaRefFirst, mediaDeleteFirst];

function setupSql() {
  return `
BEGIN;
INSERT INTO public.media_assets (
  id, status, original_filename, mime_type, byte_size, staging_object_path,
  checksum_sha256, uploaded_by, created_at
) VALUES
  (${sqlLiteral(mediaRefFirst)}, 'staged', 'concurrency-ref-first.jpg', 'image/jpeg', 1024, 'concurrency/${mediaRefFirst}-staging.jpg', ${sqlLiteral(CHECKSUM)}, ${sqlLiteral(ADMIN_ID)}, now()),
  (${sqlLiteral(mediaDeleteFirst)}, 'staged', 'concurrency-delete-first.jpg', 'image/jpeg', 1024, 'concurrency/${mediaDeleteFirst}-staging.jpg', ${sqlLiteral(CHECKSUM)}, ${sqlLiteral(ADMIN_ID)}, now());
COMMIT;
`;
}

function cleanupSql() {
  return `
BEGIN;
DELETE FROM public.content_revision_media WHERE media_asset_id IN (${mediaIds.map(sqlLiteral).join(',')});
DELETE FROM public.content_audit_events WHERE media_asset_id IN (${mediaIds.map(sqlLiteral).join(',')});
DELETE FROM public.media_assets WHERE id IN (${mediaIds.map(sqlLiteral).join(',')});
COMMIT;
`;
}

async function main() {
  const container = findContainer();
  console.log(`Using database container: ${container}`);
  console.log(`Run id: ${runId}`);

  const client = createClient(container);

  const adminCheck = await client.runSql(
    `SELECT count(*)::bigint FROM public.portfolio_admins WHERE user_id = ${sqlLiteral(ADMIN_ID)};`,
  );
  expectSuccess('admin fixture check', adminCheck);
  if (Number.parseInt(adminCheck.stdout.trim(), 10) !== 1) {
    throw new Error(`Seed admin ${ADMIN_ID} is missing. Run the seed before this integration test.`);
  }

  const revisionCheck = await client.runSql(`
SELECT count(*)::bigint
  FROM public.content_revisions cr
  JOIN public.content_items ci ON ci.id = cr.content_item_id
 WHERE cr.id IN (${sqlLiteral(revisionRefFirst)}, ${sqlLiteral(revisionDeleteFirst)})
   AND ci.content_type = 'project';`);
  expectSuccess('seed revision check', revisionCheck);
  if (Number.parseInt(revisionCheck.stdout.trim(), 10) !== 2) {
    throw new Error('The seeded project revisions required by this test are missing.');
  }

  const setup = await client.runSql(setupSql());
  expectSuccess('fixture setup', setup);

  try {
    // ---------------------------------------------------------------------
    // Ordering 1: reference transaction wins the FOR KEY SHARE lock first.
    // ---------------------------------------------------------------------
    console.log('\n[1/2] Reference first, then deletion request');
    const refFirstSession = client.startSession(`
SET application_name = 'm93-reference-first';
BEGIN;
SET LOCAL ROLE service_role;
INSERT INTO public.content_revision_media (revision_id, media_asset_id, usage_role, sort_order)
VALUES (${sqlLiteral(revisionRefFirst)}, ${sqlLiteral(mediaRefFirst)}, 'project_cover', 0);
SELECT pg_sleep(${HOLD_MS / 1000});
COMMIT;
`);

    await sleep(SECOND_SESSION_DELAY_MS);

    const deleteSecondSession = client.startSession(`
SET application_name = 'm93-delete-second';
BEGIN;
SET LOCAL ROLE service_role;
SELECT * FROM public.delete_unused_media(${sqlLiteral(mediaRefFirst)}, ${sqlLiteral(ADMIN_ID)});
COMMIT;
`);

    const referenceWaitedOnDeletion = await waitForLockWait(client, 'm93-delete-second');
    const [refFirstResult, deleteSecondResult] = await Promise.all([
      refFirstSession.done,
      deleteSecondSession.done,
    ]);

    expectSuccess('reference-first transaction', refFirstResult);
    expectFailure(
      'deletion request blocked behind a reference',
      deleteSecondResult,
      'referenced by content revisions',
    );
    if (!referenceWaitedOnDeletion) {
      throw new Error('Deletion request never appeared as a lock waiter; concurrency was not exercised');
    }

    const referenceState = await client.runSql(`
SELECT ma.status,
       (SELECT count(*)::bigint FROM public.content_revision_media crm WHERE crm.media_asset_id = ma.id) AS reference_count,
       (SELECT count(*)::bigint FROM public.content_audit_events cae WHERE cae.media_asset_id = ma.id AND cae.event_type = 'media_deletion_requested') AS request_count
  FROM public.media_assets ma
 WHERE ma.id = ${sqlLiteral(mediaRefFirst)};`);
    expectSuccess('reference-first state check', referenceState);
    const [refStatus, refCount, requestCount] = referenceState.stdout.trim().split('|');
    if (refStatus !== 'staged' || Number(refCount) !== 1 || Number(requestCount) !== 0) {
      throw new Error(`Reference-first invariant failed: ${referenceState.stdout.trim()}`);
    }

    const rejectedClaim = await client.runSql(
      `SET ROLE service_role; SELECT * FROM public.claim_media_cleanup(${sqlLiteral(mediaRefFirst)}, ${sqlLiteral(ADMIN_ID)});`,
    );
    expectFailure('cleanup claim for a referenced asset', rejectedClaim, 'not pending deletion');

    console.log('  PASS: reference committed; deletion request waited and was rejected');
    console.log('  PASS: referenced asset remains staged with its reference intact');
    console.log('  PASS: cleanup cannot be claimed for the referenced asset');

    // ---------------------------------------------------------------------
    // Ordering 2: deletion request wins the FOR UPDATE lock first.
    // ---------------------------------------------------------------------
    console.log('\n[2/2] Deletion request first, then reference insert');
    const deleteFirstSession = client.startSession(`
SET application_name = 'm93-delete-first';
BEGIN;
SET LOCAL ROLE service_role;
SELECT * FROM public.delete_unused_media(${sqlLiteral(mediaDeleteFirst)}, ${sqlLiteral(ADMIN_ID)});
SELECT pg_sleep(${HOLD_MS / 1000});
COMMIT;
`);

    await sleep(SECOND_SESSION_DELAY_MS);

    const refSecondSession = client.startSession(`
SET application_name = 'm93-reference-second';
BEGIN;
SET LOCAL ROLE service_role;
INSERT INTO public.content_revision_media (revision_id, media_asset_id, usage_role, sort_order)
VALUES (${sqlLiteral(revisionDeleteFirst)}, ${sqlLiteral(mediaDeleteFirst)}, 'project_cover', 0);
COMMIT;
`);

    const referenceWaitedOnCleanup = await waitForLockWait(client, 'm93-reference-second');
    const [deleteFirstResult, refSecondResult] = await Promise.all([
      deleteFirstSession.done,
      refSecondSession.done,
    ]);

    expectSuccess('deletion-first transaction', deleteFirstResult);
    expectFailure(
      'reference insert blocked behind a deletion reservation',
      refSecondResult,
      'Cannot link pending_deletion media asset',
    );
    if (!referenceWaitedOnCleanup) {
      throw new Error('Reference insert never appeared as a lock waiter; concurrency was not exercised');
    }

    const deletionState = await client.runSql(`
SELECT ma.status,
       (SELECT count(*)::bigint FROM public.content_revision_media crm WHERE crm.media_asset_id = ma.id) AS reference_count,
       (SELECT count(*)::bigint FROM public.content_audit_events cae WHERE cae.media_asset_id = ma.id AND cae.event_type = 'media_deletion_requested') AS request_count
  FROM public.media_assets ma
 WHERE ma.id = ${sqlLiteral(mediaDeleteFirst)};`);
    expectSuccess('deletion-first state check', deletionState);
    const [delStatus, delRefCount, delRequestCount] = deletionState.stdout.trim().split('|');
    if (delStatus !== 'pending_deletion' || Number(delRefCount) !== 0 || Number(delRequestCount) !== 1) {
      throw new Error(`Deletion-first invariant failed: ${deletionState.stdout.trim()}`);
    }

    console.log('  PASS: deletion request committed; reference insert waited and was rejected');
    console.log('  PASS: asset is pending_deletion, unreferenced, with one audit event');

    console.log('\nRESULT: PASS — exactly one ordering succeeded in each direction.');
    console.log('Lock-wait evidence was observed in pg_stat_activity for both blocked sessions.');
  } finally {
    const cleanup = await client.runSql(cleanupSql());
    if (cleanup.code !== 0) {
      console.error(`WARNING: fixture cleanup failed (exit ${cleanup.code})\n${cleanup.stderr}`);
      process.exitCode = 1;
    } else {
      console.log('Fixtures cleaned up.');
    }
  }
}

main().catch((error) => {
  console.error(`\nRESULT: FAIL — ${error.message}`);
  process.exitCode = 1;
});
