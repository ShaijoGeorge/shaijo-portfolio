// @vitest-environment jsdom
import '../../../test/setupDom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { App } from '../../../App';
import { createMockSupabaseHarness, makeSession } from '../../../test/mockSupabaseClient';

const OWNER_ID = '00000000-0000-4000-a000-000000000001';

describe('CmsShell responsive navigation and accessibility', () => {
  it('supports opening mobile drawer, Escape key closing, focus restoration, and route navigation auto-close', async () => {
    const ownerSession = makeSession(OWNER_ID, 'owner.dev@portfolio.test');
    const harness = createMockSupabaseHarness({
      initialSession: ownerSession,
      onAdminCheck: () => ({ data: [{ user_id: OWNER_ID }], error: null }),
      onTableQuery: () => ({ data: [], error: null, count: 0 }),
    });

    render(
      <MemoryRouter initialEntries={['/']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 1, name: /portfolio studio overview/i }),
      ).toBeInTheDocument();
      expect(screen.getByText(/no cms records stored yet/i)).toBeInTheDocument();
    });

    const menuButton = screen.getByRole('button', { name: /open navigation menu/i });
    expect(menuButton).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(menuButton);
    expect(menuButton).toHaveAttribute('aria-expanded', 'true');

    const dialog = screen.getByRole('dialog', { name: /cms mobile navigation/i });
    expect(dialog).toBeInTheDocument();

    const closeButton = screen.getByRole('button', { name: /close navigation menu/i });
    expect(document.activeElement).toBe(closeButton);

    // Escape closes drawer and restores focus to menu trigger
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /cms mobile navigation/i })).not.toBeInTheDocument();
    });
    expect(menuButton).toHaveAttribute('aria-expanded', 'false');
    expect(document.activeElement).toBe(menuButton);

    // Reopen drawer and navigate to a module link -> drawer closes automatically
    fireEvent.click(menuButton);
    const mobileNav = screen.getByRole('navigation', { name: /cms mobile module navigation/i });
    const projectsLink = Array.from(mobileNav.querySelectorAll('a')).find(
      (anchor) => anchor.getAttribute('href') === '/projects',
    );
    expect(projectsLink).toBeTruthy();
    fireEvent.click(projectsLink!);

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: /^projects$/i })).toBeInTheDocument();
    });
    expect(screen.queryByRole('dialog', { name: /cms mobile navigation/i })).not.toBeInTheDocument();
  });
});
