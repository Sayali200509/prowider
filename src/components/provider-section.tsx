"use client";

import { useEffect, useState } from "react";
import { QUOTA_TIME_ZONE } from "@/lib/config";
import type {
  ProviderLeadsResponse,
  ProviderShell,
} from "@/lib/dashboard-types";

interface ProviderSectionProps {
  provider: ProviderShell;
  q: string;
  serviceId: string;
  refreshKey: number;
}

function formatDate(value: string): string {
  return new Date(value).toLocaleString("en-IN", {
    timeZone: QUOTA_TIME_ZONE,
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function ProviderSection({
  provider,
  q,
  serviceId,
  refreshKey,
}: ProviderSectionProps) {
  const [data, setData] = useState<ProviderLeadsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      setLoading(true);
      setError(null);

      const params = new URLSearchParams({ page: String(page) });
      if (q) params.set("q", q);
      if (serviceId && serviceId !== "all") params.set("serviceId", serviceId);

      try {
        const response = await fetch(
          `/api/providers/${provider.id}/leads?${params.toString()}`,
          {
            signal: controller.signal,
          },
        );

        if (!response.ok) {
          throw new Error("Failed to load provider leads");
        }

        const payload = (await response.json()) as ProviderLeadsResponse;
        setData(payload);
      } catch (fetchError) {
        if (
          fetchError instanceof DOMException &&
          fetchError.name === "AbortError"
        ) {
          return;
        }
        setError("Unable to load leads for this provider.");
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void load();

    return () => controller.abort();
  }, [provider.id, q, serviceId, page, refreshKey, retryKey]);

  const stats = data?.provider;
  const services = stats?.services ?? provider.services;
  const leads = data?.leads;

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">{provider.name}</h2>
          <p className="text-sm text-slate-600">
            {provider.isActive ? "Active" : "Inactive"}
            {stats ? ` · ${stats.monthKey}` : ""}
          </p>
        </div>
        {loading ? <p className="text-sm text-slate-500">Refreshing…</p> : null}
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <div className="rounded-lg bg-slate-50 p-3">
          <dt className="text-slate-500">Services</dt>
          <dd className="font-semibold">{services.join(", ") || "None"}</dd>
        </div>
        <div className="rounded-lg bg-slate-50 p-3">
          <dt className="text-slate-500">Monthly quota</dt>
          <dd className="font-semibold">{stats ? stats.quotaLimit : "—"}</dd>
        </div>
        <div className="rounded-lg bg-slate-50 p-3">
          <dt className="text-slate-500">Leads this month</dt>
          <dd className="font-semibold">{stats ? stats.used : "—"}</dd>
        </div>
        <div className="rounded-lg bg-slate-50 p-3">
          <dt className="text-slate-500">Remaining quota</dt>
          <dd className="font-semibold">
            {stats ? stats.remainingQuota : "—"}
          </dd>
        </div>
      </dl>

      <p className="mt-3 text-sm text-slate-600">
        Total leads received:{" "}
        <span className="font-semibold">
          {stats ? stats.totalLeadsReceived : "—"}
        </span>
      </p>

      {error ? (
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <p>{error}</p>
          <button
            type="button"
            onClick={() => setRetryKey((value) => value + 1)}
            className="mt-2 inline-flex min-h-11 items-center rounded-lg border border-red-300 px-3 py-1 font-semibold"
          >
            Retry
          </button>
        </div>
      ) : null}

      {!error && !data ? (
        <p className="mt-4 text-sm text-slate-600">Loading leads…</p>
      ) : null}

      {data ? (
        <>
          {leads && leads.items.length === 0 ? (
            <p className="mt-4 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
              No leads match the current filters.
            </p>
          ) : null}

          {leads && leads.items.length > 0 ? (
            <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <caption className="sr-only">
                  Leads received by {provider.name}
                </caption>
                <thead className="bg-slate-50 text-left">
                  <tr>
                    <th scope="col" className="px-3 py-2 font-semibold">
                      Customer
                    </th>
                    <th scope="col" className="px-3 py-2 font-semibold">
                      Mobile
                    </th>
                    <th scope="col" className="px-3 py-2 font-semibold">
                      City
                    </th>
                    <th scope="col" className="px-3 py-2 font-semibold">
                      Service
                    </th>
                    <th scope="col" className="px-3 py-2 font-semibold">
                      Description
                    </th>
                    <th scope="col" className="px-3 py-2 font-semibold">
                      Date received
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {leads.items.map((lead) => (
                    <tr key={lead.assignmentId}>
                      <td className="px-3 py-2">{lead.customerName}</td>
                      <td className="px-3 py-2">{lead.mobile}</td>
                      <td className="px-3 py-2">{lead.city}</td>
                      <td className="px-3 py-2">{lead.serviceName}</td>
                      <td className="max-w-xs px-3 py-2">
                        {lead.description || "—"}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        {formatDate(lead.receivedAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          {leads ? (
            <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
              <button
                type="button"
                disabled={leads.page <= 1}
                onClick={() => setPage((value) => Math.max(1, value - 1))}
                className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-3 py-1 font-semibold disabled:cursor-not-allowed disabled:opacity-50"
              >
                Previous
              </button>
              <span>
                Page {leads.page} of {leads.totalPages} ({leads.total} leads)
              </span>
              <button
                type="button"
                disabled={leads.page >= leads.totalPages}
                onClick={() => setPage((value) => value + 1)}
                className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-3 py-1 font-semibold disabled:cursor-not-allowed disabled:opacity-50"
              >
                Next
              </button>
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
