// @vitest-environment jsdom
import '../../test/setupDom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { App } from '../../App';
import {
  createDeferred,
  createMockSupabaseHarness,
  makeSession,
} from '../../test/mockSupabaseClient';

const OWNER_ID = '00000000-0000-4000-a000-000000000001';
const NON_OWNER_ID = '00000000-0000-4000-a000-000000000002';

describe('LoginPage', () => {
  it('validates empty email/password, toggles password visibility, and exposes no sign-up UI', async () => {
    const harness = createMockSupabaseHarness({ initialSession: null });

    render(
      <MemoryRouter initialEntries={['/login']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    const emailInput = await screen.findByLabelText(/email address/i);
    const passwordInput = screen.getByLabelText(/^password$/i);
    expect(passwordInput).toHaveAttribute('type', 'password');
    expect(screen.queryByRole('link', { name: /sign up|register/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /show password/i }));
    expect(passwordInput).toHaveAttribute('type', 'text');
    fireEvent.click(screen.getByRole('button', { name: /hide password/i }));
    expect(passwordInput).toHaveAttribute('type', 'password');

    fireEvent.click(screen.getByRole('button', { name: /^sign in$/i }));
    expect(screen.getByText(/enter an email address/i)).toBeInTheDocument();
    expect(screen.getByText(/enter your password/i)).toBeInTheDocument();
    expect(emailInput).toHaveAttribute('aria-invalid', 'true');
    expect(harness.spies.signInWithPassword).not.toHaveBeenCalled();
  });

  it('displays generic error for invalid credentials and disables submit while pending', async () => {
    const deferredLogin = createDeferred<{
      data: { session: null; user: null };
      error: { message: string; status: number };
    }>();

    const harness = createMockSupabaseHarness({ initialSession: null });
    harness.spies.signInWithPassword.mockImplementationOnce(() => deferredLogin.promise);

    render(
      <MemoryRouter initialEntries={['/login']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    fireEvent.change(await screen.findByLabelText(/email address/i), {
      target: { value: 'owner.dev@portfolio.test' },
    });
    fireEvent.change(screen.getByLabelText(/^password$/i), {
      target: { value: 'wrong-password' },
    });

    fireEvent.click(screen.getByRole('button', { name: /^sign in$/i }));

    const pendingButton = screen.getByRole('button', { name: /signing in/i });
    expect(pendingButton).toBeDisabled();

    deferredLogin.resolve({
      data: { session: null, user: null },
      error: { message: 'Invalid login credentials', status: 400 },
    });

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Invalid email or password.');
    });
  });

  it('navigates authorized owner to protected home and restricts authenticated non-owner', async () => {
    const ownerSession = makeSession(OWNER_ID, 'owner.dev@portfolio.test');
    const harnessOwner = createMockSupabaseHarness({
      initialSession: null,
      onAdminCheck: () => ({ data: [{ user_id: OWNER_ID }], error: null }),
    });
    harnessOwner.spies.signInWithPassword.mockImplementationOnce(async () => {
      harnessOwner.emitAuthEvent('SIGNED_IN', ownerSession);
      return { data: { session: ownerSession, user: ownerSession.user }, error: null };
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/login']}>
        <App clientOverride={harnessOwner.client} />
      </MemoryRouter>,
    );

    fireEvent.change(await screen.findByLabelText(/email address/i), {
      target: { value: 'owner.dev@portfolio.test' },
    });
    fireEvent.change(screen.getByLabelText(/^password$/i), {
      target: { value: 'synthetic-password' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^sign in$/i }));

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 1, name: /portfolio studio overview/i }),
      ).toBeInTheDocument();
    });
    unmount();

    // Now test authenticated non-owner restriction
    const nonOwnerSession = makeSession(NON_OWNER_ID, 'nonowner.dev@portfolio.test');
    const harnessNonOwner = createMockSupabaseHarness({
      initialSession: null,
      onAdminCheck: () => ({ data: [], error: null }),
    });
    harnessNonOwner.spies.signInWithPassword.mockImplementationOnce(async () => {
      harnessNonOwner.emitAuthEvent('SIGNED_IN', nonOwnerSession);
      return { data: { session: nonOwnerSession, user: nonOwnerSession.user }, error: null };
    });

    render(
      <MemoryRouter initialEntries={['/login']}>
        <App clientOverride={harnessNonOwner.client} />
      </MemoryRouter>,
    );

    fireEvent.change(await screen.findByLabelText(/email address/i), {
      target: { value: 'nonowner.dev@portfolio.test' },
    });
    fireEvent.change(screen.getByLabelText(/^password$/i), {
      target: { value: 'synthetic-password' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^sign in$/i }));

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 1, name: /cms access restricted/i }),
      ).toBeInTheDocument();
    });
  });

  it('requests password recovery with /auth/recovery redirect and shows generic confirmation', async () => {
    const harness = createMockSupabaseHarness({ initialSession: null });

    render(
      <MemoryRouter initialEntries={['/login']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: /forgot password/i }));

    fireEvent.click(screen.getByRole('button', { name: /send recovery email/i }));
    expect(screen.getByText(/enter an email address/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/account email address/i), {
      target: { value: 'owner.dev@portfolio.test' },
    });
    fireEvent.click(screen.getByRole('button', { name: /send recovery email/i }));

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(
        /if an authorized owner account matches that email address/i,
      );
    });
    expect(harness.spies.resetPasswordForEmail).toHaveBeenCalledWith(
      'owner.dev@portfolio.test',
      { redirectTo: `${window.location.origin}/auth/recovery` },
    );
  });
});
