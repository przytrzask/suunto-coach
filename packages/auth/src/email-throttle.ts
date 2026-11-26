import { Clock, Context, Effect, Layer, Ref } from "effect";

import type { EmailThrottleUnavailable } from "./email-throttle-unavailable.js";

export { EmailThrottleUnavailable } from "./email-throttle-unavailable.js";

export class EmailThrottle extends Context.Service<
  EmailThrottle,
  {
    readonly allow: (
      emailKey: string
    ) => Effect.Effect<boolean, EmailThrottleUnavailable>;
  }
>()("@rat-stack/auth/EmailThrottle") {
  static memoryLayer(limit: number, periodSeconds: number) {
    return Layer.effect(
      EmailThrottle,
      Effect.gen(function* makeMemoryEmailThrottle() {
        const seen = yield* Ref.make<ReadonlyMap<string, readonly number[]>>(
          new Map()
        );

        const allow = Effect.fnUntraced(function* allow(emailKey: string) {
          const now = yield* Clock.currentTimeMillis;
          const windowStart = now - periodSeconds * 1000;

          return yield* Ref.modify(seen, (all) => {
            const recent = (all.get(emailKey) ?? []).filter(
              (at) => at > windowStart
            );

            const allowed = recent.length < limit;

            const next = new Map([
              ...all,
              [emailKey, allowed ? [...recent, now] : recent],
            ]);

            return [allowed, next];
          });
        });

        return EmailThrottle.of({ allow });
      })
    );
  }
}
