// @vitest-environment jsdom
import '../../test/setupDom';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { App } from '../../App';
import { CMS_PLACEHOLDER_MODULES } from '../../lib/cmsModules';
import { createMockSupabaseHarness, makeSession } from '../../test/mockSupabaseClient';

const OWNER_ID = '00000000-0000-4000-a000-000000000001';
const NON_OWNER_ID = '00000000-0000-4000-a000-000000000002';

describe('CMS module placeholder routes and access control', () => {
  it.each(CMS_PLACEHOLDER_MODULES)(
    'renders read-only planned milestone placeholder for $label ($path) with zero fake mutation buttons',
    async (moduleDef) => {
      const harness = createMockSupabaseHarness({
        initialSession: makeSession(OWNER_ID, 'owner.dev@portfolio.test'),
        onAdminCheck: () => ({ data: [{ user_id: OWNER_ID }], error: null }),
      });

      render(
        <MemoryRouter initialEntries={[moduleDef.path]}>
          <App clientOverride={harness.client} />
        </MemoryRouter>,
      );

      await waitFor(() => {
        expect(
          screen.getByRole('heading', { level: 1, name: new RegExp(`^${moduleDef.label}$`, 'i') }),
        ).toBeInTheDocument();
      });

      expect(
        screen.getByText(new RegExp(`scheduled for ${moduleDef.plannedMilestone}`, 'i')),
      ).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /return to dashboard/i })).toHaveAttribute('href', '/');

      // Ensure no fake Add, Edit, Delete, Upload, or Publish buttons are present in M6.4
      const forbiddenButtonLabels = /\b(add|create|edit|delete|upload|publish)\b/i;
      const buttons = screen.queryAllByRole('button');
      for (const btn of buttons) {
        expect(btn.textContent ?? '').not.toMatch(forbiddenButtonLabels);
      }
    },
  );

  it('blocks non-owners from viewing protected module placeholder routes directly', async () => {
    const harness = createMockSupabaseHarness({
      initialSession: makeSession(NON_OWNER_ID, 'nonowner.dev@portfolio.test'),
      onAdminCheck: () => ({ data: [], error: null }),
    });

    render(
      <MemoryRouter initialEntries={['/media']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 1, name: /cms access restricted/i }),
      ).toBeInTheDocument();
    });
    expect(screen.queryByRole('navigation', { name: /cms.*navigation/i })).not.toBeInTheDocument();
  });
});
