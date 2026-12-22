import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const POLL_INTERVAL_MS = 1000;
const HEARTBEAT_EVERY_TICKS = 15;

function parseCursor(value: string | null): number | null {
  if (!value) return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const parsedCursor =
    parseCursor(request.headers.get("last-event-id")) ??
    parseCursor(url.searchParams.get("lastEventId"));

  let lastId: number;
  if (parsedCursor !== null) {
    lastId = parsedCursor;
  } else {
    const latest = await prisma.leadAssignment.aggregate({
      _max: { id: true },
    });
    lastId = latest._max.id ?? 0;
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      let tick = 0;

      const send = async () => {
        if (closed) return;

        try {
          const assignments = await prisma.leadAssignment.findMany({
            where: { id: { gt: lastId } },
            orderBy: { id: "asc" },
            take: 100,
            include: {
              provider: { select: { id: true, name: true } },
              lead: {
                include: { service: { select: { id: true, name: true } } },
              },
            },
          });

          for (const assignment of assignments) {
            const payload = {
              assignmentId: assignment.id,
              leadId: assignment.lead.id,
              providerId: assignment.provider.id,
              providerName: assignment.provider.name,
              customerName: assignment.lead.customerName,
              mobile: assignment.lead.mobile,
              city: assignment.lead.city,
              serviceId: assignment.lead.service.id,
              serviceName: assignment.lead.service.name,
              assignedAt: assignment.assignedAt,
            };

            controller.enqueue(
              encoder.encode(
                `id: ${assignment.id}\nevent: lead-assigned\ndata: ${JSON.stringify(payload)}\n\n`,
              ),
            );
            lastId = assignment.id;
          }

          if (assignments.length === 0 && tick % HEARTBEAT_EVERY_TICKS === 0) {
            controller.enqueue(encoder.encode(": ping\n\n"));
          }

          tick += 1;
        } catch {
          controller.enqueue(
            encoder.encode(
              'event: stream-error\ndata: {"error":"poll failed"}\n\n',
            ),
          );
        }
      };

      await send();

      const interval = setInterval(() => {
        void send();
      }, POLL_INTERVAL_MS);

      request.signal.addEventListener("abort", () => {
        closed = true;
        clearInterval(interval);
        try {
          controller.close();
        } catch {
          // Controller already closed.
        }
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
