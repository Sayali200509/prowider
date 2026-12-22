import { prisma } from "@/lib/db";

export interface NotificationMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface NotificationDriver {
  send(message: NotificationMessage): Promise<void>;
}

export const FORCE_NOTIFICATION_FAILURE_KEY = "notifications.forceFailure";

class ConsoleNotificationDriver implements NotificationDriver {
  async send(message: NotificationMessage): Promise<void> {
    console.log(
      `[notification:console] to=${message.to} subject=${message.subject}\n${message.text}`,
    );
  }
}

class ResendNotificationDriver implements NotificationDriver {
  private readonly apiKey: string;
  private readonly from: string;

  constructor(apiKey: string) {
    this.apiKey = apiKey;
    this.from =
      process.env.RESEND_FROM_EMAIL ?? "Prowider <onboarding@resend.dev>";
  }

  async send(message: NotificationMessage): Promise<void> {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: this.from,
        to: [message.to],
        subject: message.subject,
        text: message.text,
        html: message.html,
      }),
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Resend request failed (${response.status}): ${body}`);
    }
  }
}

export function getNotificationDriver(): NotificationDriver {
  const mode = (process.env.NOTIFICATION_MODE ?? "console").toLowerCase();
  const resendApiKey = process.env.RESEND_API_KEY;

  if (mode === "resend" && resendApiKey) {
    return new ResendNotificationDriver(resendApiKey);
  }

  return new ConsoleNotificationDriver();
}

export async function sendNotification(
  message: NotificationMessage,
): Promise<void> {
  await getNotificationDriver().send(message);
}

export async function isForceNotificationFailure(): Promise<boolean> {
  if (process.env.FORCE_NOTIFICATION_FAILURE === "true") {
    return true;
  }

  const setting = await prisma.appSetting.findUnique({
    where: { key: FORCE_NOTIFICATION_FAILURE_KEY },
    select: { value: true },
  });

  return setting?.value === "true";
}

export async function setForceNotificationFailure(
  enabled: boolean,
): Promise<void> {
  await prisma.appSetting.upsert({
    where: { key: FORCE_NOTIFICATION_FAILURE_KEY },
    update: { value: enabled ? "true" : "false" },
    create: {
      key: FORCE_NOTIFICATION_FAILURE_KEY,
      value: enabled ? "true" : "false",
    },
  });
}
