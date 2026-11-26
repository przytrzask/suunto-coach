export {
  Auth,
  emailKey,
  authOptionsFor,
  normalizeEmail,
  type AuthInstance,
  type AuthLayerOptions,
  type AuthOptions,
} from "./auth.js";

export { AuthDatabase } from "./auth-database.js";

export { EmailThrottle, EmailThrottleUnavailable } from "./email-throttle.js";

export { Mailer, MailerUnavailable, type SignInMail } from "./mailer.js";

export { RecordingMailer } from "./recording-mailer.js";

export { EMAIL_LIMIT_PERIOD_SECONDS, SignInConfig } from "./sign-in-config.js";

export { signInLayer } from "./sign-in-layer.js";

export {
  cloudflareMailerLayer,
  SIGN_IN_EMAIL_BINDING,
  SignInEmail,
} from "./cloudflare-mailer.js";

export {
  cloudflareEmailThrottleLayer,
  EMAIL_THROTTLE_BINDING,
  SIGN_IN_EMAIL_LIMIT_NAMESPACE,
} from "./cloudflare-email-throttle.js";

export {
  SignInMailConfig,
  senderAddress,
  sendsFrom,
} from "./sign-in-mail-config.js";

export { SignInSenderOutsideDomain } from "./sign-in-sender-outside-domain.js";

export { SignInSendingDomain } from "./sign-in-sending-domain.js";

export { SignInSenderMissing } from "./sign-in-sender-missing.js";
