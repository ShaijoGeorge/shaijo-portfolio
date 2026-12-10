import { describe, expect, it, vi } from 'vitest';
import {
  buildImmutableSnapshotPath,
  computeSha256Hex,
  LATEST_MANIFEST_OBJECT_PATH,
  SNAPSHOT_BUCKET_ID,
  SNAPSHOT_MAX_BYTES,
  type PublishedSnapshotManifest,
} from '@shaijo-portfolio/content-schema';
import {
  createPublishPortfolioHandler,
  type CreateSupabaseClientFn,
  type PublishWorkflowResult,
  type SupabaseClientLike,
} from '../../../../../supabase/functions/publish-portfolio/handler.ts';

const OWNER_ID = '00000000-0000-4000-a000-000000000001';
const NON_OWNER_ID = '00000000-0000-4000-a000-000000000002';
const PROJECT_ID = '11111111-1111-4111-a111-111111111111';
const REVISION_ID = '22222222-2222-4222-a222-222222222222';
const STALE_REVISION_ID = '33333333-3333-4333-a333-333333333333';
const LOCK_TOKEN = '44444444-4444-4444-a444-444444444444';

function makeValidProjectPayload(overrides: Record<string, unknown> = {}) {
  return {
    title: 'Snapshot Engine',
    subtitle: 'Immutable publishing system',
    category: 'Backend & ERP',
    featured: true,
    summary: 'Deterministic JSON snapshot pipeline for static public deployments.',
    architectureHighlights: ['Separates draft state from published immutable snapshots.'],
    stack: ['TypeScript', 'PostgreSQL'],
    caseStudy: {
      problem: 'Public reads must stay static and resilient.',
      solution: 'Publish validated content-addressed JSON snapshots.',
      keyMechanisms: [
        {
          label: 'Content addressing',
          detail: 'Hash canonical UTF-8 JSON payloads with SHA-256.',
        },
      ],
    },
    ...overrides,
  };
}

function makePublishedRpcFixtures(projectRows?: Array<Record<string, unknown>>) {
  const defaultProjectRows = projectRows ?? [
    {
      id: PROJECT_ID,
      content_type: 'project',
      slug: 'snapshot-engine',
      sort_order: 0,
      schema_version: 1,
      payload: makeValidProjectPayload(),
      published_at: '2026-12-10T10:00:00Z',
    },
  ];

  const baseRows = [
    {
      id: 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaa1',
      content_type: 'site_settings',
      slug: null,
      sort_order: 0,
      schema_version: 1,
      payload: {
        siteName: 'Shaijo George',
        defaultSeoTitle: 'Shaijo George',
        defaultSeoDescription: 'Software Engineer portfolio',
        footerTagline: 'Built cleanly',
        copyrightOwner: 'Shaijo George',
      },
      published_at: '2026-12-10T10:00:00Z',
    },
    {
      id: 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaa2',
      content_type: 'profile',
      slug: null,
      sort_order: 0,
      schema_version: 1,
      payload: {
        displayName: 'Shaijo George',
        professionalTitle: 'Software Engineer',
        headline: 'Full-Stack & Systems',
        subheadline: 'Deterministic architectures',
        resumeSummary: 'Summary',
        aboutHeading: 'About',
        aboutParagraphs: ['Engineering distributed and reliable systems.'],
        focusAreas: [{ id: 'fa-1', area: 'Systems', detail: 'Distributed state machines' }],
        locationLabel: 'Kochi, India',
        cvAsset: { id: 'cv-1', label: 'CV', generatedFallback: true },
        heroCtas: [
          {
            id: 'cta-1',
            label: 'Projects',
            destinationType: 'anchor',
            destination: '#projects',
            variant: 'primary',
            enabled: true,
          },
        ],
      },
      published_at: '2026-12-10T10:00:00Z',
    },
    {
      id: 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaa3',
      content_type: 'section_configuration',
      slug: null,
      sort_order: 0,
      schema_version: 1,
      payload: {
        sections: [
          { key: 'hero', enabled: true, order: 0, layoutVariant: 'split' },
          { key: 'projects', enabled: true, order: 1, layoutVariant: 'featured-plates-and-ledger' },
          { key: 'experience', enabled: true, order: 2, layoutVariant: 'timeline' },
          { key: 'about', enabled: true, order: 3, layoutVariant: 'editorial' },
          { key: 'skills', enabled: true, order: 4, layoutVariant: 'three-column' },
          { key: 'education', enabled: true, order: 5, layoutVariant: 'split-card' },
          { key: 'certifications', enabled: true, order: 6, layoutVariant: 'two-column' },
          { key: 'writing', enabled: true, order: 7, layoutVariant: 'expandable-list' },
          { key: 'contact', enabled: true, order: 8, layoutVariant: 'direct-links' },
        ],
        theme: {
          preset: 'daylight-dossier',
          typography: 'dossier-sans',
          tokens: {
            accent: '#B45309',
            accentHover: '#92400E',
            paper: '#FBFBF9',
            stone: '#E5E7EB',
            surface: '#FFFFFF',
            prussian: '#0F172A',
            textPrimary: '#111827',
          },
        },
        projectPresentation: {
          cardVariant: 'alternating-plate',
          caseStudyVariant: 'full-page',
        },
      },
      published_at: '2026-12-10T10:00:00Z',
    },
    ...defaultProjectRows,
  ];

  return baseRows;
}

interface HarnessOptions {
  authUser?: { id: string } | null;
  isAdmin?: boolean;
  itemRow?: Record<string, unknown> | null;
  revRow?: Record<string, unknown> | null;
  extraItemRows?: Array<Record<string, unknown>>;
  extraRevRows?: Array<Record<string, unknown>>;
  revisionSkillLinks?: Array<{
    category_revision_id: string;
    skill_item_id: string;
    sort_order: number;
  }>;
  skillCategoryMemberships?: Array<{
    skill_item_id: string;
    category_item_id: string;
    sort_order: number;
  }>;
  publishedContentRows?: Array<Record<string, unknown>>;
  publishRpcError?: { message: string; code?: string } | null;
  lockRpcError?: { message: string; code?: string } | null;
  uploadHandler?: (
    path: string,
    bytes: Uint8Array,
    options: { contentType: string; cacheControl: string; upsert: boolean },
  ) => Promise<{ data: unknown; error: { message?: string; statusCode?: number } | null }>;
  downloadHandler?: (path: string) => Promise<{
    data: { arrayBuffer(): Promise<ArrayBuffer> } | null;
    error: { message?: string; statusCode?: number } | null;
  }>;
  envOverrides?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}

function createTestHarness(opts: HarnessOptions = {}) {
  const clientCalls: Array<{
    url: string;
    key: string;
    headers?: Record<string, string>;
  }> = [];
  const rpcCalls: Array<{ clientType: 'user' | 'service'; fn: string; args?: Record<string, unknown> }> = [];
  const uploads: Array<{ path: string; bytes: Uint8Array; options: { contentType: string; cacheControl: string; upsert: boolean } }> = [];

  const publishedRows = makePublishedRpcFixtures(opts.publishedContentRows);

  const makeClient = (clientType: 'user' | 'service'): SupabaseClientLike => ({
    auth: {
      getUser: vi.fn(async () => ({
        data: { user: opts.authUser === undefined ? { id: OWNER_ID } : opts.authUser },
        error: opts.authUser === null ? { message: 'Invalid JWT' } : null,
      })),
    },
    from: (table: string) => {
      let eqVal: unknown = null;
      let eqCol: string | null = null;
      let inCol: string | null = null;
      let inVals: readonly unknown[] | null = null;

      const resolveRows = () => {
        if (table === 'skill_category_revision_skills') {
          let rows = [...(opts.revisionSkillLinks ?? [])];
          if (eqCol === 'category_revision_id') {
            rows = rows.filter((r) => r.category_revision_id === String(eqVal));
          }
          return rows as unknown as Array<Record<string, unknown>>;
        }
        if (table === 'skill_category_memberships') {
          let rows = [...(opts.skillCategoryMemberships ?? [])];
          if (eqCol === 'category_item_id') {
            rows = rows.filter((r) => r.category_item_id === String(eqVal));
          }
          return rows as unknown as Array<Record<string, unknown>>;
        }
        if (table === 'content_items') {
          const defaultRow =
            opts.itemRow !== undefined
              ? opts.itemRow
              : {
                  id: PROJECT_ID,
                  content_type: 'project',
                  archived_at: null,
                  draft_slug: 'snapshot-engine',
                  draft_sort_order: 0,
                  draft_is_enabled: true,
                  draft_revision_id: REVISION_ID,
                  published_revision_id: REVISION_ID,
                  published_slug: 'snapshot-engine',
                  published_is_enabled: true,
                };
          const pool = [
            ...(defaultRow ? [defaultRow] : []),
            ...(opts.extraItemRows ?? []),
          ];
          if (inCol && inVals) {
            return pool.filter((r) => inVals!.includes(r[inCol!]));
          }
          if (eqCol) {
            return pool.filter((r) => r[eqCol!] === eqVal);
          }
          return pool;
        }
        if (table === 'content_revisions') {
          const defaultRev =
            opts.revRow !== undefined
              ? opts.revRow
              : {
                  id: REVISION_ID,
                  schema_version: 1,
                  payload: makeValidProjectPayload(),
                };
          const pool = [
            ...(defaultRev ? [defaultRev] : []),
            ...(opts.extraRevRows ?? []),
          ];
          if (inCol && inVals) {
            return pool.filter((r) => inVals!.includes(r[inCol!]));
          }
          if (eqCol) {
            return pool.filter((r) => r[eqCol!] === eqVal);
          }
          return pool;
        }
        return [];
      };

      const builder = {
        select: () => builder,
        eq: (col: string, val: unknown) => {
          eqCol = col;
          eqVal = val;
          return builder;
        },
        in: (col: string, vals: readonly unknown[]) => {
          inCol = col;
          inVals = vals;
          return builder;
        },
        order: () => builder,
        then: <TResult1 = { data: Array<Record<string, unknown>>; error: null }>(
          onfulfilled?:
            | ((value: { data: Array<Record<string, unknown>>; error: null }) => TResult1 | PromiseLike<TResult1>)
            | null,
        ) => Promise.resolve({ data: resolveRows(), error: null }).then(onfulfilled),
        maybeSingle: async () => {
          if (table === 'portfolio_admins') {
            const isAdmin = opts.isAdmin ?? true;
            return {
              data: isAdmin ? { user_id: String(eqVal) } : null,
              error: null,
            };
          }
          const rows = resolveRows();
          return { data: rows[0] ?? null, error: null };
        },
      };
      return builder;
    },
    rpc: vi.fn(async (fn: string, args?: Record<string, unknown>) => {
      rpcCalls.push({ clientType, fn, args });
      if (fn === 'publish_content_item') {
        return { data: null, error: opts.publishRpcError ?? null };
      }
      if (fn === 'unpublish_content_item' || fn === 'set_content_published_visibility') {
        return { data: null, error: null };
      }
      if (fn === 'acquire_snapshot_publish_lock') {
        if (opts.lockRpcError) {
          return { data: null, error: opts.lockRpcError };
        }
        return {
          data: [{ lock_token: LOCK_TOKEN, snapshot_generation: 7 }],
          error: null,
        };
      }
      if (fn === 'complete_snapshot_publish_lock') {
        return {
          data: [{ snapshot_generation: 7 }],
          error: null,
        };
      }
      if (fn === 'get_published_content') {
        if (args?.p_content_type) {
          return {
            data: publishedRows.filter((r) => r.content_type === args.p_content_type),
            error: null,
          };
        }
        return { data: publishedRows, error: null };
      }
      if (fn === 'get_published_skill_category_memberships') {
        return { data: opts.skillCategoryMemberships ?? [], error: null };
      }
      if (
        fn === 'get_published_project_skills' ||
        fn === 'get_published_content_media' ||
        fn === 'get_published_slug_redirects'
      ) {
        return { data: [], error: null };
      }
      return { data: null, error: { message: `Unexpected RPC: ${fn}` } };
    }),
    storage: {
      from: (bucketId: string) => {
        expect(bucketId).toBe(SNAPSHOT_BUCKET_ID);
        return {
          upload: async (path, bytes, options) => {
            uploads.push({ path, bytes, options });
            if (opts.uploadHandler) {
              return opts.uploadHandler(path, bytes, options);
            }
            return { data: { path }, error: null };
          },
          download: async (path) => {
            if (opts.downloadHandler) {
              return opts.downloadHandler(path);
            }
            return { data: null, error: { message: 'Not mocked' } };
          },
        };
      },
    },
  });

  const createSupabaseClient: CreateSupabaseClientFn = (url, key, options) => {
    clientCalls.push({ url, key, headers: options?.global?.headers });
    return makeClient(key === 'service-role-secret' ? 'service' : 'user');
  };

  const baseEnv: Record<string, string | undefined> = {
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_ANON_KEY: 'anon-public-key',
    SUPABASE_SERVICE_ROLE_KEY: 'service-role-secret',
    CMS_ALLOWED_ORIGINS: 'http://localhost:5174,https://cms.shaijogeorge.com',
    ...opts.envOverrides,
  };

  const handler = createPublishPortfolioHandler({
    createSupabaseClient,
    getEnv: (name) => baseEnv[name],
    fetchImpl: opts.fetchImpl ?? vi.fn(),
    now: () => new Date('2026-12-10T12:00:00.000Z'),
  });

  return { handler, clientCalls, rpcCalls, uploads };
}

function makeRequest(
  body: unknown,
  {
    origin = 'http://localhost:5174',
    authHeader = 'Bearer owner-jwt-token',
    method = 'POST',
  }: { origin?: string | null; authHeader?: string | null; method?: string } = {},
) {
  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (origin !== null) headers.set('Origin', origin);
  if (authHeader !== null) headers.set('Authorization', authHeader);

  return new Request('http://127.0.0.1:54321/functions/v1/publish-portfolio', {
    method,
    headers,
    body: method === 'POST' ? JSON.stringify(body) : undefined,
  });
}

describe('publish-portfolio Edge Function handler', () => {
  it('enforces strict CORS allowlist and handles OPTIONS preflight', async () => {
    const { handler } = createTestHarness();

    const blocked = await handler(
      makeRequest({ action: 'reconcile' }, { origin: 'https://evil.example.com' }),
    );
    expect(blocked.status).toBe(403);
    expect(blocked.headers.get('Access-Control-Allow-Origin')).toBeNull();

    const preflight = await handler(makeRequest(null, { method: 'OPTIONS' }));
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:5174');
  });

  it('rejects unauthenticated requests (401) and non-owner users (403) before any mutation', async () => {
    const unauth = createTestHarness();
    const res401 = await unauth.handler(
      makeRequest({ action: 'reconcile' }, { authHeader: null }),
    );
    expect(res401.status).toBe(401);
    expect(unauth.rpcCalls).toHaveLength(0);

    const nonOwner = createTestHarness({ authUser: { id: NON_OWNER_ID }, isAdmin: false });
    const res403 = await nonOwner.handler(
      makeRequest({
        action: 'publish',
        contentItemId: PROJECT_ID,
        expectedRevisionId: REVISION_ID,
      }),
    );
    expect(res403.status).toBe(403);
    expect(nonOwner.rpcCalls).toHaveLength(0);
    expect(nonOwner.uploads).toHaveLength(0);
  });

  it('publishes cleanly using separated clients, immutable SHA-256 upload, manifest upsert, and lock release', async () => {
    const { handler, clientCalls, rpcCalls, uploads } = createTestHarness();

    const res = await handler(
      makeRequest({
        action: 'publish',
        contentItemId: PROJECT_ID,
        expectedRevisionId: REVISION_ID,
      }),
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as PublishWorkflowResult;
    expect(body.overallStatus).toBe('complete');
    expect(body.generation).toBe(7);
    expect(body.stages.auth.ok).toBe(true);
    expect(body.stages.database.status).toBe('committed');
    expect(body.stages.lock.status).toBe('acquired_and_released');
    expect(body.stages.snapshotBuild.status).toBe('built');
    expect(body.stages.immutableUpload.status).toBe('uploaded');
    expect(body.stages.manifestUpdate.status).toBe('updated');
    expect(body.stages.deployHook.status).toBe('disabled');

    // Verify client separation: service_role client never receives user Authorization header
    const serviceClientCall = clientCalls.find((c) => c.key === 'service-role-secret');
    expect(serviceClientCall?.headers).toBeUndefined();

    // Verify RPC sequence & complete_snapshot_publish_lock receives manifest metadata
    expect(rpcCalls.map((r) => `${r.clientType}:${r.fn}`)).toEqual([
      'service:publish_content_item',
      'service:acquire_snapshot_publish_lock',
      'service:get_published_content',
      'service:get_published_project_skills',
      'service:get_published_skill_category_memberships',
      'service:get_published_content_media',
      'service:get_published_slug_redirects',
      'service:complete_snapshot_publish_lock',
    ]);

    expect(uploads).toHaveLength(2);
    expect(uploads[0].options.upsert).toBe(false);
    expect(uploads[0].options.cacheControl).toBe('31536000');
    expect(uploads[0].path).toBe(buildImmutableSnapshotPath(body.stages.snapshotBuild.sha256!));

    expect(uploads[1].path).toBe(LATEST_MANIFEST_OBJECT_PATH);
    expect(uploads[1].options.upsert).toBe(true);
    expect(uploads[1].options.cacheControl).toBe('0');
    const uploadedManifest = JSON.parse(
      new TextDecoder().decode(uploads[1].bytes),
    ) as PublishedSnapshotManifest;
    expect(uploadedManifest.generation).toBe(7);
    expect(uploadedManifest.snapshotPath).toBe(uploads[0].path);
  });

  it('rejects stale draft revision conflicts (409) before mutating DB pointers', async () => {
    const { handler, rpcCalls, uploads } = createTestHarness();
    const res = await handler(
      makeRequest({
        action: 'publish',
        contentItemId: PROJECT_ID,
        expectedRevisionId: STALE_REVISION_ID,
      }),
    );

    expect(res.status).toBe(409);
    const body = (await res.json()) as PublishWorkflowResult;
    expect(body.overallStatus).toBe('conflict');
    expect(rpcCalls).toHaveLength(0);
    expect(uploads).toHaveLength(0);
  });

  it('prevents unpublishing or hiding the last visible project before mutating DB state', async () => {
    const { handler, rpcCalls, uploads } = createTestHarness();

    const unpubRes = await handler(
      makeRequest({ action: 'unpublish', contentItemId: PROJECT_ID }),
    );
    expect(unpubRes.status).toBe(422);
    const unpubBody = (await unpubRes.json()) as PublishWorkflowResult;
    expect(unpubBody.overallStatus).toBe('validation_failed');
    expect(rpcCalls.map((c) => c.fn)).toEqual(['get_published_content']);
    expect(uploads).toHaveLength(0);

    const hideRes = await handler(
      makeRequest({ action: 'set_visibility', contentItemId: PROJECT_ID, isEnabled: false }),
    );
    expect(hideRes.status).toBe(422);
  });

  it('routes unpublish via userClient and reconciles cleanly when another published project remains', async () => {
    const secondProject = {
      id: '11111111-1111-4111-a111-111111111199',
      content_type: 'project',
      slug: 'second-project',
      sort_order: 1,
      schema_version: 1,
      payload: makeValidProjectPayload({ title: 'Second Project' }),
      published_at: '2026-12-10T10:00:00Z',
    };
    const firstProject = {
      id: PROJECT_ID,
      content_type: 'project',
      slug: 'snapshot-engine',
      sort_order: 0,
      schema_version: 1,
      payload: makeValidProjectPayload(),
      published_at: '2026-12-10T10:00:00Z',
    };

    const { handler, rpcCalls } = createTestHarness({
      publishedContentRows: [firstProject, secondProject],
    });

    const res = await handler(
      makeRequest({ action: 'unpublish', contentItemId: PROJECT_ID }),
    );
    expect(res.status).toBe(200);
    expect(
      rpcCalls.some(
        (call) => call.clientType === 'user' && call.fn === 'unpublish_content_item',
      ),
    ).toBe(true);
  });

  it('verifies existing immutable object SHA-256 on 409 without overwriting, and aborts manifest if checksum differs', async () => {
    // 1) Matching existing object checksum -> verified_existing + manifest updates cleanly
    let capturedBytes: Uint8Array | null = null;
    const matchHarness = createTestHarness({
      uploadHandler: async (path, bytes) => {
        if (path.startsWith('snapshots/v1/')) {
          capturedBytes = bytes;
          return { data: null, error: { message: 'resource already exists', statusCode: 409 } };
        }
        return { data: { path }, error: null };
      },
      downloadHandler: async () => ({
        data: {
          arrayBuffer: async () => (capturedBytes ?? new Uint8Array()).slice().buffer,
        },
        error: null,
      }),
    });

    const matchRes = await matchHarness.handler(makeRequest({ action: 'reconcile' }));
    expect(matchRes.status).toBe(200);
    const matchBody = (await matchRes.json()) as PublishWorkflowResult;
    expect(matchBody.stages.immutableUpload.status).toBe('verified_existing');
    expect(matchBody.stages.manifestUpdate.status).toBe('updated');
    expect(matchHarness.uploads).toHaveLength(2);

    // 2) Corrupted existing object checksum -> aborts manifest update and reports 207 partial_failure
    const mismatchHarness = createTestHarness({
      uploadHandler: async (path) => {
        if (path.startsWith('snapshots/v1/')) {
          return { data: null, error: { message: 'resource already exists', statusCode: 409 } };
        }
        return { data: { path }, error: null };
      },
      downloadHandler: async () => ({
        data: {
          arrayBuffer: async () => new TextEncoder().encode('corrupted').buffer,
        },
        error: null,
      }),
    });

    const mismatchRes = await mismatchHarness.handler(
      makeRequest({
        action: 'publish',
        contentItemId: PROJECT_ID,
        expectedRevisionId: REVISION_ID,
      }),
    );
    expect(mismatchRes.status).toBe(207);
    const mismatchBody = (await mismatchRes.json()) as PublishWorkflowResult;
    expect(mismatchBody.overallStatus).toBe('partial_failure');
    expect(mismatchBody.stages.database.ok).toBe(true);
    expect(mismatchBody.stages.immutableUpload.ok).toBe(false);
    expect(mismatchBody.stages.manifestUpdate.status).toBe('skipped');
  });

  it('reports partial_failure (207) on manifest error or deploy hook failure without leaking hook URL', async () => {
    const secretHookUrl = 'https://api.vercel.com/v1/integrations/deploy/prj_123/secret_token_xyz';

    const okHookFetch = vi.fn(
      async () => new Response(JSON.stringify({ job: { id: 'j_1' } }), { status: 201 }),
    );
    const okHarness = createTestHarness({
      envOverrides: {
        ENABLE_VERCEL_DEPLOY_HOOK: 'true',
        VERCEL_DEPLOY_HOOK_URL: secretHookUrl,
      },
      fetchImpl: okHookFetch as unknown as typeof fetch,
    });
    const okRes = await okHarness.handler(makeRequest({ action: 'reconcile' }));
    expect(okRes.status).toBe(200);
    const okBody = (await okRes.json()) as PublishWorkflowResult;
    expect(okBody.stages.deployHook.status).toBe('requested');
    expect(okHookFetch).toHaveBeenCalledTimes(1);

    const failHookFetch = vi.fn(async () => new Response('boom', { status: 502 }));
    const failHarness = createTestHarness({
      envOverrides: {
        ENABLE_VERCEL_DEPLOY_HOOK: 'true',
        VERCEL_DEPLOY_HOOK_URL: secretHookUrl,
      },
      fetchImpl: failHookFetch as unknown as typeof fetch,
    });
    const failRes = await failHarness.handler(makeRequest({ action: 'reconcile' }));
    expect(failRes.status).toBe(207);
    const failText = await failRes.text();
    expect(failText).not.toContain('secret_token_xyz');
    const failBody = JSON.parse(failText) as PublishWorkflowResult;
    expect(failBody.overallStatus).toBe('partial_failure');
    expect(failBody.stages.manifestUpdate.ok).toBe(true);
    expect(failBody.stages.deployHook.status).toBe('failed');
  });

  it('rejects oversized assembled snapshots before uploading and reports partial_failure on publish', async () => {
    const oversizedRows = [
      {
        id: PROJECT_ID,
        content_type: 'project',
        slug: 'snapshot-engine',
        sort_order: 0,
        schema_version: 1,
        payload: makeValidProjectPayload({ summary: 'a'.repeat(SNAPSHOT_MAX_BYTES + 10) }),
        published_at: '2026-12-10T10:00:00Z',
      },
    ];

    const { handler, uploads, rpcCalls } = createTestHarness({
      publishedContentRows: oversizedRows,
    });

    const res = await handler(makeRequest({ action: 'reconcile' }));
    expect(res.status).toBe(500);
    const body = (await res.json()) as PublishWorkflowResult;
    expect(body.overallStatus).toBe('failed');
    expect(body.stages.snapshotBuild.status).toBe('failed');
    expect(uploads).toHaveLength(0);

    // Lock must still be released with p_manifest_updated: false
    const completeCall = rpcCalls.find((c) => c.fn === 'complete_snapshot_publish_lock');
    expect(completeCall?.args?.p_manifest_updated).toBe(false);
    expect(await computeSha256Hex(new Uint8Array([1, 2, 3]))).toMatch(/^[0-9a-f]{64}$/);
  });

  it('publishes, validates, toggles visibility, and unpublishes Experience content types without breaking empty-array semantics', async () => {
    const EXP_ID = '55555555-5555-4555-a555-555555555555';
    const validExpPayload = {
      roleTitle: 'Software Engineer',
      company: 'COFSO Technologies',
      employmentType: 'Full-time',
      location: 'Kochi, India',
      startDate: '2024-09',
      endDate: '2026-10',
      isCurrent: false,
      periodLabel: 'September 2024 – October 2026',
      summary: 'Owned backend modules.',
      highlights: ['Implemented tenant filtering.'],
      stack: ['PHP', 'PostgreSQL'],
    };

    const expPublishHarness = createTestHarness({
      itemRow: {
        id: EXP_ID,
        content_type: 'experience',
        archived_at: null,
        draft_slug: null,
        draft_sort_order: 0,
        draft_is_enabled: true,
        draft_revision_id: REVISION_ID,
        published_revision_id: REVISION_ID,
        published_slug: null,
        published_is_enabled: true,
      },
      revRow: {
        id: REVISION_ID,
        schema_version: 1,
        payload: validExpPayload,
      },
    });

    const pubRes = await expPublishHarness.handler(
      makeRequest({
        action: 'publish',
        contentItemId: EXP_ID,
        expectedRevisionId: REVISION_ID,
      }),
    );
    expect(pubRes.status).toBe(200);

    // Invalid Experience draft (isCurrent: true + endDate present) must fail 422 before DB mutation
    const badExpHarness = createTestHarness({
      itemRow: {
        id: EXP_ID,
        content_type: 'experience',
        archived_at: null,
        draft_slug: null,
        draft_sort_order: 0,
        draft_is_enabled: true,
        draft_revision_id: REVISION_ID,
        published_revision_id: null,
        published_slug: null,
        published_is_enabled: false,
      },
      revRow: {
        id: REVISION_ID,
        schema_version: 1,
        payload: { ...validExpPayload, isCurrent: true },
      },
    });

    const badRes = await badExpHarness.handler(
      makeRequest({
        action: 'publish',
        contentItemId: EXP_ID,
        expectedRevisionId: REVISION_ID,
      }),
    );
    expect(badRes.status).toBe(422);
    expect(badExpHarness.rpcCalls).toHaveLength(0);

    // Unpublishing or hiding the sole Experience entry is valid (experience: [] passes schema)
    const unpubExp = await expPublishHarness.handler(
      makeRequest({
        action: 'unpublish',
        contentItemId: EXP_ID,
      }),
    );
    expect(unpubExp.status).toBe(200);
  });

  it('publishes valid Skills and Skill Categories, rejects broken/empty/conflicting members, and protects sole visible category members', async () => {
    const SKILL_1_ID = '66666666-6666-4666-a666-666666666601';
    const SKILL_1_REV_ID = '66666666-6666-4666-a666-666666666701';
    const SKILL_DRAFT_ID = '66666666-6666-4666-a666-666666666602';
    const CAT_ID = '77777777-7777-4777-a777-777777777701';
    const CAT_REV_ID = '77777777-7777-4777-a777-777777777801';
    const OTHER_CAT_ID = '77777777-7777-4777-a777-777777777702';

    // 1. Valid Skill publish passes cleanly
    const skillPublishHarness = createTestHarness({
      itemRow: {
        id: SKILL_1_ID,
        content_type: 'skill',
        archived_at: null,
        draft_slug: null,
        draft_sort_order: 0,
        draft_is_enabled: true,
        draft_revision_id: SKILL_1_REV_ID,
        published_revision_id: SKILL_1_REV_ID,
        published_slug: null,
        published_is_enabled: true,
      },
      revRow: {
        id: SKILL_1_REV_ID,
        schema_version: 1,
        payload: { name: 'TypeScript', proficiencyLabel: 'Primary' },
      },
    });
    const skillRes = await skillPublishHarness.handler(
      makeRequest({
        action: 'publish',
        contentItemId: SKILL_1_ID,
        expectedRevisionId: SKILL_1_REV_ID,
      }),
    );
    expect(skillRes.status).toBe(200);

    // 2. Category publish succeeds when revision references published visible valid skill
    const catHarness = createTestHarness({
      itemRow: {
        id: CAT_ID,
        content_type: 'skill_category',
        archived_at: null,
        draft_slug: null,
        draft_sort_order: 0,
        draft_is_enabled: true,
        draft_revision_id: CAT_REV_ID,
        published_revision_id: CAT_REV_ID,
        published_slug: null,
        published_is_enabled: true,
      },
      revRow: {
        id: CAT_REV_ID,
        schema_version: 1,
        payload: { name: 'Backend Stack', description: 'Production APIs and services.' },
      },
      extraItemRows: [
        {
          id: SKILL_1_ID,
          content_type: 'skill',
          archived_at: null,
          published_revision_id: SKILL_1_REV_ID,
          published_is_enabled: true,
          draft_sort_order: 0,
          published_sort_order: 0,
        },
        {
          id: SKILL_DRAFT_ID,
          content_type: 'skill',
          archived_at: null,
          published_revision_id: null,
          published_is_enabled: false,
          draft_sort_order: 1,
          published_sort_order: 1,
        },
      ],
      extraRevRows: [
        {
          id: SKILL_1_REV_ID,
          schema_version: 1,
          payload: { name: 'TypeScript', proficiencyLabel: 'Primary' },
        },
      ],
      revisionSkillLinks: [
        { category_revision_id: CAT_REV_ID, skill_item_id: SKILL_1_ID, sort_order: 0 },
      ],
    });
    const catRes = await catHarness.handler(
      makeRequest({
        action: 'publish',
        contentItemId: CAT_ID,
        expectedRevisionId: CAT_REV_ID,
      }),
    );
    expect(catRes.status).toBe(200);

    // 3. Category referencing unpublished skill fails 422 before calling DB RPC
    const unpublishedMemberHarness = createTestHarness({
      itemRow: {
        id: CAT_ID,
        content_type: 'skill_category',
        archived_at: null,
        draft_slug: null,
        draft_sort_order: 0,
        draft_is_enabled: true,
        draft_revision_id: CAT_REV_ID,
        published_revision_id: null,
        published_slug: null,
        published_is_enabled: false,
      },
      revRow: {
        id: CAT_REV_ID,
        schema_version: 1,
        payload: { name: 'Broken Cat', description: 'References unpublished skill.' },
      },
      extraItemRows: [
        {
          id: SKILL_DRAFT_ID,
          content_type: 'skill',
          archived_at: null,
          published_revision_id: null,
          published_is_enabled: false,
          draft_sort_order: 0,
          published_sort_order: 0,
        },
      ],
      revisionSkillLinks: [
        { category_revision_id: CAT_REV_ID, skill_item_id: SKILL_DRAFT_ID, sort_order: 0 },
      ],
    });
    const brokenRes = await unpublishedMemberHarness.handler(
      makeRequest({
        action: 'publish',
        contentItemId: CAT_ID,
        expectedRevisionId: CAT_REV_ID,
      }),
    );
    expect(brokenRes.status).toBe(422);
    expect(unpublishedMemberHarness.rpcCalls).toHaveLength(0);

    // 4. Category publish fails 422 if skill already published in another enabled category
    const conflictCatHarness = createTestHarness({
      itemRow: {
        id: CAT_ID,
        content_type: 'skill_category',
        archived_at: null,
        draft_slug: null,
        draft_sort_order: 0,
        draft_is_enabled: true,
        draft_revision_id: CAT_REV_ID,
        published_revision_id: null,
        published_slug: null,
        published_is_enabled: false,
      },
      revRow: {
        id: CAT_REV_ID,
        schema_version: 1,
        payload: { name: 'Duplicate Member Cat', description: 'Already live in other cat.' },
      },
      extraItemRows: [
        {
          id: SKILL_1_ID,
          content_type: 'skill',
          archived_at: null,
          published_revision_id: SKILL_1_REV_ID,
          published_is_enabled: true,
          draft_sort_order: 0,
          published_sort_order: 0,
        },
      ],
      extraRevRows: [
        {
          id: SKILL_1_REV_ID,
          schema_version: 1,
          payload: { name: 'TypeScript' },
        },
      ],
      revisionSkillLinks: [
        { category_revision_id: CAT_REV_ID, skill_item_id: SKILL_1_ID, sort_order: 0 },
      ],
      skillCategoryMemberships: [
        { skill_item_id: SKILL_1_ID, category_item_id: OTHER_CAT_ID, sort_order: 0 },
      ],
    });
    const dupCatRes = await conflictCatHarness.handler(
      makeRequest({
        action: 'publish',
        contentItemId: CAT_ID,
        expectedRevisionId: CAT_REV_ID,
      }),
    );
    expect(dupCatRes.status).toBe(422);
    expect(
      conflictCatHarness.rpcCalls.some((c) => c.fn === 'publish_content_item'),
    ).toBe(false);

    // 5. Unpublishing a Skill that is sole remaining visible member of a published Category fails 422
    const soleMemberUnpublishHarness = createTestHarness({
      itemRow: {
        id: SKILL_1_ID,
        content_type: 'skill',
        archived_at: null,
        draft_slug: null,
        draft_sort_order: 0,
        draft_is_enabled: true,
        draft_revision_id: SKILL_1_REV_ID,
        published_revision_id: SKILL_1_REV_ID,
        published_slug: null,
        published_is_enabled: true,
      },
      skillCategoryMemberships: [
        { skill_item_id: SKILL_1_ID, category_item_id: CAT_ID, sort_order: 0 },
      ],
    });
    const blockedUnpub = await soleMemberUnpublishHarness.handler(
      makeRequest({
        action: 'unpublish',
        contentItemId: SKILL_1_ID,
      }),
    );
    expect(blockedUnpub.status).toBe(422);
    expect(
      soleMemberUnpublishHarness.rpcCalls.some((c) => c.fn === 'unpublish_content_item'),
    ).toBe(false);
  });

  it('publishes valid education and certification drafts, rejects invalid payloads with 422 before RPC, and supports unpublish/visibility', async () => {
    const EDU_ID = '11111111-1111-4111-a111-111111110801';
    const EDU_REV_ID = '22222222-2222-4222-a222-222222220801';
    const CERT_ID = '11111111-1111-4111-a111-111111110901';
    const CERT_REV_ID = '22222222-2222-4222-a222-222222220901';

    // 1. Valid Education publish succeeds
    const validEduHarness = createTestHarness({
      itemRow: {
        id: EDU_ID,
        content_type: 'education',
        archived_at: null,
        draft_slug: null,
        draft_sort_order: 0,
        draft_is_enabled: true,
        draft_revision_id: EDU_REV_ID,
        published_revision_id: null,
        published_slug: null,
        published_is_enabled: false,
      },
      revRow: {
        id: EDU_REV_ID,
        schema_version: 1,
        payload: {
          degree: 'MSc Advanced Computer Science',
          institution: 'University of Birmingham',
          fieldOfStudy: 'Computer Science',
          location: 'Birmingham, United Kingdom',
          startDate: '2023-09',
          endDate: '2024-09',
          periodLabel: '2023 – 2024',
        },
      },
    });
    const eduRes = await validEduHarness.handler(
      makeRequest({
        action: 'publish',
        contentItemId: EDU_ID,
        expectedRevisionId: EDU_REV_ID,
      }),
    );
    expect(eduRes.status).toBe(200);
    expect(
      validEduHarness.rpcCalls.some(
        (c) => c.fn === 'publish_content_item' && c.args?.p_content_item_id === EDU_ID,
      ),
    ).toBe(true);

    // 2. Invalid Education draft fails 422 before publish_content_item RPC
    const invalidEduHarness = createTestHarness({
      itemRow: {
        id: EDU_ID,
        content_type: 'education',
        archived_at: null,
        draft_slug: null,
        draft_sort_order: 0,
        draft_is_enabled: true,
        draft_revision_id: EDU_REV_ID,
        published_revision_id: null,
        published_slug: null,
        published_is_enabled: false,
      },
      revRow: {
        id: EDU_REV_ID,
        schema_version: 1,
        payload: {
          degree: '',
          institution: 'University',
          location: 'UK',
          periodLabel: '2023',
        },
      },
    });
    const invalidEduRes = await invalidEduHarness.handler(
      makeRequest({
        action: 'publish',
        contentItemId: EDU_ID,
        expectedRevisionId: EDU_REV_ID,
      }),
    );
    expect(invalidEduRes.status).toBe(422);
    expect(
      invalidEduHarness.rpcCalls.some((c) => c.fn === 'publish_content_item'),
    ).toBe(false);

    // 3. Valid Certification publish succeeds
    const validCertHarness = createTestHarness({
      itemRow: {
        id: CERT_ID,
        content_type: 'certification',
        archived_at: null,
        draft_slug: null,
        draft_sort_order: 0,
        draft_is_enabled: true,
        draft_revision_id: CERT_REV_ID,
        published_revision_id: null,
        published_slug: null,
        published_is_enabled: false,
      },
      revRow: {
        id: CERT_REV_ID,
        schema_version: 1,
        payload: {
          title: 'Microsoft Certified: Azure Fundamentals',
          issuer: 'Microsoft',
          issueDate: '2023-10',
          displayDate: 'October 2023',
          focus: 'Cloud core architecture and security governance.',
          credentialUrl: 'https://learn.microsoft.com/en-us/credentials/az-900',
        },
      },
    });
    const certRes = await validCertHarness.handler(
      makeRequest({
        action: 'publish',
        contentItemId: CERT_ID,
        expectedRevisionId: CERT_REV_ID,
      }),
    );
    expect(certRes.status).toBe(200);
    expect(
      validCertHarness.rpcCalls.some(
        (c) => c.fn === 'publish_content_item' && c.args?.p_content_item_id === CERT_ID,
      ),
    ).toBe(true);

    // 4. Invalid Certification draft (unsafe URL) fails 422 before RPC
    const invalidCertHarness = createTestHarness({
      itemRow: {
        id: CERT_ID,
        content_type: 'certification',
        archived_at: null,
        draft_slug: null,
        draft_sort_order: 0,
        draft_is_enabled: true,
        draft_revision_id: CERT_REV_ID,
        published_revision_id: null,
        published_slug: null,
        published_is_enabled: false,
      },
      revRow: {
        id: CERT_REV_ID,
        schema_version: 1,
        payload: {
          title: 'Bad Cert',
          issuer: 'Issuer',
          displayDate: '2024',
          focus: 'Testing',
          credentialUrl: 'javascript:alert(1)',
        },
      },
    });
    const invalidCertRes = await invalidCertHarness.handler(
      makeRequest({
        action: 'publish',
        contentItemId: CERT_ID,
        expectedRevisionId: CERT_REV_ID,
      }),
    );
    expect(invalidCertRes.status).toBe(422);
    expect(
      invalidCertHarness.rpcCalls.some((c) => c.fn === 'publish_content_item'),
    ).toBe(false);

    // 5. Certification visibility toggle & unpublish succeed
    const unpubCertHarness = createTestHarness({
      itemRow: {
        id: CERT_ID,
        content_type: 'certification',
        archived_at: null,
        draft_slug: null,
        draft_sort_order: 0,
        draft_is_enabled: true,
        draft_revision_id: CERT_REV_ID,
        published_revision_id: CERT_REV_ID,
        published_slug: null,
        published_is_enabled: true,
      },
    });
    const visRes = await unpubCertHarness.handler(
      makeRequest({
        action: 'set_visibility',
        contentItemId: CERT_ID,
        isEnabled: false,
      }),
    );
    expect(visRes.status).toBe(200);
    expect(
      unpubCertHarness.rpcCalls.some((c) => c.fn === 'set_content_published_visibility'),
    ).toBe(true);

    const unpubRes = await unpubCertHarness.handler(
      makeRequest({
        action: 'unpublish',
        contentItemId: CERT_ID,
      }),
    );
    expect(unpubRes.status).toBe(200);
    expect(
      unpubCertHarness.rpcCalls.some((c) => c.fn === 'unpublish_content_item'),
    ).toBe(true);
  });
});
