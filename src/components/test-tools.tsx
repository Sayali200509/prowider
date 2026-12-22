"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

interface PaymentInfo {
  id: number;
  gatewayPaymentId: string;
  amount: number;
  status: string;
  createdAt: string;
}

interface SubscriptionInfo {
  id: number;
  status: string;
  createdAt: string;
  activatedAt: string | null;
  payment: PaymentInfo | null;
}

interface ProviderStatus {
  id: number;
  name: string;
  isActive: boolean;
  monthlyQuota: number;
  services: string[];
  monthKey: string;
  quotaLimit: number;
  used: number;
  remainingQuota: number;
  latestSubscription: SubscriptionInfo | null;
}

interface StatusData {
  monthKey: string;
  forceNotificationFailure: boolean;
  counts: {
    pendingAllocations: number;
    pendingNotifications: number;
    failedNotifications: number;
  };
  providers: ProviderStatus[];
}

interface PendingLead {
  id: number;
  customerName: string;
  mobile: string;
  city: string;
  serviceName: string;
  pendingReason: string | null;
  createdAt: string;
}

async function apiGet<T>(path: string): Promise<T> {
  const response = await fetch(path, { cache: "no-store" });
  const data = (await response.json().catch(() => ({}))) as T & {
    error?: string;
  };
  if (!response.ok) {
    throw new Error(data.error ?? `Request failed (${response.status})`);
  }
  return data;
}

async function apiPost<T>(path: string, body: unknown = {}): Promise<T> {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => ({}))) as T & {
    error?: string;
  };
  if (!response.ok) {
    throw new Error(data.error ?? `Request failed (${response.status})`);
  }
  return data;
}

function summarizeBulk(
  count: number,
  settled: PromiseSettledResult<{
    ok: boolean;
    status: number;
    data: { status?: string };
  }>[],
) {
  let created = 0;
  let assigned = 0;
  let pending = 0;
  let rejectedDuplicates = 0;
  let errors = 0;

  for (const result of settled) {
    if (result.status === "rejected") {
      errors += 1;
      continue;
    }

    const { ok, status, data } = result.value;
    if (!ok) {
      if (status === 409) rejectedDuplicates += 1;
      else errors += 1;
      continue;
    }

    created += 1;
    if (data.status === "ASSIGNED") assigned += 1;
    else if (data.status === "PENDING_ALLOCATION") pending += 1;
    else errors += 1;
  }

  return {
    requested: count,
    created,
    assigned,
    pending,
    rejectedDuplicates,
    errors,
  };
}

export function TestTools() {
  const router = useRouter();
  const [status, setStatus] = useState<StatusData | null>(null);
  const [pending, setPending] = useState<PendingLead[]>([]);
  const [providerId, setProviderId] = useState("1");
  const [activeProviderId, setActiveProviderId] = useState("1");
  const [log, setLog] = useState("Ready.");
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const [nextStatus, nextPending] = await Promise.all([
      apiGet<StatusData>("/api/test-tools/status"),
      apiGet<{ leads: PendingLead[] }>("/api/test-tools/pending"),
    ]);
    setStatus(nextStatus);
    setPending(nextPending.leads);
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        await refresh();
      } catch (error) {
        if (!cancelled) {
          setLog(
            error instanceof Error
              ? error.message
              : "Unable to load test tools status.",
          );
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [refresh]);

  async function run(label: string, action: () => Promise<unknown>) {
    setBusy(true);
    try {
      const result = await action();
      setLog(`${label}: ${JSON.stringify(result)}`);
      await refresh().catch(() => undefined);
    } catch (error) {
      setLog(
        `${label} failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      setBusy(false);
    }
  }

  async function generateBulk(count: number) {
    setBusy(true);
    try {
      const settled = await Promise.allSettled(
        Array.from({ length: count }, async () => {
          const response = await fetch("/api/test-tools/lead", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: "{}",
          });
          return {
            ok: response.ok,
            status: response.status,
            data: (await response.json()) as { status?: string },
          };
        }),
      );
      const summary = summarizeBulk(count, settled);
      setLog(`Bulk ${count}: ${JSON.stringify(summary)}`);
      await refresh().catch(() => undefined);
    } catch (error) {
      setLog(
        `Bulk ${count} failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      setBusy(false);
    }
  }

  async function simulatePayment(paymentStatus: "success" | "failed") {
    await run(`Simulate ${paymentStatus} payment`, async () => {
      const subscription = await apiPost<{
        gatewayPaymentId: string;
        subscriptionId: number;
      }>("/api/test-tools/subscribe", { providerId: Number(providerId) });
      const webhook = await apiPost("/api/test-tools/simulate-webhook", {
        gatewayPaymentId: subscription.gatewayPaymentId,
        status: paymentStatus,
        signatureMode: "valid",
      });
      return {
        subscriptionId: subscription.subscriptionId,
        gatewayPaymentId: subscription.gatewayPaymentId,
        webhook,
      };
    });
  }

  async function simulateDuplicateWebhook() {
    await run("Simulate duplicate webhook", async () => {
      const subscription = await apiPost<{ gatewayPaymentId: string }>(
        "/api/test-tools/subscribe",
        {
          providerId: Number(providerId),
        },
      );
      const eventId = `evt_dup_${Date.now()}`;
      const first = await apiPost("/api/test-tools/simulate-webhook", {
        gatewayPaymentId: subscription.gatewayPaymentId,
        status: "success",
        eventId,
        signatureMode: "valid",
      });
      const second = await apiPost("/api/test-tools/simulate-webhook", {
        gatewayPaymentId: subscription.gatewayPaymentId,
        status: "success",
        eventId,
        signatureMode: "valid",
      });
      return { gatewayPaymentId: subscription.gatewayPaymentId, first, second };
    });
  }

  async function simulateInvalidSignature() {
    await run("Simulate invalid signature", async () => {
      const subscription = await apiPost<{ gatewayPaymentId: string }>(
        "/api/test-tools/subscribe",
        {
          providerId: Number(providerId),
        },
      );
      try {
        await apiPost("/api/test-tools/simulate-webhook", {
          gatewayPaymentId: subscription.gatewayPaymentId,
          status: "success",
          signatureMode: "invalid",
        });
        return { unexpected: "invalid signature was accepted" };
      } catch (error) {
        return {
          gatewayPaymentId: subscription.gatewayPaymentId,
          rejected: error instanceof Error ? error.message : String(error),
        };
      }
    });
  }

  async function logout() {
    await fetch("/api/test-tools/logout", { method: "POST" });
    router.push("/test-tools/login");
  }

  return (
    <div className="space-y-8">
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p aria-live="polite" className="text-sm font-medium text-slate-800">
            {log}
          </p>
          <button
            type="button"
            onClick={() => void logout()}
            className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-3 py-1 text-sm font-semibold"
          >
            Sign out
          </button>
        </div>
      </div>

      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-lg font-semibold">Lead generation</h2>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void run("Generate test lead", () =>
                apiPost("/api/test-tools/lead", {}),
              )
            }
            className="inline-flex min-h-11 items-center rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white disabled:opacity-60"
          >
            Generate test lead
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void generateBulk(10)}
            className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-4 py-2 font-semibold disabled:opacity-60"
          >
            Generate 10 leads
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void generateBulk(20)}
            className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-4 py-2 font-semibold disabled:opacity-60"
          >
            Generate 20 leads
          </button>
        </div>
      </section>

      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-lg font-semibold">Payments and webhooks</h2>
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-2">
            <label
              htmlFor="payment-provider"
              className="block text-sm font-semibold"
            >
              Provider
            </label>
            <select
              id="payment-provider"
              value={providerId}
              onChange={(event) => setProviderId(event.target.value)}
              className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2"
            >
              {(status?.providers ?? []).map((provider) => (
                <option key={provider.id} value={provider.id}>
                  {provider.name}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void simulatePayment("success")}
            className="inline-flex min-h-11 items-center rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white disabled:opacity-60"
          >
            Simulate success
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void simulatePayment("failed")}
            className="inline-flex min-h-11 items-center rounded-lg bg-red-700 px-4 py-2 font-semibold text-white disabled:opacity-60"
          >
            Simulate failed
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void simulateDuplicateWebhook()}
            className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-4 py-2 font-semibold disabled:opacity-60"
          >
            Simulate duplicate
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void simulateInvalidSignature()}
            className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-4 py-2 font-semibold disabled:opacity-60"
          >
            Invalid signature
          </button>
        </div>
      </section>

      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">
            Provider quotas and subscriptions
          </h2>
          <button
            type="button"
            disabled={busy}
            onClick={() => void run("Refresh status", refresh)}
            className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-3 py-1 text-sm font-semibold"
          >
            Refresh
          </button>
        </div>
        {status ? (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <caption className="sr-only">
                Provider quota and subscription status
              </caption>
              <thead className="bg-slate-50 text-left">
                <tr>
                  <th scope="col" className="px-3 py-2">
                    Provider
                  </th>
                  <th scope="col" className="px-3 py-2">
                    Active
                  </th>
                  <th scope="col" className="px-3 py-2">
                    Used / Limit
                  </th>
                  <th scope="col" className="px-3 py-2">
                    Remaining
                  </th>
                  <th scope="col" className="px-3 py-2">
                    Subscription
                  </th>
                  <th scope="col" className="px-3 py-2">
                    Payment
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {status.providers.map((provider) => (
                  <tr key={provider.id}>
                    <td className="px-3 py-2">{provider.name}</td>
                    <td className="px-3 py-2">
                      {provider.isActive ? "Yes" : "No"}
                    </td>
                    <td className="px-3 py-2">
                      {provider.used} / {provider.quotaLimit}
                    </td>
                    <td className="px-3 py-2">{provider.remainingQuota}</td>
                    <td className="px-3 py-2">
                      {provider.latestSubscription?.status ?? "—"}
                    </td>
                    <td className="px-3 py-2">
                      {provider.latestSubscription?.payment?.status ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-slate-600">Loading status…</p>
        )}
        {status ? (
          <p className="text-sm text-slate-600">
            Pending allocations: {status.counts.pendingAllocations} · Pending
            notifications: {status.counts.pendingNotifications} · Failed
            notifications: {status.counts.failedNotifications} · Force failure:{" "}
            {status.forceNotificationFailure ? "on" : "off"}
          </p>
        ) : null}
      </section>

      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Pending allocations</h2>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void run("Retry pending allocations", () =>
                apiPost("/api/test-tools/retry-pending", {}),
              )
            }
            className="inline-flex min-h-11 items-center rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white disabled:opacity-60"
          >
            Retry pending
          </button>
        </div>
        {pending.length === 0 ? (
          <p className="text-sm text-slate-600">No pending allocations.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <caption className="sr-only">Pending lead allocations</caption>
              <thead className="bg-slate-50 text-left">
                <tr>
                  <th scope="col" className="px-3 py-2">
                    Lead
                  </th>
                  <th scope="col" className="px-3 py-2">
                    Customer
                  </th>
                  <th scope="col" className="px-3 py-2">
                    Service
                  </th>
                  <th scope="col" className="px-3 py-2">
                    Reason
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pending.map((lead) => (
                  <tr key={lead.id}>
                    <td className="px-3 py-2">#{lead.id}</td>
                    <td className="px-3 py-2">
                      {lead.customerName} · {lead.mobile}
                    </td>
                    <td className="px-3 py-2">{lead.serviceName}</td>
                    <td className="px-3 py-2">{lead.pendingReason ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-lg font-semibold">Notifications</h2>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={busy || !status}
            onClick={() =>
              void run("Retry failed notifications", () =>
                apiPost("/api/test-tools/retry-notifications", {}),
              )
            }
            className="inline-flex min-h-11 items-center rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white disabled:opacity-60"
          >
            Retry failed notifications
          </button>
          <button
            type="button"
            disabled={busy || !status}
            onClick={() =>
              void run("Toggle force failure", () =>
                apiPost("/api/test-tools/notification-failure", {
                  enabled: !status?.forceNotificationFailure,
                }),
              )
            }
            className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-4 py-2 font-semibold disabled:opacity-60"
          >
            {status?.forceNotificationFailure
              ? "Disable forced failure"
              : "Enable forced failure"}
          </button>
        </div>
      </section>

      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-lg font-semibold">Provider active state</h2>
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-2">
            <label
              htmlFor="active-provider"
              className="block text-sm font-semibold"
            >
              Provider
            </label>
            <select
              id="active-provider"
              value={activeProviderId}
              onChange={(event) => setActiveProviderId(event.target.value)}
              className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2"
            >
              {(status?.providers ?? []).map((provider) => (
                <option key={provider.id} value={provider.id}>
                  {provider.name}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void run("Activate provider", () =>
                apiPost("/api/test-tools/providers", {
                  providerId: Number(activeProviderId),
                  isActive: true,
                }),
              )
            }
            className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-4 py-2 font-semibold disabled:opacity-60"
          >
            Activate
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void run("Deactivate provider", () =>
                apiPost("/api/test-tools/providers", {
                  providerId: Number(activeProviderId),
                  isActive: false,
                }),
              )
            }
            className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-4 py-2 font-semibold disabled:opacity-60"
          >
            Deactivate
          </button>
        </div>
      </section>

      <section className="space-y-3 rounded-xl border border-red-200 bg-red-50 p-4">
        <h2 className="text-lg font-semibold text-red-900">Danger zone</h2>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            const confirmed = window.confirm(
              "Reset all demo data? This deletes leads, assignments, notifications, payments, subscriptions, quotas usage, and settings.",
            );
            if (confirmed) {
              void run("Reset demo data", () =>
                apiPost("/api/test-tools/reset", {}),
              );
            }
          }}
          className="inline-flex min-h-11 items-center rounded-lg bg-red-700 px-4 py-2 font-semibold text-white disabled:opacity-60"
        >
          Reset demo data
        </button>
      </section>
    </div>
  );
}
