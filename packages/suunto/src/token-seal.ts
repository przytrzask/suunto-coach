import type { AthleteId } from "@rat-stack/core/contracts";
import { Effect, Redacted, Schema } from "effect";
import * as Aead from "effect/crypto/Aead";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Base64Url from "effect/encoding/Base64Url";

import { SuuntoConfig } from "./suunto-config.js";

export const SuuntoTokensSchema = Schema.Struct({
  accessToken: Schema.NonEmptyString,
  clientId: Schema.NonEmptyString,
  expiresAt: Schema.Int,
  refreshToken: Schema.optionalKey(Schema.NonEmptyString),
});

export type SuuntoTokens = typeof SuuntoTokensSchema.Type;

const SEAL_VERSION = "v1";

const NONCE_BYTES = 12;

const KEY_BYTES = 32;

export class TokenSealBroken extends Schema.TaggedError<
  TokenSealBroken,
  { readonly brand: unique symbol }
>()("TokenSealBroken", { cause: Schema.Defect() }) {
  override readonly message =
    "Stored Suunto tokens could not be sealed or opened. Check SUUNTO_TOKEN_KEY is a base64url 32-byte key and unchanged since the tokens were stored.";
}

const decodeBytes = (input: string) =>
  Effect.fromResult(Base64Url.decode(input)).pipe(
    Effect.mapError((cause) => new TokenSealBroken({ cause }))
  );

const TokensJson = Schema.fromJsonString(SuuntoTokensSchema);

const aadFor = (athlete: AthleteId) =>
  new TextEncoder().encode(JSON.stringify(athlete));

export const tokenSeal = Effect.gen(function* makeTokenSeal() {
  const config = yield* SuuntoConfig;
  const aead = yield* Aead.Aead;
  const random = yield* SecureRandom.SecureRandom;

  const key = yield* decodeBytes(Redacted.value(config.tokenKey)).pipe(
    Effect.filterOrFail(
      (bytes) => bytes.length === KEY_BYTES,
      (bytes) =>
        new TokenSealBroken({
          cause: `SUUNTO_TOKEN_KEY decodes to ${bytes.length} bytes, expected ${KEY_BYTES}`,
        })
    ),
    Effect.flatMap((bytes) => Aead.key(Aead.aes256Gcm, bytes)),
    Effect.mapError((cause) => new TokenSealBroken({ cause }))
  );

  const seal = Effect.fn("TokenSeal.seal")(function* seal(
    athlete: AthleteId,
    tokens: SuuntoTokens
  ) {
    const plaintext = yield* Schema.encodeEffect(TokensJson)(tokens).pipe(
      Effect.mapError((cause) => new TokenSealBroken({ cause }))
    );

    const nonce = yield* random.randomBytes(NONCE_BYTES);

    const sealed = yield* aead
      .encrypt(key, new TextEncoder().encode(plaintext), {
        aad: aadFor(athlete),
        nonce,
      })
      .pipe(Effect.mapError((cause) => new TokenSealBroken({ cause })));

    return [
      SEAL_VERSION,
      Base64Url.encode(nonce),
      Base64Url.encode(sealed),
    ].join(".");
  });

  const open = Effect.fn("TokenSeal.open")(function* open(
    athlete: AthleteId,
    stored: string
  ) {
    const [version, nonceText, sealedText] = stored.split(".");

    if (
      version !== SEAL_VERSION ||
      nonceText === undefined ||
      sealedText === undefined
    ) {
      return yield* new TokenSealBroken({
        cause: `unknown token seal format ${version ?? ""}`,
      });
    }

    const nonce = yield* decodeBytes(nonceText);
    const sealed = yield* decodeBytes(sealedText);

    const plaintext = yield* aead
      .decrypt(key, sealed, { aad: aadFor(athlete), nonce })
      .pipe(Effect.mapError((cause) => new TokenSealBroken({ cause })));

    return yield* Schema.decodeEffect(TokensJson)(
      new TextDecoder().decode(plaintext)
    ).pipe(Effect.mapError((cause) => new TokenSealBroken({ cause })));
  });

  return { open, seal };
});
