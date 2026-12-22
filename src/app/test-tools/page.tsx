import { TestTools } from "@/components/test-tools";

export default function TestToolsPage() {
  return (
    <section className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">Test tools</h1>
        <p className="max-w-2xl text-slate-600">
          Protected admin utilities for exercising leads, allocation, payments,
          notifications, and resets.
        </p>
      </div>
      <TestTools />
    </section>
  );
}
