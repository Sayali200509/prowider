import { RequestServiceForm } from "@/components/request-service-form";

export default function RequestServicePage() {
  return (
    <section className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">Request service</h1>
        <p className="max-w-2xl text-slate-600">
          Submit an enquiry and it will be distributed to the right providers
          automatically.
        </p>
      </div>
      <RequestServiceForm />
    </section>
  );
}
