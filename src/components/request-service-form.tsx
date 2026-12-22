"use client";

import { useState, type FormEvent } from "react";
import { SERVICE_SEED } from "@/lib/config";

type FieldErrors = Partial<
  Record<
    "customerName" | "mobile" | "city" | "serviceId" | "description",
    string
  >
>;

interface LeadResponse {
  id?: number;
  status?: string;
  reason?: string | null;
  providerIds?: number[];
  error?: string;
  issues?: Array<{ path: string; message: string }>;
}

function errorId(field: string) {
  return `${field}-error`;
}

export function RequestServiceForm() {
  const [customerName, setCustomerName] = useState("");
  const [mobile, setMobile] = useState("");
  const [city, setCity] = useState("");
  const [serviceId, setServiceId] = useState("1");
  const [description, setDescription] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrors({});
    setMessage(null);
    setSubmitting(true);

    try {
      const response = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName,
          mobile,
          city,
          serviceId: Number(serviceId),
          description,
        }),
      });

      const data = (await response.json()) as LeadResponse;

      if (!response.ok) {
        const nextErrors: FieldErrors = {};

        if (data.issues) {
          for (const issue of data.issues) {
            const field = issue.path as keyof FieldErrors;
            if (field && !nextErrors[field]) {
              nextErrors[field] = issue.message;
            }
          }
        }

        if (
          !nextErrors.mobile &&
          data.error?.toLowerCase().includes("mobile")
        ) {
          nextErrors.mobile = data.error;
        }

        setErrors(nextErrors);
        setMessage(data.error ?? "Unable to submit the request.");

        window.setTimeout(() => {
          const firstInvalid = document.querySelector<HTMLElement>(
            '[aria-invalid="true"]',
          );
          firstInvalid?.focus();
        }, 0);
        return;
      }

      const statusText =
        data.status === "ASSIGNED"
          ? `Lead ${data.id} received and assigned to ${data.providerIds?.length ?? 3} providers.`
          : `Lead ${data.id} received and is pending allocation${data.reason ? `: ${data.reason}` : "."}`;

      setMessage(statusText);
      setCustomerName("");
      setMobile("");
      setCity("");
      setServiceId("1");
      setDescription("");
    } catch {
      setMessage("Unable to submit the request. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  const describedBy = (field: keyof FieldErrors) =>
    errors[field] ? errorId(field) : undefined;

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-5">
      <div className="space-y-2">
        <label htmlFor="customerName" className="block text-sm font-semibold">
          Customer Name
        </label>
        <input
          id="customerName"
          name="customerName"
          type="text"
          autoComplete="name"
          value={customerName}
          onChange={(event) => setCustomerName(event.target.value)}
          aria-invalid={Boolean(errors.customerName)}
          aria-describedby={describedBy("customerName")}
          className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
        />
        {errors.customerName ? (
          <p id={errorId("customerName")} className="text-sm text-red-700">
            {errors.customerName}
          </p>
        ) : null}
      </div>

      <div className="space-y-2">
        <label htmlFor="mobile" className="block text-sm font-semibold">
          Mobile Number
        </label>
        <input
          id="mobile"
          name="mobile"
          type="tel"
          autoComplete="tel"
          inputMode="tel"
          value={mobile}
          onChange={(event) => setMobile(event.target.value)}
          aria-invalid={Boolean(errors.mobile)}
          aria-describedby={describedBy("mobile")}
          className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
        />
        {errors.mobile ? (
          <p id={errorId("mobile")} className="text-sm text-red-700">
            {errors.mobile}
          </p>
        ) : null}
      </div>

      <div className="space-y-2">
        <label htmlFor="city" className="block text-sm font-semibold">
          City
        </label>
        <input
          id="city"
          name="city"
          type="text"
          autoComplete="address-level2"
          value={city}
          onChange={(event) => setCity(event.target.value)}
          aria-invalid={Boolean(errors.city)}
          aria-describedby={describedBy("city")}
          className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
        />
        {errors.city ? (
          <p id={errorId("city")} className="text-sm text-red-700">
            {errors.city}
          </p>
        ) : null}
      </div>

      <div className="space-y-2">
        <label htmlFor="serviceId" className="block text-sm font-semibold">
          Service Type
        </label>
        <select
          id="serviceId"
          name="serviceId"
          value={serviceId}
          onChange={(event) => setServiceId(event.target.value)}
          aria-invalid={Boolean(errors.serviceId)}
          aria-describedby={describedBy("serviceId")}
          className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
        >
          {SERVICE_SEED.map((service) => (
            <option key={service.id} value={service.id}>
              {service.name}
            </option>
          ))}
        </select>
        {errors.serviceId ? (
          <p id={errorId("serviceId")} className="text-sm text-red-700">
            {errors.serviceId}
          </p>
        ) : null}
      </div>

      <div className="space-y-2">
        <label htmlFor="description" className="block text-sm font-semibold">
          Description
        </label>
        <textarea
          id="description"
          name="description"
          rows={4}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          aria-invalid={Boolean(errors.description)}
          aria-describedby={describedBy("description")}
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
        />
        {errors.description ? (
          <p id={errorId("description")} className="text-sm text-red-700">
            {errors.description}
          </p>
        ) : null}
      </div>

      <button
        type="submit"
        disabled={submitting}
        className="inline-flex min-h-11 items-center rounded-lg bg-blue-700 px-5 py-2 font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {submitting ? "Submitting..." : "Submit request"}
      </button>

      <p aria-live="polite" className="text-sm font-medium text-slate-800">
        {message}
      </p>
    </form>
  );
}
