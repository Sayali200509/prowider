import Link from "next/link";

export default function HomePage() {
  return (
    <section className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">Prowider</h1>
        <p className="max-w-2xl text-slate-600">
          Lead generation and automatic distribution for service providers.
        </p>
      </div>
      <nav aria-label="Primary" className="flex flex-wrap gap-3">
        <Link
          href="/request-service"
          className="inline-flex min-h-11 items-center rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white hover:bg-blue-800"
        >
          Request service
        </Link>
        <Link
          href="/dashboard"
          className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 bg-white px-4 py-2 font-semibold text-slate-900 hover:bg-slate-100"
        >
          Provider dashboard
        </Link>
      </nav>
    </section>
  );
}
