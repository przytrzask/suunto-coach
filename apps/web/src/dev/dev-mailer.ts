import { Mailer } from "@rat-stack/auth";
import { Context, Effect, Layer, Option, Ref } from "effect";

export const DEV_SIGN_IN_LINK_PATH = "/dev/sign-in-link";

export class DevSignInLinks extends Context.Service<
  DevSignInLinks,
  {
    readonly latest: (email: string) => Effect.Effect<Option.Option<string>>;
  }
>()("@rat-stack/web/DevSignInLinks") {}

export const devMailerLayer = Layer.unwrap(
  Effect.gen(function* makeDevMailer() {
    const links = yield* Ref.make<ReadonlyMap<string, string>>(new Map());

    return Layer.mergeAll(
      Layer.succeed(
        Mailer,
        Mailer.of({
          sendSignInLink: (mail) =>
            Ref.update(
              links,
              (all) => new Map([...all, [mail.to, mail.link]])
            ).pipe(
              Effect.andThen(
                Effect.logInfo(`Development sign-in link: ${mail.link}`).pipe(
                  Effect.annotateLogs({ to: mail.to })
                )
              )
            ),
        })
      ),
      Layer.succeed(
        DevSignInLinks,
        DevSignInLinks.of({
          latest: (email) =>
            Ref.get(links).pipe(
              Effect.map((all) =>
                Option.fromNullishOr(all.get(email.trim().toLowerCase()))
              )
            ),
        })
      )
    );
  })
);
