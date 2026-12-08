import { Link } from 'react-router';

export function NotFoundPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-neutral-50 px-6 text-neutral-900">
      <section className="w-full max-w-lg rounded-lg border border-neutral-200 bg-white p-8 shadow-xs">
        <p className="text-xs font-medium tracking-wider text-neutral-500 uppercase">
          404
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-neutral-900">
          Page not found
        </h1>
        <p className="mt-3 text-sm leading-6 text-neutral-600">
          The requested route does not exist in this application.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center rounded-md border border-neutral-300 bg-white px-3.5 py-2 text-sm font-medium text-neutral-800 transition-colors hover:bg-neutral-100"
          >
            Return home
          </Link>
        </div>
      </section>
    </main>
  );
}
