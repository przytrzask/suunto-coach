import { Context } from "effect";

export interface Caller {
  readonly headers: Headers;
  readonly origin: string;
}

export class SignInCaller extends Context.Service<SignInCaller, Caller>()(
  "@rat-stack/core/SignInCaller"
) {}
