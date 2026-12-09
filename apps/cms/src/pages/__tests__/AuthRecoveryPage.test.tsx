// @vitest-environment jsdom
import '../../test/setupDom';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { App } from '../../App';
import { createMockSupabaseHarness, makeSession } from '../../test/mockSupabaseClient';

const OWNER_ID = '00000000-0000-4000-a000-000000000001';
const NON_OWNER_ID = '00000000-0000-4000-a000-000000000002';

describe('AuthRecoveryPage', () => {
  it('shows missing/expired recovery link state when opened without recovery session', async () => {
    const harness = createMockSupabaseHarness({ initialSession: null });

    render(
      <MemoryRouter initialEntries={['/auth/recovery']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 1, name: /recovery link invalid or expired/i }),
      ).toBeInTheDocument();
    });
    expect(screen.getByRole('link', { name: /return to sign in/i })).toHaveAttribute(
      'href',
      '/login',
    );
  });

  it('validates minimum length and confirmation match before updating owner password', async () => {
    const ownerSession = makeSession(OWNER_ID, 'owner.dev@portfolio.test');
    const harness = createMockSupabaseHarness({
      initialSession: null,
      onAdminCheck: () => ({ data: [{ user_id: OWNER_ID }], error: null }),
    });

    render(
      <MemoryRouter initialEntries={['/auth/recovery']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /recovery link invalid or expired/i }),
      ).toBeInTheDocument();
    });

    act(() => {
      harness.emitAuthEvent('PASSWORD_RECOVERY', ownerSession);
    });

    const newPwInput = await screen.findByLabelText(/^new password$/i);
    const confirmInput = screen.getByLabelText(/confirm new password/i);

    fireEvent.change(newPwInput, { target: { value: '123' } });
    fireEvent.change(confirmInput, { target: { value: '1234' } });
    fireEvent.click(screen.getByRole('button', { name: /update password/i }));

    expect(screen.getByText(/at least 6 characters long/i)).toBeInTheDocument();
    expect(screen.getByText(/passwords do not match/i)).toBeInTheDocument();
    expect(harness.spies.updateUser).not.toHaveBeenCalled();

    fireEvent.change(newPwInput, { target: { value: 'UpdatedOwnerPass!2026' } });
    fireEvent.change(confirmInput, { target: { value: 'UpdatedOwnerPass!2026' } });
    fireEvent.click(screen.getByRole('button', { name: /update password/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /password updated/i })).toBeInTheDocument();
    });
    expect(harness.spies.updateUser).toHaveBeenCalledWith({
      password: 'UpdatedOwnerPass!2026',
    });
    expect(screen.getByRole('link', { name: /continue to cms/i })).toHaveAttribute('href', '/');
  });

  it('routes non-owner recovery session back through owner check into restricted state', async () => {
    const nonOwnerSession = makeSession(NON_OWNER_ID, 'nonowner.dev@portfolio.test');
    const harness = createMockSupabaseHarness({
      initialSession: null,
      onAdminCheck: () => ({ data: [], error: null }),
    });

    render(
      <MemoryRouter initialEntries={['/auth/recovery']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    act(() => {
      harness.emitAuthEvent('PASSWORD_RECOVERY', nonOwnerSession);
    });

    fireEvent.change(await screen.findByLabelText(/^new password$/i), {
      target: { value: 'UpdatedNonOwnerPass!2026' },
    });
    fireEvent.change(screen.getByLabelText(/confirm new password/i), {
      target: { value: 'UpdatedNonOwnerPass!2026' },
    });
    fireEvent.click(screen.getByRole('button', { name: /update password/i }));

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 1, name: /cms access restricted/i }),
      ).toBeInTheDocument();
    });
  });
});
