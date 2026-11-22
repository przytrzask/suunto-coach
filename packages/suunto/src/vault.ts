import type { AthleteId } from "@rat-stack/core/contracts";
import { AthleteIdSchema } from "@rat-stack/core/contracts";
import { Context, Effect, Layer, Ref, Schema } from "effect";

import type { SuuntoVaultUnavailable } from "./vault-unavailable.js";

export { SuuntoVaultUnavailable } from "./vault-unavailable.js";

export const PendingSignInSchema = Schema.Struct({
  athlete: AthleteIdSchema,
  clientId: Schema.NonEmptyString,
  expiresAt: Schema.Int,
  redirectUri: Schema.NonEmptyString,
  verifier: Schema.NonEmptyString,
});

export type PendingSignIn = typeof PendingSignInSchema.Type;

type VaultEffect<A> = Effect.Effect<A, SuuntoVaultUnavailable>;

export class SuuntoVault extends Context.Service<
  SuuntoVault,
  {
    readonly clientFor: (
      redirectUri: string
    ) => VaultEffect<string | undefined>;
    readonly saveClient: (
      redirectUri: string,
      clientId: string
    ) => VaultEffect<void>;
    readonly savePending: (
      state: string,
      pending: PendingSignIn
    ) => VaultEffect<void>;
    readonly takePending: (
      state: string
    ) => VaultEffect<PendingSignIn | undefined>;
    readonly sealedTokens: (
      athlete: AthleteId
    ) => VaultEffect<string | undefined>;
    readonly saveSealedTokens: (
      athlete: AthleteId,
      sealed: string
    ) => VaultEffect<void>;
    readonly forgetTokens: (athlete: AthleteId) => VaultEffect<void>;
    readonly saveToolCatalog: (catalog: string) => VaultEffect<void>;
  }
>()("@rat-stack/suunto/SuuntoVault") {}

export const memorySuuntoVaultLayer = Layer.effect(
  SuuntoVault,
  Effect.gen(function* makeMemorySuuntoVault() {
    const clients = yield* Ref.make(new Map<string, string>());
    const pending = yield* Ref.make(new Map<string, PendingSignIn>());
    const tokens = yield* Ref.make(new Map<AthleteId, string>());
    const catalogs = yield* Ref.make<readonly string[]>([]);

    return SuuntoVault.of({
      clientFor: (redirectUri) =>
        Ref.get(clients).pipe(Effect.map((all) => all.get(redirectUri))),
      forgetTokens: (athlete) =>
        Ref.update(tokens, (all) => {
          const next = new Map(all);
          next.delete(athlete);

          return next;
        }),
      saveClient: (redirectUri, clientId) =>
        Ref.update(clients, (all) => new Map(all).set(redirectUri, clientId)),
      savePending: (state, signIn) =>
        Ref.update(pending, (all) => new Map(all).set(state, signIn)),
      saveSealedTokens: (athlete, sealed) =>
        Ref.update(tokens, (all) => new Map(all).set(athlete, sealed)),
      saveToolCatalog: (catalog) =>
        Ref.update(catalogs, (all) => [...all, catalog]),
      sealedTokens: (athlete) =>
        Ref.get(tokens).pipe(Effect.map((all) => all.get(athlete))),
      takePending: (state) =>
        Ref.modify(pending, (all) => {
          const next = new Map(all);
          next.delete(state);

          return [all.get(state), next] as const;
        }),
    });
  })
);
