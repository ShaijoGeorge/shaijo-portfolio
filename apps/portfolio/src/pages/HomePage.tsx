export function HomePage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-neutral-50 px-6 text-neutral-900">
      <section className="w-full max-w-lg rounded-lg border border-neutral-200 bg-white p-8 shadow-xs">
        <p className="text-xs font-medium tracking-wider text-neutral-500 uppercase">
          apps/portfolio
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-neutral-900">
          Public Portfolio
        </h1>
        <p className="mt-3 text-sm leading-6 text-neutral-600">
          Application scaffold is active. Content sections and data integrations are not yet configured.
        </p>
      </section>
    </main>
  );
}
