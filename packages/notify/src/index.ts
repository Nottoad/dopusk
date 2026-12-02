export {
  type CreateAdapterOptions,
  createNotificationAdapter,
  type FetchFn,
  type NotificationAdapter,
} from "./adapters";
export { escapeHtml, type RenderedEmail, renderEmail } from "./email";
export {
  isNotificationEventName,
  NOTIFICATION_EVENTS,
  type NotificationEventName,
  type NotificationPayloadMap,
  type NotifyEventInput,
  notificationPayloadSchemas,
  parseNotificationPayload,
} from "./events";
export {
  type CreateNotifyHandlerDeps,
  createNotifyOutboxHandler,
  type NotifyMetricLabels,
  type NotifyMetricsRecorder,
} from "./handler";
export {
  createNotifier,
  type Notifier,
  type NotifyDeps,
  type NotifyResult,
  notify,
} from "./notify";
export {
  type RenderedNotification,
  type RenderNotificationInput,
  renderNotification,
} from "./render";
export {
  type CreateSmtpSenderOptions,
  classifySmtpError,
  createSmtpSender,
  type EmailMessage,
  type EmailSender,
  type SmtpSenderConfig,
} from "./smtp";
