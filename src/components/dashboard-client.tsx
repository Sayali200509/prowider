"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { SERVICE_SEED } from "@/lib/config";
import type {
  AssignmentEvent,
  ProviderShell,
  ProvidersResponse,
} from "@/lib/dashboard-types";
import { ProviderSection } from "@/components/provider-section";

export function DashboardClient() {
  const [providers, setProviders] = useState<ProviderShell[]>([]);
  const [providersLoading, setProvidersLoading] = useState(true);
  const [providersError, setProvidersError] = useState<string | null>(null);
  const [qInput, setQInput] = useState("");
  const [appliedQ, setAppliedQ] = useState("");
  const [serviceId, setServiceId] = useState("all");
  const [refreshKey, setRefreshKey] = useState(0);
  const [statusMessage, setStatusMessage] = useState(
    "Connecting to live updates…",
  );
  const [announcement, setAnnouncement] = useState<string | null>(null);
  const [pendingAllocations, setPendingAllocations] = useState(0);
  const pollingRef = useRef<number | null>(null);

  const resetKey = `${appliedQ}|${serviceId}`;

  useEffect(() => {
    let cancelled = false;

    async function loadProviders() {
      setProvidersLoading(true);
      setProvidersError(null);

      try {
        const response = await fetch("/api/providers", { cache: "no-store" });
        if (!response.ok) {
          throw new Error("Failed to load providers");
        }
        const data = (await response.json()) as ProvidersResponse;
        if (!cancelled) {
          setProviders(data.providers);
          setPendingAllocations(data.pendingAllocations);
        }
      } catch {
        if (!cancelled) {
          setProvidersError("Unable to load providers.");
        }
      } finally {
        if (!cancelled) {
          setProvidersLoading(false);
        }
      }
    }

    void loadProviders();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let eventSource: EventSource | null = null;
    let watchdog: number | undefined;
    let connected = false;
    let pollingStarted = false;
    let lastAssignmentId = 0;

    const clearWatchdog = () => {
      if (watchdog !== undefined) {
        window.clearTimeout(watchdog);
        watchdog = undefined;
      }
    };

    const handleAssignments = (assignments: AssignmentEvent[]) => {
      if (assignments.length === 0) return;

      for (const assignment of assignments) {
        lastAssignmentId = Math.max(lastAssignmentId, assignment.assignmentId);
        setAnnouncement(`New lead received for ${assignment.providerName}`);
      }

      setRefreshKey((value) => value + 1);
    };

    const startPolling = () => {
      if (pollingStarted) return;
      pollingStarted = true;
      setStatusMessage("Live updates interrupted; polling every 3 seconds.");

      pollingRef.current = window.setInterval(() => {
        void (async () => {
          try {
            const response = await fetch(
              `/api/assignments/after?afterId=${lastAssignmentId}`,
              {
                cache: "no-store",
              },
            );
            if (!response.ok) return;
            const data = (await response.json()) as {
              assignments: AssignmentEvent[];
            };
            handleAssignments(data.assignments);
          } catch {
            // Keep polling; the next interval will retry.
          }
        })();
      }, 3000);
    };

    const armWatchdog = () => {
      clearWatchdog();
      watchdog = window.setTimeout(() => {
        if (!connected && !pollingStarted) {
          eventSource?.close();
          startPolling();
        }
      }, 8000);
    };

    void (async () => {
      try {
        const response = await fetch("/api/assignments/latest", {
          cache: "no-store",
        });
        if (response.ok) {
          const data = (await response.json()) as { lastId: number };
          lastAssignmentId = data.lastId;
        }
      } catch {
        // Start from zero; the stream server also starts at the latest id.
      }

      if (cancelled) return;

      if (typeof EventSource === "undefined") {
        startPolling();
        return;
      }

      eventSource = new EventSource("/api/stream");

      eventSource.addEventListener("open", () => {
        connected = true;
        clearWatchdog();
        setStatusMessage("Live updates connected.");
      });

      eventSource.addEventListener("lead-assigned", (event) => {
        const message = event as MessageEvent<string>;
        const assignment = JSON.parse(message.data) as AssignmentEvent;
        handleAssignments([assignment]);
      });

      eventSource.addEventListener("stream-error", () => {
        setStatusMessage("Live update stream reported an error; reconnecting.");
      });

      eventSource.onerror = () => {
        connected = false;
        setStatusMessage("Live updates reconnecting…");
        armWatchdog();

        if (eventSource && eventSource.readyState === EventSource.CLOSED) {
          eventSource.close();
          startPolling();
        }
      };

      armWatchdog();
    })();

    return () => {
      cancelled = true;
      clearWatchdog();
      eventSource?.close();
      if (pollingRef.current !== null) {
        window.clearInterval(pollingRef.current);
        pollingRef.current = null;
      }
    };
  }, []);

  function applySearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAppliedQ(qInput.trim());
    setStatusMessage("Filters applied.");
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <form
          onSubmit={applySearch}
          className="grid gap-4 md:grid-cols-[1fr_220px_auto] md:items-end"
        >
          <div className="space-y-2">
            <label
              htmlFor="dashboard-search"
              className="block text-sm font-semibold"
            >
              Search leads
            </label>
            <input
              id="dashboard-search"
              type="search"
              value={qInput}
              onChange={(event) => setQInput(event.target.value)}
              placeholder="Name, mobile, or city"
              className="min-h-11 w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>
          <div className="space-y-2">
            <label
              htmlFor="dashboard-service"
              className="block text-sm font-semibold"
            >
              Service
            </label>
            <select
              id="dashboard-service"
              value={serviceId}
              onChange={(event) => setServiceId(event.target.value)}
              className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            >
              <option value="all">All services</option>
              {SERVICE_SEED.map((service) => (
                <option key={service.id} value={service.id}>
                  {service.name}
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            className="inline-flex min-h-11 items-center justify-center rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white hover:bg-blue-800"
          >
            Apply
          </button>
        </form>
        <p className="mt-3 text-sm text-slate-700">
          Pending allocations:{" "}
          <span className="font-semibold">{pendingAllocations}</span>
        </p>
        <p aria-live="polite" className="mt-1 text-sm text-slate-700">
          {announcement ?? statusMessage}
        </p>
      </div>

      {providersLoading ? (
        <p className="rounded-xl border border-slate-200 bg-white p-4 text-slate-600">
          Loading providers…
        </p>
      ) : null}

      {providersError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">
          <p>{providersError}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-2 inline-flex min-h-11 items-center rounded-lg border border-red-300 px-3 py-1 font-semibold"
          >
            Retry
          </button>
        </div>
      ) : null}

      {!providersLoading && !providersError ? (
        <div className="grid gap-6">
          {providers.map((provider) => (
            <ProviderSection
              key={`${provider.id}:${resetKey}`}
              provider={provider}
              q={appliedQ}
              serviceId={serviceId}
              refreshKey={refreshKey}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}
