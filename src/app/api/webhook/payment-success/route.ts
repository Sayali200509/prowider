import { handlePaymentWebhook } from "@/lib/payments/webhook";

export async function POST(request: Request) {
  const rawBody = await request.text();
  const signatureHeader = request.headers.get("x-signature");
  const result = await handlePaymentWebhook({ rawBody, signatureHeader });

  return Response.json(result.body, { status: result.httpStatus });
}
