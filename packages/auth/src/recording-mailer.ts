import { Context, Effect, Layer, Ref } from "effect";

import { Mailer } from "./mailer.js";
import type { SignInMail } from "./mailer.js";

export class RecordingMailer extends Context.Service<
  RecordingMailer,
  { readonly sent: Effect.Effect<readonly SignInMail[]> }
>()("@rat-stack/auth/RecordingMailer") {
  static readonly layer = Layer.unwrap(
    Effect.gen(function* makeRecordingMailer() {
      const sent = yield* Ref.make<readonly SignInMail[]>([]);

      return Layer.mergeAll(
        Layer.succeed(RecordingMailer, { sent: Ref.get(sent) }),
        Layer.succeed(Mailer, {
          sendSignInLink: (mail) => Ref.update(sent, (all) => [...all, mail]),
        })
      );
    })
  );
}
