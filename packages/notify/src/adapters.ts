import { type NotifyChannelConfig, redactSecrets } from "@dopusk/config";
import { TaskError, type WorkerLogger } from "@dopusk/core";
import type { RenderedNotification } from "./render";

export type FetchFn = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export interface NotificationAdapter {
  readonly kind: NotifyChannelConfig["adapter"];
  send: (notification: RenderedNotification, signal: AbortSignal) => Promise<void>;
}

export interface CreateAdapterOptions {
  readonly webhookUrl?: string;
  readonly fetch?: FetchFn;
  readonly logger?: WorkerLogger;
  readonly secretValues?: readonly string[];
  readonly requestTimeoutMs?: number;
}

const DEFAULT_WEBHOOK_TIMEOUT_MS = 10_000;

async function postJsonWebhook(
  webhookUrl: string,
  channelName: string,
  adapterName: "pachka" | "webhook",
  body: Record<string, unknown>,
  options: CreateAdapterOptions,
  signal: AbortSignal,
): Promise<void> {
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const timeoutMs = options.requestTimeoutMs ?? DEFAULT_WEBHOOK_TIMEOUT_MS;
  const secretValues = [...(options.secretValues ?? []), webhookUrl].filter(
    (value) => value.trim() !== "",
  );

  const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]);

  let response: Response;
  try {
    response = await fetchImpl(webhookUrl, {
      method: "POST",
      headers: {
        "content-type": "application/json; charset=utf-8",
      },
      body: JSON.stringify(body),
      signal: requestSignal,
    });
  } catch (error) {
    const rawMessage = error instanceof Error ? error.message : String(error);
    const safeDetail = redactSecrets(rawMessage, secretValues);
    throw new TaskError(
      "retryable",
      `Notification ${adapterName} request failed for channel "${channelName}": ${safeDetail}`,
      { code: "webhook_unreachable" },
    );
  }

  if (response.ok) {
    return;
  }

  const retryable = response.status === 408 || response.status === 429 || response.status >= 500;
  throw new TaskError(
    retryable ? "retryable" : "permanent",
    `Notification ${adapterName} returned HTTP ${response.status} for channel "${channelName}"`,
    { code: retryable ? "webhook_unavailable" : "webhook_rejected" },
  );
}

export function createNotificationAdapter(
  channel: NotifyChannelConfig,
  options: CreateAdapterOptions = {},
): NotificationAdapter {
  switch (channel.adapter) {
    case "none":
      return {
        kind: "none",
        send: async () => {},
      };
    case "log":
      return {
        kind: "log",
        send: async (notification) => {
          const logger = options.logger ?? {
            info: (message, details) => console.info(message, details),
            error: (message, details) => console.error(message, details),
          };
          logger.info("Notification sent", {
            event: notification.event,
            channel: notification.channel,
            locale: notification.locale,
            title: notification.title,
            body: notification.body,
            linkLabel: notification.linkLabel,
            link: notification.link,
          });
        },
      };
    case "pachka": {
      const webhookUrl = options.webhookUrl;
      if (!webhookUrl) {
        throw new TaskError(
          "permanent",
          `Missing webhook URL for pachka channel "${channel.name}"`,
          { code: "webhook_not_configured" },
        );
      }
      return {
        kind: "pachka",
        send: async (notification, signal) => {
          await postJsonWebhook(
            webhookUrl,
            channel.name,
            "pachka",
            {
              message: `**${notification.title}**\n${notification.body}\n${notification.linkLabel}: ${notification.link}`,
            },
            options,
            signal,
          );
        },
      };
    }
    case "webhook": {
      const webhookUrl = options.webhookUrl;
      if (!webhookUrl) {
        throw new TaskError(
          "permanent",
          `Missing webhook URL for webhook channel "${channel.name}"`,
          { code: "webhook_not_configured" },
        );
      }
      return {
        kind: "webhook",
        send: async (notification, signal) => {
          await postJsonWebhook(
            webhookUrl,
            channel.name,
            "webhook",
            {
              event: notification.event,
              channel: notification.channel,
              locale: notification.locale,
              title: notification.title,
              body: notification.body,
              linkLabel: notification.linkLabel,
              link: notification.link,
              message: notification.message,
              occurredAt: notification.occurredAt,
            },
            options,
            signal,
          );
        },
      };
    }
  }
}
