import * as Cloudflare from "@alchemy.run/cloudflare";
import * as RuntimeContext from "alchemy/RuntimeContext";
import { Effect, Layer } from "effect";

import { Mailer, MailerUnavailable } from "./mailer.js";
import type { SignInMail } from "./mailer.js";
import { SignInMailConfig, sendsFrom } from "./sign-in-mail-config.js";
import { SignInSenderMissing } from "./sign-in-sender-missing.js";
import { SignInSenderOutsideDomain } from "./sign-in-sender-outside-domain.js";

export const SignInEmail = Cloudflare.Email.SendEmail("SIGN_IN_EMAIL");

const SUBJECT = "Your Suunto Coach sign-in link";

const textOf = (mail: SignInMail) =>
  [
    "Open this link to sign in to Suunto Coach:",
    "",
    mail.link,
    "",
    `It works once, for ${mail.expiresInMinutes} minutes. If you did not ask for it, ignore this email.`,
  ].join("\n");

const escapeHtml = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

const htmlOf = (mail: SignInMail) =>
  `<p>Open this link to sign in to Suunto Coach:</p><p><a href="${escapeHtml(mail.link)}">Sign in to Suunto Coach</a></p><p>It works once, for ${mail.expiresInMinutes} minutes. If you did not ask for it, ignore this email.</p>`;

export const cloudflareMailerLayer = Layer.effect(
  Mailer,
  Effect.gen(function* makeCloudflareMailer() {
    const { sender, sendingDomain, zoneId } = yield* SignInMailConfig;

    if (!sendsFrom(sender, sendingDomain)) {
      return yield* Effect.die(
        new SignInSenderOutsideDomain({ sender, sendingDomain })
      );
    }

    yield* Cloudflare.Email.SendingSubdomain("SignInSendingDomain", {
      name: sendingDomain,
      previewEnabled: false,
      zoneId,
    });

    const email = yield* Cloudflare.Email.Send(yield* SignInEmail);

    return Mailer.of({
      sendSignInLink: (mail) =>
        email
          .send({
            from: sender,
            html: htmlOf(mail),
            subject: SUBJECT,
            text: textOf(mail),
            to: mail.to,
          })
          .pipe(
            Effect.asVoid,
            Effect.provide(RuntimeContext.RuntimeContext.phantom),
            Effect.mapError(
              (cause) =>
                new MailerUnavailable({
                  cause,
                  message: "Cloudflare Email could not send the sign-in link.",
                })
            )
          ),
    });
  })
).pipe(
  Layer.provide(
    SignInMailConfig.layer.pipe(
      Layer.catchCause(() =>
        Layer.effect(SignInMailConfig, Effect.die(new SignInSenderMissing()))
      )
    )
  ),
  Layer.provide(Cloudflare.Email.SendBinding)
);
