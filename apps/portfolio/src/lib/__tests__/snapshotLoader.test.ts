// @vitest-environment node
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { build as viteBuild } from 'vite';
import { describe, expect, it } from 'vitest';
import {
  buildSnapshotManifest,
  computeSha256Hex,
  LATEST_MANIFEST_OBJECT_PATH,
  serializePublishedSnapshot,
  SNAPSHOT_BUCKET_ID,
  SNAPSHOT_MAX_BYTES,
  type PublishedPortfolioData,
} from '@shaijo-portfolio/content-schema';
import {
  createPublishPortfolioHandler,
  type CreateSupabaseClientFn,
  type PublishWorkflowResult,
  type SupabaseClientLike,
} from '../../../../../supabase/functions/publish-portfolio/handler.ts';
import { mockPortfolioData } from '../../data/mockPortfolio';
import {
  buildSnapshotArtifactReport,
  fetchPublishedSnapshotForBuild,
  resolvePortfolioSourceMode,
  resolveSnapshotBaseUrl,
} from '../snapshotLoader';

async function withSnapshotHttpServer(
  handlerFn: (
    req: http.IncomingMessage,
    res: http.ServerResponse,
  ) => void | Promise<void>,
  run: (baseUrl: string) => Promise<void>,
): Promise<void> {
  const server = http.createServer((req, res) => {
    Promise.resolve(handlerFn(req, res)).catch((err) => {
      res.statusCode = 500;
      res.end(err instanceof Error ? err.message : 'Server error');
    });
  });

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Expected TCP port address from test server');
  }

  try {
    await run(`http://127.0.0.1:${address.port}/storage/v1/object/public/${SNAPSHOT_BUCKET_ID}`);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
}

function buildRpcRowsFromPublishedData(
  portfolio: PublishedPortfolioData,
  overrides?: {
    draftOnlyProjectTitle?: string;
  },
) {
  const publishedAt = '2026-12-10T12:00:00Z';
  const rows: Array<Record<string, unknown>> = [
    {
      id: '00000000-0000-4000-8000-000000000001',
      content_type: 'profile',
      slug: null,
      sort_order: 0,
      schema_version: 1,
      payload: structuredClone(portfolio.profile),
      published_at: publishedAt,
    },
    {
      id: '00000000-0000-4000-8000-000000000002',
      content_type: 'site_settings',
      slug: null,
      sort_order: 0,
      schema_version: 1,
      payload: structuredClone(portfolio.siteSettings),
      published_at: publishedAt,
    },
    {
      id: '00000000-0000-4000-8000-000000000003',
      content_type: 'section_configuration',
      slug: null,
      sort_order: 0,
      schema_version: 1,
      payload: structuredClone(portfolio.sectionConfiguration),
      published_at: publishedAt,
    },
  ];

  const skillMemberships: Array<Record<string, unknown>> = [];

  for (const nav of portfolio.navigation) {
    const { id, sortOrder, ...rest } = nav;
    rows.push({
      id,
      content_type: 'navigation_item',
      slug: null,
      sort_order: sortOrder,
      schema_version: 1,
      payload: rest,
      published_at: publishedAt,
    });
  }

  for (const proj of portfolio.projects) {
    const { id, slug, sortOrder, ...rest } = proj;
    rows.push({
      id,
      content_type: 'project',
      slug,
      sort_order: sortOrder,
      schema_version: 1,
      payload: rest,
      published_at: publishedAt,
    });
  }

  if (overrides?.draftOnlyProjectTitle) {
    rows.push({
      id: '00000000-0000-4000-8000-000000000999',
      content_type: 'project',
      slug: 'private-secret-draft',
      sort_order: 99,
      schema_version: 1,
      payload: {
        ...structuredClone(portfolio.projects[0]),
        title: overrides.draftOnlyProjectTitle,
      },
      published_at: null, // draft only — must never leak into snapshot!
    });
  }

  for (const exp of portfolio.experience) {
    const { id, sortOrder, ...rest } = exp;
    rows.push({
      id,
      content_type: 'experience',
      slug: null,
      sort_order: sortOrder,
      schema_version: 1,
      payload: rest,
      published_at: publishedAt,
    });
  }

  for (const cat of portfolio.skillCategories) {
    const { id, sortOrder, skills, ...rest } = cat;
    rows.push({
      id,
      content_type: 'skill_category',
      slug: null,
      sort_order: sortOrder,
      schema_version: 1,
      payload: rest,
      published_at: publishedAt,
    });
    for (const skill of skills) {
      const { id: skillId, sortOrder: skillSortOrder, ...skillRest } = skill;
      rows.push({
        id: skillId,
        content_type: 'skill',
        slug: null,
        sort_order: skillSortOrder,
        schema_version: 1,
        payload: skillRest,
        published_at: publishedAt,
      });
      skillMemberships.push({
        skill_item_id: skillId,
        category_item_id: id,
        sort_order: skillSortOrder,
      });
    }
  }

  for (const edu of portfolio.education) {
    const { id, sortOrder, ...rest } = edu;
    rows.push({
      id,
      content_type: 'education',
      slug: null,
      sort_order: sortOrder,
      schema_version: 1,
      payload: rest,
      published_at: publishedAt,
    });
  }

  for (const cert of portfolio.certifications) {
    const { id, sortOrder, ...rest } = cert;
    rows.push({
      id,
      content_type: 'certification',
      slug: null,
      sort_order: sortOrder,
      schema_version: 1,
      payload: rest,
      published_at: publishedAt,
    });
  }

  for (const social of portfolio.socialLinks) {
    const { id, sortOrder, ...rest } = social;
    rows.push({
      id,
      content_type: 'social_link',
      slug: null,
      sort_order: sortOrder,
      schema_version: 1,
      payload: rest,
      published_at: publishedAt,
    });
  }

  for (const contact of portfolio.contactLinks) {
    const { id, sortOrder, ...rest } = contact;
    rows.push({
      id,
      content_type: 'contact_link',
      slug: null,
      sort_order: sortOrder,
      schema_version: 1,
      payload: rest,
      published_at: publishedAt,
    });
  }

  const slugRedirects = (portfolio.slugRedirects ?? []).map((r) => {
    const targetProject = portfolio.projects.find((p) => p.slug === r.newSlug);
    return {
      content_item_id: targetProject?.id ?? portfolio.projects[0].id,
      content_type: 'project',
      old_slug: r.oldSlug,
      new_slug: r.newSlug,
    };
  });

  return { rows, skillMemberships, slugRedirects };
}

describe('snapshotLoader fail-closed contracts & M7.5-to-M7.6 integration', () => {
  it('enforces strict environment rules and rejects dev fixtures during production builds', () => {
    expect(() => resolveSnapshotBaseUrl({})).toThrow(/not configured/i);
    expect(() =>
      resolveSnapshotBaseUrl({
        PORTFOLIO_SNAPSHOT_BASE_URL: 'https://proj.supabase.co/storage/v1/object/public/portfolio-snapshots/',
      }),
    ).not.toThrow();

    expect(
      resolveSnapshotBaseUrl({ SUPABASE_URL: 'https://proj.supabase.co/' }),
    ).toBe('https://proj.supabase.co/storage/v1/object/public/portfolio-snapshots');

    expect(() =>
      resolveSnapshotBaseUrl({ SUPABASE_URL: 'http://remote.example.com' }),
    ).toThrow(/https:/i);

    expect(() =>
      resolvePortfolioSourceMode({
        command: 'build',
        env: { PORTFOLIO_USE_DEV_FIXTURE: 'true', SUPABASE_URL: 'http://127.0.0.1:54321' },
      }),
    ).toThrow(/strictly forbidden/i);

    expect(() =>
      resolvePortfolioSourceMode({
        command: 'build',
        env: {},
      }),
    ).toThrow(/not configured/i);

    expect(
      resolvePortfolioSourceMode({
        command: 'serve',
        env: { PORTFOLIO_USE_DEV_FIXTURE: 'true' },
      }),
    ).toEqual({ mode: 'dev-fixture' });

    // Even in serve mode without explicit PORTFOLIO_USE_DEV_FIXTURE=true, missing config fails closed.
    expect(() =>
      resolvePortfolioSourceMode({
        command: 'serve',
        env: {},
      }),
    ).toThrow(/not configured/i);
  });

  it('fails closed on missing manifest, invalid manifest, missing snapshot, hash mismatch, wrong schema version, and incomplete content', async () => {
    const serialized = await serializePublishedSnapshot(mockPortfolioData);
    const validManifest = buildSnapshotManifest({
      generation: 3,
      snapshotPath: serialized.snapshotPath,
      sha256: serialized.sha256,
      byteSize: serialized.byteSize,
      projectCount: serialized.data.projects.length,
    });

    // 1) Missing manifest (404)
    await withSnapshotHttpServer(
      (_req, res) => {
        res.statusCode = 404;
        res.end('Not found');
      },
      async (baseUrl) => {
        await expect(fetchPublishedSnapshotForBuild({ baseUrl })).rejects.toThrow(/HTTP 404/);
      },
    );

    // 2) Invalid manifest JSON
    await withSnapshotHttpServer(
      (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.end('{invalid-json');
      },
      async (baseUrl) => {
        await expect(fetchPublishedSnapshotForBuild({ baseUrl })).rejects.toThrow(/not valid JSON/);
      },
    );

    // 3) Unsupported manifest schemaVersion
    await withSnapshotHttpServer(
      (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ ...validManifest, schemaVersion: 99 }));
      },
      async (baseUrl) => {
        await expect(fetchPublishedSnapshotForBuild({ baseUrl })).rejects.toThrow(/schemaVersion/);
      },
    );

    // 4) Missing snapshot binary referenced by manifest
    await withSnapshotHttpServer(
      (req, res) => {
        if (req.url?.endsWith('/manifests/latest.json')) {
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(validManifest));
          return;
        }
        res.statusCode = 404;
        res.end('Missing snapshot object');
      },
      async (baseUrl) => {
        await expect(fetchPublishedSnapshotForBuild({ baseUrl })).rejects.toThrow(/HTTP 404/);
      },
    );

    // 5) Hash mismatch on tampered snapshot bytes (even with matching byte length)
    const tamperedBytes = new Uint8Array(serialized.utf8Bytes);
    tamperedBytes[tamperedBytes.length - 3] =
      tamperedBytes[tamperedBytes.length - 3] === 32 ? 97 : 32;
    await withSnapshotHttpServer(
      (req, res) => {
        if (req.url?.endsWith('/manifests/latest.json')) {
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(validManifest));
          return;
        }
        res.setHeader('Content-Type', 'application/json');
        res.end(Buffer.from(tamperedBytes));
      },
      async (baseUrl) => {
        await expect(fetchPublishedSnapshotForBuild({ baseUrl })).rejects.toThrow(/SHA-256 mismatch/);
      },
    );

    // 6) Incomplete/invalid snapshot content even if signed with matching SHA-256
    const incompleteData = {
      ...structuredClone(mockPortfolioData),
      projects: [],
    };
    const badJsonBytes = new TextEncoder().encode(JSON.stringify(incompleteData));
    const badSha = await computeSha256Hex(badJsonBytes);
    const matchingBadManifest = {
      ...validManifest,
      sha256: badSha,
      snapshotPath: `snapshots/v1/portfolio-${badSha}.json`,
      byteSize: badJsonBytes.byteLength,
      projectCount: 1,
    };
    await withSnapshotHttpServer(
      (req, res) => {
        if (req.url?.endsWith('/manifests/latest.json')) {
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(matchingBadManifest));
          return;
        }
        res.setHeader('Content-Type', 'application/json');
        res.end(Buffer.from(badJsonBytes));
      },
      async (baseUrl) => {
        await expect(fetchPublishedSnapshotForBuild({ baseUrl })).rejects.toThrow(/projects/i);
      },
    );

    // 7) Oversized byte payload check
    const oversizedPayload = 'x'.repeat(SNAPSHOT_MAX_BYTES + 10);
    await withSnapshotHttpServer(
      (req, res) => {
        if (req.url?.endsWith('/manifests/latest.json')) {
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(validManifest));
          return;
        }
        res.end(oversizedPayload);
      },
      async (baseUrl) => {
        await expect(fetchPublishedSnapshotForBuild({ baseUrl })).rejects.toThrow(/byte/i);
      },
    );
  });

  it(
    'executes M7.5 publish-portfolio -> Storage -> static Vite build cleanly without runtime Supabase SDK or drafts',
    async () => {
      const storageObjects = new Map<string, Uint8Array>();
      const ownerId = '00000000-0000-4000-a000-000000000001';
      const targetProjectId = '11111111-1111-4111-a111-111111111111';
      const draftRevisionId = '22222222-2222-4222-a222-222222222222';
      const lockToken = '44444444-4444-4444-a444-444444444444';

      const publishedData: PublishedPortfolioData = structuredClone(mockPortfolioData);
      publishedData.projects[0] = {
        ...publishedData.projects[0],
        id: targetProjectId,
        title: 'SimplifyThem Snapshot Edition',
      };
      publishedData.slugRedirects = [
        { oldSlug: 'legacy-simplifythem', newSlug: 'simplifythem' },
      ];

      const { rows, skillMemberships, slugRedirects } = buildRpcRowsFromPublishedData(
        publishedData,
        { draftOnlyProjectTitle: 'CONFIDENTIAL_UNPUBLISHED_DRAFT_DO_NOT_SHIP' },
      );

      let snapshotGeneration = 0;

      const createClient: CreateSupabaseClientFn = () => {
        const client: SupabaseClientLike = {
          auth: {
            getUser: async () => ({ data: { user: { id: ownerId } }, error: null }),
          },
          from: (table: string) => {
            const builder = {
              select: () => builder,
              eq: () => builder,
              maybeSingle: async () => {
                if (table === 'portfolio_admins') {
                  return { data: { user_id: ownerId }, error: null };
                }
                if (table === 'content_items') {
                  return {
                    data: {
                      id: targetProjectId,
                      content_type: 'project',
                      archived_at: null,
                      draft_slug: 'simplifythem',
                      draft_sort_order: 0,
                      draft_is_enabled: true,
                      draft_revision_id: draftRevisionId,
                      published_revision_id: draftRevisionId,
                      published_slug: 'simplifythem',
                      published_is_enabled: true,
                    },
                    error: null,
                  };
                }
                if (table === 'content_revisions') {
                  const { id: _id, slug: _slug, sortOrder: _sortOrder, ...payload } =
                    publishedData.projects[0];
                  return {
                    data: {
                      id: draftRevisionId,
                      schema_version: 1,
                      payload,
                    },
                    error: null,
                  };
                }
                return { data: null, error: null };
              },
            };
            return builder;
          },
          rpc: async (fn: string) => {
            if (fn === 'publish_content_item') {
              const target = rows.find((r) => r.id === targetProjectId);
              if (target) {
                target.published_at = '2026-12-10T12:00:00Z';
              }
              return { data: null, error: null };
            }
            if (fn === 'set_content_published_visibility') {
              // Simulate DB hiding the second project (`verso`) when called
              const idx = rows.findIndex(
                (r) => r.content_type === 'project' && r.slug === 'verso',
              );
              if (idx !== -1) {
                rows.splice(idx, 1);
              }
              return { data: null, error: null };
            }
            if (fn === 'unpublish_content_item') {
              const idx = rows.findIndex(
                (r) => r.content_type === 'project' && r.slug === 'ezquela',
              );
              if (idx !== -1) {
                rows.splice(idx, 1);
              }
              return { data: null, error: null };
            }
            if (fn === 'acquire_snapshot_publish_lock') {
              snapshotGeneration += 1;
              return {
                data: [{ lock_token: lockToken, snapshot_generation: snapshotGeneration }],
                error: null,
              };
            }
            if (fn === 'complete_snapshot_publish_lock') {
              return { data: [{ snapshot_generation: snapshotGeneration }], error: null };
            }
            if (fn === 'get_published_content') {
              return { data: rows, error: null };
            }
            if (fn === 'get_published_project_skills') {
              return { data: [], error: null };
            }
            if (fn === 'get_published_skill_category_memberships') {
              return { data: skillMemberships, error: null };
            }
            if (fn === 'get_published_content_media') {
              return { data: [], error: null };
            }
            if (fn === 'get_published_slug_redirects') {
              return { data: slugRedirects, error: null };
            }
            return { data: null, error: { message: `Unhandled RPC ${fn}` } };
          },
          storage: {
            from: (bucketId: string) => {
              expect(bucketId).toBe(SNAPSHOT_BUCKET_ID);
              return {
                upload: async (objectPath, fileBody, fileOptions) => {
                  if (fileOptions.upsert === false && storageObjects.has(objectPath)) {
                    return {
                      data: null,
                      error: { message: 'resource already exists', statusCode: 409 },
                    };
                  }
                  storageObjects.set(objectPath, new Uint8Array(fileBody));
                  return { data: { path: objectPath }, error: null };
                },
                download: async (objectPath) => {
                  const found = storageObjects.get(objectPath);
                  if (!found) {
                    return { data: null, error: { message: 'Not found', statusCode: 404 } };
                  }
                  return {
                    data: { arrayBuffer: async () => found.slice().buffer },
                    error: null,
                  };
                },
              };
            },
          },
        };
        return client;
      };

      const handler = createPublishPortfolioHandler({
        createSupabaseClient: createClient,
        getEnv: (name) => {
          const map: Record<string, string | undefined> = {
            SUPABASE_URL: 'https://example.supabase.co',
            SUPABASE_ANON_KEY: 'anon-key',
            SUPABASE_SERVICE_ROLE_KEY: 'service-role-secret-for-test-only',
            CMS_ALLOWED_ORIGINS: 'http://localhost:5174',
          };
          return map[name];
        },
        now: () => new Date('2026-12-10T15:00:00Z'),
      });

      const publishRes = await handler(
        new Request('http://127.0.0.1:54321/functions/v1/publish-portfolio', {
          method: 'POST',
          headers: {
            Origin: 'http://localhost:5174',
            Authorization: 'Bearer test-owner-jwt',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            action: 'publish',
            contentItemId: targetProjectId,
            expectedRevisionId: draftRevisionId,
          }),
        }),
      );

      expect(publishRes.status).toBe(200);
      const publishBody = (await publishRes.json()) as PublishWorkflowResult;
      expect(publishBody.overallStatus).toBe('complete');
      expect(storageObjects.has(LATEST_MANIFEST_OBJECT_PATH)).toBe(true);

      const prefix = `/storage/v1/object/public/${SNAPSHOT_BUCKET_ID}/`;
      await withSnapshotHttpServer(
        (req, res) => {
          const reqPath = (req.url ?? '').split('?')[0];
          if (!reqPath.startsWith(prefix)) {
            res.statusCode = 404;
            res.end('Not found');
            return;
          }
          const objectPath = reqPath.slice(prefix.length);
          const bytes = storageObjects.get(objectPath);
          if (!bytes) {
            res.statusCode = 404;
            res.end('Not found');
            return;
          }
          res.setHeader('Content-Type', 'application/json');
          res.end(Buffer.from(bytes));
        },
        async (baseUrl) => {
          const loaded = await fetchPublishedSnapshotForBuild({ baseUrl });
          expect(loaded.manifest.generation).toBe(1);
          expect(loaded.data.projects[0].title).toBe('SimplifyThem Snapshot Edition');
          expect(loaded.data.slugRedirects).toEqual([
            { oldSlug: 'legacy-simplifythem', newSlug: 'simplifythem' },
          ]);
          const jsonDump = JSON.stringify(loaded.data);
          expect(jsonDump).not.toContain('CONFIDENTIAL_UNPUBLISHED_DRAFT_DO_NOT_SHIP');

          const report = buildSnapshotArtifactReport(loaded);
          expect(report.containsDraftData).toBe(false);
          expect(report.redirectCount).toBe(1);
          expect(report.vercelRedirectRules).toEqual([
            {
              source: '/projects/legacy-simplifythem',
              destination: '/projects/simplifythem',
              permanent: true,
            },
          ]);

          // Execute real Vite static build against the ephemeral snapshot HTTP server
          const tempOutDir = await mkdtemp(path.join(os.tmpdir(), 'portfolio-m76-dist-'));
          const prevVitest = process.env.VITEST;
          const prevSnapshotBase = process.env.PORTFOLIO_SNAPSHOT_BASE_URL;
          const prevFixture = process.env.PORTFOLIO_USE_DEV_FIXTURE;

          try {
            delete process.env.VITEST;
            delete process.env.PORTFOLIO_USE_DEV_FIXTURE;
            process.env.PORTFOLIO_SNAPSHOT_BASE_URL = baseUrl;

            const appRoot = path.resolve(import.meta.dirname, '..', '..', '..');
            await viteBuild({
              root: appRoot,
              mode: 'production',
              logLevel: 'silent',
              build: {
                outDir: tempOutDir,
                emptyOutDir: true,
              },
            });

            const builtReportRaw = await readFile(
              path.join(tempOutDir, 'snapshot-build-report.json'),
              'utf8',
            );
            const builtReport = JSON.parse(builtReportRaw) as ReturnType<
              typeof buildSnapshotArtifactReport
            >;
            expect(builtReport.sha256).toBe(loaded.sha256);
            expect(builtReport.projectCount).toBe(publishedData.projects.length);
            expect(builtReport.containsDraftData).toBe(false);

            const assetFiles = await readdir(path.join(tempOutDir, 'assets'));
            const jsAssets = assetFiles.filter((f) => f.endsWith('.js'));
            expect(jsAssets.length).toBeGreaterThan(0);

            const bundleTexts = await Promise.all(
              jsAssets.map((f) => readFile(path.join(tempOutDir, 'assets', f), 'utf8')),
            );
            const combinedBundle = bundleTexts.join('\n');

            // Verify static snapshot content is baked in cleanly
            expect(combinedBundle).toContain('SimplifyThem Snapshot Edition');
            expect(combinedBundle).toContain('legacy-simplifythem');
            // Verify zero drafts, zero secrets, zero runtime Supabase SDK or Storage endpoint leaks
            expect(combinedBundle).not.toContain('CONFIDENTIAL_UNPUBLISHED_DRAFT_DO_NOT_SHIP');
            expect(combinedBundle).not.toContain('service_role');
            expect(combinedBundle).not.toContain('service-role-secret-for-test-only');
            expect(combinedBundle).not.toContain('VERCEL_DEPLOY_HOOK');
            expect(combinedBundle).not.toContain('@supabase/supabase-js');
            expect(combinedBundle).not.toContain('manifests/latest.json');
          } finally {
            if (prevVitest !== undefined) process.env.VITEST = prevVitest;
            else delete process.env.VITEST;
            if (prevSnapshotBase !== undefined) process.env.PORTFOLIO_SNAPSHOT_BASE_URL = prevSnapshotBase;
            else delete process.env.PORTFOLIO_SNAPSHOT_BASE_URL;
            if (prevFixture !== undefined) process.env.PORTFOLIO_USE_DEV_FIXTURE = prevFixture;
            else delete process.env.PORTFOLIO_USE_DEV_FIXTURE;

            await rm(tempOutDir, { recursive: true, force: true });
          }

          // Verify set_visibility(false) + unpublish + reconcile updates snapshot cleanly
          const secondProjectId = publishedData.projects.find((p) => p.slug === 'verso')?.id;
          const thirdProjectId = publishedData.projects.find((p) => p.slug === 'ezquela')?.id;
          expect(secondProjectId).toBeTruthy();
          expect(thirdProjectId).toBeTruthy();

          const visRes = await handler(
            new Request('http://127.0.0.1:54321/functions/v1/publish-portfolio', {
              method: 'POST',
              headers: {
                Origin: 'http://localhost:5174',
                Authorization: 'Bearer test-owner-jwt',
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                action: 'set_visibility',
                contentItemId: '00000000-0000-4000-8000-000000000014',
                isEnabled: false,
              }),
            }),
          );
          expect(visRes.status).toBe(200);

          const unpubRes = await handler(
            new Request('http://127.0.0.1:54321/functions/v1/publish-portfolio', {
              method: 'POST',
              headers: {
                Origin: 'http://localhost:5174',
                Authorization: 'Bearer test-owner-jwt',
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                action: 'unpublish',
                contentItemId: '00000000-0000-4000-8000-000000000015',
              }),
            }),
          );
          expect(unpubRes.status).toBe(200);

          const reconcileRes = await handler(
            new Request('http://127.0.0.1:54321/functions/v1/publish-portfolio', {
              method: 'POST',
              headers: {
                Origin: 'http://localhost:5174',
                Authorization: 'Bearer test-owner-jwt',
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({ action: 'reconcile' }),
            }),
          );
          expect(reconcileRes.status).toBe(200);

          const reconciled = await fetchPublishedSnapshotForBuild({ baseUrl });
          expect(reconciled.manifest.generation).toBe(4);
          expect(reconciled.data.projects.some((p) => p.slug === 'verso')).toBe(false);
          expect(reconciled.data.projects.some((p) => p.slug === 'ezquela')).toBe(false);
          expect(reconciled.data.projects).toHaveLength(publishedData.projects.length - 2);
        },
      );
    },
    30000,
  );

  it('fails closed during actual viteBuild when snapshot configuration is absent or dev-fixture flag is set', async () => {
    const appRoot = path.resolve(import.meta.dirname, '..', '..', '..');
    const prevVitest = process.env.VITEST;
    const prevBase = process.env.PORTFOLIO_SNAPSHOT_BASE_URL;
    const prevSupa = process.env.SUPABASE_URL;
    const prevFix = process.env.PORTFOLIO_USE_DEV_FIXTURE;
    const tempOutDir = await mkdtemp(path.join(os.tmpdir(), 'portfolio-m76-fail-'));

    try {
      delete process.env.VITEST;
      delete process.env.PORTFOLIO_SNAPSHOT_BASE_URL;
      delete process.env.SUPABASE_URL;
      delete process.env.PORTFOLIO_USE_DEV_FIXTURE;

      await expect(
        viteBuild({
          root: appRoot,
          mode: 'production',
          logLevel: 'silent',
          build: { outDir: tempOutDir, emptyOutDir: true },
        }),
      ).rejects.toThrow(/not configured/i);

      process.env.PORTFOLIO_USE_DEV_FIXTURE = 'true';
      process.env.PORTFOLIO_SNAPSHOT_BASE_URL = 'http://127.0.0.1:54321/storage/v1/object/public/portfolio-snapshots';

      await expect(
        viteBuild({
          root: appRoot,
          mode: 'production',
          logLevel: 'silent',
          build: { outDir: tempOutDir, emptyOutDir: true },
        }),
      ).rejects.toThrow(/strictly forbidden/i);
    } finally {
      if (prevVitest !== undefined) process.env.VITEST = prevVitest;
      else delete process.env.VITEST;
      if (prevBase !== undefined) process.env.PORTFOLIO_SNAPSHOT_BASE_URL = prevBase;
      else delete process.env.PORTFOLIO_SNAPSHOT_BASE_URL;
      if (prevSupa !== undefined) process.env.SUPABASE_URL = prevSupa;
      else delete process.env.SUPABASE_URL;
      if (prevFix !== undefined) process.env.PORTFOLIO_USE_DEV_FIXTURE = prevFix;
      else delete process.env.PORTFOLIO_USE_DEV_FIXTURE;

      await rm(tempOutDir, { recursive: true, force: true });
    }
  }, 20000);
});
