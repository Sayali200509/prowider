import { DashboardClient } from "@/components/dashboard-client";

export default function DashboardPage() {
  return (
    <section className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">
          Provider dashboard
        </h1>
        <p className="max-w-2xl text-slate-600">
          Live lead distribution across all providers.
        </p>
      </div>
      <DashboardClient />
    </section>
  );
}
