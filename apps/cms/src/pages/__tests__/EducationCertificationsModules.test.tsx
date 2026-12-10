// @vitest-environment jsdom
import '../../test/setupDom';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { App } from '../../App';
import type { PublishWorkflowResultPayload } from '../../lib/publishQueries';
import {
  createDeferred,
  createMockSupabaseHarness,
  makeSession,
  type MockFunctionInvokeResult,
  type MockRpcResult,
} from '../../test/mockSupabaseClient';

const OWNER_ID = '00000000-0000-4000-a000-000000000001';
const NON_OWNER_ID = '00000000-0000-4000-a000-000000000002';

const EDU_1_ID = '11111111-1111-4111-a111-111111111401';
const EDU_2_ID = '11111111-1111-4111-a111-111111111402';
const EDU_REV_1_ID = '22222222-2222-4222-a222-222222220401';
const EDU_REV_2_ID = '22222222-2222-4222-a222-222222220402';

const CERT_1_ID = '11111111-1111-4111-a111-111111111501';
const CERT_2_ID = '11111111-1111-4111-a111-111111111502';
const CERT_REV_1_ID = '22222222-2222-4222-a222-222222220501';
const CERT_REV_2_ID = '22222222-2222-4222-a222-222222220502';
const MEDIA_1_ID = '33333333-3333-4333-a333-333333330501';
const MEDIA_2_ID = '33333333-3333-4333-a333-333333330502';

function makePublishResult(
  contentItemId: string,
  overrides: Partial<PublishWorkflowResultPayload> = {},
): PublishWorkflowResultPayload {
  return {
    overallStatus: 'complete',
    action: 'publish',
    contentItemId,
    generation: 9,
    stages: {
      auth: { ok: true, detail: 'Owner verified.' },
      database: { ok: true, status: 'committed', detail: 'Committed.' },
      lock: {
        ok: true,
        status: 'acquired_and_released',
        generation: 9,
        detail: 'Released.',
      },
      snapshotBuild: {
        ok: true,
        status: 'built',
        byteSize: 19200,
        sha256: 'e'.repeat(64),
        projectCount: 6,
        detail: 'Built.',
      },
      immutableUpload: {
        ok: true,
        status: 'uploaded',
        path: `snapshots/v1/portfolio-${'e'.repeat(64)}.json`,
        sha256: 'e'.repeat(64),
        cacheControl: '31536000',
        detail: 'Uploaded.',
      },
      manifestUpdate: {
        ok: true,
        status: 'updated',
        path: 'manifests/latest.json',
        cacheControl: '0',
        manifest: null,
        detail: 'Updated.',
      },
      deployHook: { ok: true, status: 'disabled', requestedAt: null, detail: 'Disabled.' },
    },
    message: 'Publishing pipeline completed cleanly (generation 9).',
    issues: [],
    ...overrides,
  };
}

function makeM83Harness(options?: {
  sessionUserId?: string | null;
  isOwner?: boolean;
  certMediaStatus?: 'staging' | 'public';
  onRpc?: (fnName: string, args?: Record<string, unknown>) => Promise<MockRpcResult> | MockRpcResult;
  onFunctionInvoke?: (
    functionName: string,
    args?: Record<string, unknown>,
  ) => MockFunctionInvokeResult;
}) {
  const eduItems = [
    {
      id: EDU_1_ID,
      content_type: 'education',
      draft_slug: null,
      draft_sort_order: 0,
      draft_is_enabled: true,
      draft_revision_id: EDU_REV_1_ID,
      published_slug: null,
      published_sort_order: 0,
      published_is_enabled: true,
      published_revision_id: EDU_REV_1_ID,
      published_at: '2026-12-09T00:00:00Z',
      archived_at: null,
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-10T09:00:00Z',
    },
    {
      id: EDU_2_ID,
      content_type: 'education',
      draft_slug: null,
      draft_sort_order: 1,
      draft_is_enabled: true,
      draft_revision_id: EDU_REV_2_ID,
      published_slug: null,
      published_sort_order: null,
      published_is_enabled: false,
      published_revision_id: null,
      published_at: null,
      archived_at: null,
      created_at: '2026-12-02T00:00:00Z',
      updated_at: '2026-12-10T08:00:00Z',
    },
  ];

  const certItems = [
    {
      id: CERT_1_ID,
      content_type: 'certification',
      draft_slug: null,
      draft_sort_order: 0,
      draft_is_enabled: true,
      draft_revision_id: CERT_REV_1_ID,
      published_slug: null,
      published_sort_order: 0,
      published_is_enabled: true,
      published_revision_id: CERT_REV_2_ID,
      published_at: '2026-12-08T00:00:00Z',
      archived_at: null,
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-10T10:00:00Z',
    },
    {
      id: CERT_2_ID,
      content_type: 'certification',
      draft_slug: null,
      draft_sort_order: 1,
      draft_is_enabled: true,
      draft_revision_id: null,
      published_slug: null,
      published_sort_order: null,
      published_is_enabled: false,
      published_revision_id: null,
      published_at: null,
      archived_at: null,
      created_at: '2026-12-03T00:00:00Z',
      updated_at: '2026-12-09T10:00:00Z',
    },
  ];

  const revisions = [
    {
      id: EDU_REV_1_ID,
      content_item_id: EDU_1_ID,
      revision_number: 1,
      schema_version: 1,
      change_summary: 'Initial MSc record',
      created_by: OWNER_ID,
      created_at: '2026-12-10T09:00:00Z',
      payload: {
        degree: 'MSc Advanced Computer Science',
        institution: 'University of Birmingham',
        fieldOfStudy: 'Computer Science',
        location: 'Birmingham, United Kingdom',
        startDate: '2023-09',
        endDate: '2024-09',
        periodLabel: '2023 – 2024',
        details: 'Merit honours.',
      },
    },
    {
      id: EDU_REV_2_ID,
      content_item_id: EDU_2_ID,
      revision_number: 1,
      schema_version: 1,
      change_summary: 'Draft BTech',
      created_by: OWNER_ID,
      created_at: '2026-12-10T08:00:00Z',
      payload: {
        degree: 'B.Tech Computer Science and Engineering',
        institution: 'Muthoot Institute of Technology and Science',
        location: 'Kochi, India',
        periodLabel: '2018 – 2022',
      },
    },
    {
      id: CERT_REV_1_ID,
      content_item_id: CERT_1_ID,
      revision_number: 2,
      schema_version: 1,
      change_summary: 'Updated focus note',
      created_by: OWNER_ID,
      created_at: '2026-12-10T10:00:00Z',
      payload: {
        title: 'Microsoft Certified: Azure Fundamentals',
        issuer: 'Microsoft',
        issueDate: '2023-10',
        displayDate: 'October 2023',
        focus: 'Cloud governance, IAM, and distributed architecture.',
        credentialUrl: 'https://learn.microsoft.com/en-us/credentials/az-900',
        media: {
          id: MEDIA_1_ID,
          url: '/storage/v1/object/public/portfolio-public/certs/azure-inline.png',
          altText: 'Azure certificate graphic',
        },
      },
    },
    {
      id: CERT_REV_2_ID,
      content_item_id: CERT_1_ID,
      revision_number: 1,
      schema_version: 1,
      change_summary: 'Original cert',
      created_by: OWNER_ID,
      created_at: '2026-12-08T10:00:00Z',
      payload: {
        title: 'Microsoft Certified: Azure Fundamentals',
        issuer: 'Microsoft',
        issueDate: '2023-10',
        displayDate: 'October 2023',
        focus: 'Initial cloud fundamentals.',
      },
    },
  ];

  const revMediaLinks = [
    {
      revision_id: CERT_REV_1_ID,
      media_asset_id: MEDIA_1_ID,
      usage_role: 'certificate',
      sort_order: 0,
      alt_text_override: 'Azure verified badge override',
    },
    {
      revision_id: CERT_REV_2_ID,
      media_asset_id: MEDIA_2_ID,
      usage_role: 'certificate',
      sort_order: 0,
      alt_text_override: 'Older revision badge',
    },
  ];

  const mediaAssets = [
    {
      id: MEDIA_1_ID,
      status: options?.certMediaStatus ?? 'public',
      original_filename: 'az-900-certificate.png',
      mime_type: 'image/png',
      width: 1200,
      height: 900,
      staging_object_path: 'private/staging-secret-path-az900.png',
      public_object_path:
        options?.certMediaStatus === 'staging' ? null : 'certs/az-900-certificate.png',
      default_alt_text: 'AZ-900 default alt',
      caption: 'Issued 2023',
    },
    {
      id: MEDIA_2_ID,
      status: 'public',
      original_filename: 'az-900-old.png',
      mime_type: 'image/png',
      width: 1000,
      height: 750,
      staging_object_path: null,
      public_object_path: 'certs/az-900-old.png',
      default_alt_text: 'Older AZ-900 alt',
      caption: null,
    },
  ];

  const userId =
    options && 'sessionUserId' in options ? options.sessionUserId : OWNER_ID;

  return createMockSupabaseHarness({
    initialSession: userId ? makeSession(userId, 'owner@portfolio.test') : null,
    onAdminCheck: () => ({
      data: options?.isOwner === false ? [] : [{ user_id: userId ?? OWNER_ID }],
      error: null,
    }),
    onRpc: options?.onRpc,
    onFunctionInvoke: options?.onFunctionInvoke,
    onTableQuery: ({ table, filters }) => {
      if (table === 'portfolio_publish_state') {
        return {
          data: [
            {
              id: true,
              snapshot_generation: 8,
              last_snapshot_path: 'snapshots/v1/portfolio-prev.json',
              last_snapshot_sha256: 'a'.repeat(64),
              last_published_at: '2026-12-10T09:00:00Z',
              last_publish_status: 'complete',
              last_error_summary: null,
            },
          ],
          error: null,
        };
      }

      if (table === 'content_items') {
        const typeFilter = filters?.find((f) => f.column === 'content_type')?.value;
        const idFilter = filters?.find((f) => f.column === 'id')?.value;
        let rows = [...eduItems, ...certItems];
        if (typeof typeFilter === 'string') {
          rows = rows.filter((r) => r.content_type === typeFilter);
        }
        if (typeof idFilter === 'string') {
          rows = rows.filter((r) => r.id === idFilter);
        }
        return { data: rows, error: null };
      }

      if (table === 'content_revisions') {
        const itemFilter = filters?.find((f) => f.column === 'content_item_id')?.value;
        const idFilter = filters?.find((f) => f.column === 'id');
        let rows = [...revisions];
        if (typeof itemFilter === 'string') {
          rows = rows.filter((r) => r.content_item_id === itemFilter);
        } else if (idFilter?.op === 'in' && Array.isArray(idFilter.value)) {
          const allowed = new Set(idFilter.value);
          rows = rows.filter((r) => allowed.has(r.id));
        } else if (idFilter?.op === 'eq' && typeof idFilter.value === 'string') {
          rows = rows.filter((r) => r.id === idFilter.value);
        }
        return { data: rows, error: null };
      }

      if (table === 'content_revision_media') {
        const revFilter = filters?.find((f) => f.column === 'revision_id');
        let rows = [...revMediaLinks];
        if (revFilter?.op === 'in' && Array.isArray(revFilter.value)) {
          const allowed = new Set(revFilter.value);
          rows = rows.filter((r) => allowed.has(r.revision_id));
        }
        return { data: rows, error: null };
      }

      if (table === 'media_assets') {
        const idFilter = filters?.find((f) => f.column === 'id');
        let rows = [...mediaAssets];
        if (idFilter?.op === 'in' && Array.isArray(idFilter.value)) {
          const allowed = new Set(idFilter.value);
          rows = rows.filter((r) => allowed.has(r.id));
        }
        return { data: rows, error: null };
      }

      return { data: [], error: null };
    },
  });
}

describe('M8.3 Education and Certifications CMS modules', () => {
  it('enforces owner route protection on education and certification routes', async () => {
    const anonHarness = makeM83Harness({ sessionUserId: null });
    render(
      <MemoryRouter initialEntries={['/education']}>
        <App clientOverride={anonHarness.client} />
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /sign in to portfolio studio/i })).toBeTruthy();
    });

    cleanup();

    const nonOwnerHarness = makeM83Harness({ sessionUserId: NON_OWNER_ID, isOwner: false });
    render(
      <MemoryRouter initialEntries={['/certifications/new']}>
        <App clientOverride={nonOwnerHarness.client} />
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByText(/unauthorized/i)).toBeTruthy();
    });
  });

  it('lists, searches, filters, inspects revisions, saves edits with concurrency checks, and previews education', async () => {
    const rpcCalls: Array<{ fn: string; args?: Record<string, unknown> }> = [];
    const harness = makeM83Harness({
      onRpc: (fn, args) => {
        rpcCalls.push({ fn, args });
        if (fn === 'save_content_draft_checked') {
          return {
            data: [
              {
                content_item_id: EDU_1_ID,
                revision_id: '22222222-2222-4222-a222-222222220999',
                revision_number: 2,
              },
            ],
            error: null,
          };
        }
        return { data: null, error: null };
      },
      onFunctionInvoke: () => ({
        data: makePublishResult(EDU_1_ID),
        error: null,
      }),
    });

    render(
      <MemoryRouter initialEntries={['/education']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('MSc Advanced Computer Science')).toBeTruthy();
      expect(screen.getByText('B.Tech Computer Science and Engineering')).toBeTruthy();
    });

    // Search filter
    fireEvent.change(screen.getByLabelText(/search education/i), {
      target: { value: 'birmingham' },
    });
    expect(screen.getByText('MSc Advanced Computer Science')).toBeTruthy();
    expect(screen.queryByText('B.Tech Computer Science and Engineering')).toBeNull();

    // Reset filters and inspect revisions
    fireEvent.click(screen.getByRole('button', { name: /reset filters/i }));
    const inspectButtons = screen.getAllByRole('button', { name: /inspect revisions/i });
    fireEvent.click(inspectButtons[0]);

    await waitFor(() => {
      expect(screen.getByText(/immutable education revision history/i)).toBeTruthy();
      expect(screen.getByText(/merit honours\./i)).toBeTruthy();
    });

    // Navigate to Education Editor
    fireEvent.click(screen.getByRole('link', { name: /edit draft/i }));
    await waitFor(() => {
      expect(screen.getByLabelText(/degree \/ qualification/i)).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText(/additional academic details/i), {
      target: { value: 'Graduated with Merit; distributed systems thesis.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save draft revision/i }));

    await waitFor(() => {
      expect(rpcCalls.some((c) => c.fn === 'save_content_draft_checked')).toBe(true);
      expect(screen.getByText(/saved immutable draft revision #2/i)).toBeTruthy();
    });

    const saveArgs = rpcCalls.find((c) => c.fn === 'save_content_draft_checked')!.args!;
    expect(saveArgs.p_content_type).toBe('education');
    expect(saveArgs.p_expected_draft_revision_id).toBe(EDU_REV_1_ID);

    // Navigate to Education Private Preview and verify shared public renderer + layout switch
    fireEvent.click(screen.getByRole('link', { name: /preview draft/i }));
    await waitFor(() => {
      expect(
        screen.getByText(/unpublished draft preview \(private owner view only\)/i),
      ).toBeTruthy();
      expect(screen.getByText(/university of birmingham/i)).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: /stacked layout/i }));
    expect(screen.getByRole('button', { name: /stacked layout/i }).getAttribute('aria-pressed')).toBe(
      'true',
    );
  });

  it('handles stale 40001 revision conflict on EducationEditorPage', async () => {
    const harness = makeM83Harness({
      onRpc: (fn) => {
        if (fn === 'save_content_draft_checked') {
          return {
            data: null,
            error: {
              message: 'Stale draft revision conflict',
              code: '40001',
              status: 409,
            },
          };
        }
        return { data: null, error: null };
      },
    });

    render(
      <MemoryRouter initialEntries={[`/education/${EDU_1_ID}/edit`]}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByLabelText(/degree \/ qualification/i)).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: /save draft revision/i }));
    await waitFor(() => {
      expect(screen.getByText(/stale draft revision conflict/i)).toBeTruthy();
      expect(screen.getByRole('button', { name: /reload latest draft/i })).toBeTruthy();
    });
  });

  it('lists certifications, displays per-revision read-only media, preserves media links across draft save, and omits upload/promote/delete controls', async () => {
    const rpcCalls: Array<{ fn: string; args?: Record<string, unknown> }> = [];
    const harness = makeM83Harness({
      onRpc: (fn, args) => {
        rpcCalls.push({ fn, args });
        if (fn === 'save_content_draft_checked') {
          return {
            data: [
              {
                content_item_id: CERT_1_ID,
                revision_id: '22222222-2222-4222-a222-222222220888',
                revision_number: 3,
              },
            ],
            error: null,
          };
        }
        return { data: null, error: null };
      },
      onFunctionInvoke: () => ({
        data: makePublishResult(CERT_1_ID),
        error: null,
      }),
    });

    render(
      <MemoryRouter initialEntries={['/certifications']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Microsoft Certified: Azure Fundamentals')).toBeTruthy();
    });

    const inspectButtons = screen.getAllByRole('button', { name: /inspect revisions/i });
    fireEvent.click(inspectButtons[0]);

    await waitFor(() => {
      expect(screen.getByText(/immutable certification revision history/i)).toBeTruthy();
      expect(screen.getByText('az-900-certificate.png')).toBeTruthy();
      expect(screen.getByText(/azure verified badge override/i)).toBeTruthy();
    });

    // Switch to historical Revision #1 and verify per-revision linked media updates cleanly
    fireEvent.click(screen.getByRole('button', { name: /revision #1/i }));
    await waitFor(() => {
      expect(screen.getByText('az-900-old.png')).toBeTruthy();
      expect(screen.getByText(/older revision badge/i)).toBeTruthy();
    });

    // Navigate to Certification Editor
    fireEvent.click(screen.getByRole('link', { name: /edit draft/i }));
    await waitFor(() => {
      expect(screen.getByLabelText(/certification title/i)).toBeTruthy();
    });

    // Verify M9 boundary: read-only media metadata shown, NO file input or upload/promote/delete buttons
    expect(screen.getByText(/certificate media \(read-only · m9 deferred\)/i)).toBeTruthy();
    expect(screen.getByText('az-900-certificate.png')).toBeTruthy();
    expect(document.querySelector('input[type="file"]')).toBeNull();
    expect(screen.queryByRole('button', { name: /upload/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /delete media/i })).toBeNull();

    // Update focus and save draft -> must preserve p_media_links AND inline payload.media!
    fireEvent.change(screen.getByLabelText(/focus \/ competency summary/i), {
      target: { value: 'Cloud security, IAM, and subscription architecture.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save draft revision/i }));

    await waitFor(() => {
      expect(rpcCalls.some((c) => c.fn === 'save_content_draft_checked')).toBe(true);
      expect(screen.getByText(/saved immutable draft revision #3/i)).toBeTruthy();
    });

    const saveArgs = rpcCalls.find((c) => c.fn === 'save_content_draft_checked')!.args!;
    expect(saveArgs.p_content_type).toBe('certification');
    expect(saveArgs.p_media_links).toEqual([
      {
        media_asset_id: MEDIA_1_ID,
        usage_role: 'certificate',
        sort_order: 0,
        alt_text_override: 'Azure verified badge override',
      },
    ]);
    expect((saveArgs.p_payload as Record<string, unknown>).media).toEqual({
      id: MEDIA_1_ID,
      url: '/storage/v1/object/public/portfolio-public/certs/azure-inline.png',
      altText: 'Azure certificate graphic',
    });

    // Trigger Trusted Publish action from editor
    fireEvent.click(screen.getByRole('button', { name: /publish draft revision r3/i }));
    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: /confirm publish/i }));
    await waitFor(() => {
      expect(screen.getByText(/publishing pipeline completed cleanly/i)).toBeTruthy();
    });
  });

  it('prevents duplicate double submissions while Certification draft save is in flight and toggles preview layout', async () => {
    const deferredSave = createDeferred<MockRpcResult>();
    const rpcCalls: string[] = [];
    const harness = makeM83Harness({
      onRpc: (fn) => {
        rpcCalls.push(fn);
        return deferredSave.promise;
      },
    });

    render(
      <MemoryRouter initialEntries={['/certifications/new']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByLabelText(/certification title/i)).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText(/certification title/i), {
      target: { value: 'AWS Certified Solutions Architect' },
    });
    fireEvent.change(screen.getByLabelText(/issuing organization/i), {
      target: { value: 'AWS' },
    });
    fireEvent.change(screen.getByLabelText(/display date label/i), {
      target: { value: 'December 2024' },
    });
    fireEvent.change(screen.getByLabelText(/focus \/ competency summary/i), {
      target: { value: 'Cloud resilience and least-privilege IAM architecture.' },
    });

    const saveBtn = screen.getByRole('button', { name: /save draft revision/i });
    fireEvent.click(saveBtn);
    fireEvent.click(saveBtn);

    expect(rpcCalls.filter((c) => c === 'save_content_draft_checked')).toHaveLength(1);

    deferredSave.resolve({
      data: [
        {
          content_item_id: CERT_1_ID,
          revision_id: '22222222-2222-4222-a222-222222220999',
          revision_number: 1,
        },
      ],
      error: null,
    });

    await waitFor(() => {
      expect(screen.getByText(/saved immutable draft revision #1/i)).toBeTruthy();
    });

    // Preview Certification layout toggle renders cleanly
    fireEvent.click(await screen.findByRole('link', { name: /preview draft/i }));
    await waitFor(() => {
      expect(
        screen.getByText(/unpublished draft preview \(private owner view only\)/i),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: /list layout/i }));
    expect(screen.getByRole('button', { name: /list layout/i }).getAttribute('aria-pressed')).toBe(
      'true',
    );
  });

  it('never leaks staging_object_path on CertificationPreviewPage when certificate media is in staging', async () => {
    const harness = makeM83Harness({ certMediaStatus: 'staging' });

    render(
      <MemoryRouter initialEntries={[`/certifications/${CERT_1_ID}/preview`]}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByText(/linked certificate media is staged and withheld from public preview/i),
      ).toBeTruthy();
    });

    expect(document.body.innerHTML).not.toContain('private/staging-secret-path-az900.png');
  });
});
