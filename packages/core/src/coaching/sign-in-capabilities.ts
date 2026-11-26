import { implement } from "@rat-stack/capability/implement";
import { Effect, Option } from "effect";

import {
  accountStatusContract,
  completeSignInContract,
  requestSignInLinkContract,
  signOutContract,
} from "../contracts.js";
import { AccountStatusSchema, SIGN_IN_VERIFY_PATH } from "./account.js";
import {
  CurrentAccount,
  SessionCookieJar,
  SignIn,
  SignInCaller,
} from "./ports.js";

export const requestSignInLink = implement(
  requestSignInLinkContract,
  ({ email }) =>
    Effect.gen(function* handleRequestSignInLink() {
      const caller = yield* SignInCaller;
      const verifyUrl = new URL(SIGN_IN_VERIFY_PATH, caller.origin).toString();

      const { expiresInMinutes } = yield* (yield* SignIn).requestLink(
        email,
        verifyUrl,
        caller
      );

      return { expiresInMinutes, sent: true as const };
    })
);

export const accountStatus = implement(accountStatusContract, () =>
  Effect.gen(function* handleAccountStatus() {
    const account = yield* CurrentAccount;

    return Option.match(account, {
      onNone: () => AccountStatusSchema.cases.SignedOut.make({}),
      onSome: ({ email }) => AccountStatusSchema.cases.SignedIn.make({ email }),
    });
  })
);

export const completeSignIn = implement(completeSignInContract, ({ token }) =>
  Effect.gen(function* handleCompleteSignIn() {
    const caller = yield* SignInCaller;
    const cookies = yield* (yield* SignIn).complete(token, caller);

    yield* (yield* SessionCookieJar).set(cookies);

    return { signedIn: true as const };
  })
);

export const signOut = implement(signOutContract, () =>
  Effect.gen(function* handleSignOut() {
    const caller = yield* SignInCaller;
    const cookies = yield* (yield* SignIn).signOut(caller);

    yield* (yield* SessionCookieJar).set(cookies);

    return { signedIn: false as const };
  })
);

export const accountCapabilities = [requestSignInLink, accountStatus] as const;
