import { LogOut, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { CmsFrame } from '../components/layout/CmsFrame';
import { useAuth } from '../hooks/useAuth';

export function UnauthorizedPage() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [isSigningOut, setIsSigningOut] = useState(false);

  const handleSignOut = async () => {
    setIsSigningOut(true);
    await signOut();
    setIsSigningOut(false);
    navigate('/login', { replace: true });
  };

  return (
    <CmsFrame badgeLabel="Access Restricted" homeTo="/unauthorized">
      <section
        aria-labelledby="cms-unauthorized-heading"
        className="mx-auto max-w-lg rounded-xl border border-border-strong bg-surface p-6 shadow-[var(--shadow-plate)] sm:p-8"
      >
        <div className="flex items-center gap-3 text-prussian">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-800">
            <ShieldAlert aria-hidden="true" className="h-5 w-5" />
          </span>
          <div>
            <p className="font-mono-tech text-xs uppercase tracking-[0.14em] text-amber-800">
              Unauthorized Account
            </p>
            <h1 id="cms-unauthorized-heading" className="font-display text-2xl font-bold">
              CMS access restricted
            </h1>
          </div>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-ink-secondary">
          This account is authenticated, but it is not authorized to manage Portfolio Studio. No
          CMS management tools or draft records are accessible from this session.
        </p>

        {user?.email && (
          <div className="mt-4 rounded-lg border border-border-light bg-paper px-4 py-3 text-sm text-ink-secondary">
            <span className="font-medium text-ink-primary">Signed in as:</span>{' '}
            <span className="font-mono-tech">{user.email}</span>
          </div>
        )}

        <div className="mt-6">
          <button
            type="button"
            onClick={handleSignOut}
            disabled={isSigningOut}
            className="inline-flex items-center gap-2 rounded-lg bg-prussian px-4 py-2.5 text-sm font-semibold text-ink-on-dark transition-colors hover:bg-prussian-elevated disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
          >
            <LogOut aria-hidden="true" className="h-4 w-4" />
            {isSigningOut ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      </section>
    </CmsFrame>
  );
}
