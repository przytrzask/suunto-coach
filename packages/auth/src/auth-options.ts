import type { BetterAuthInstance } from "@alchemy.run/better-auth";
import { magicLink } from "better-auth/plugins/magic-link";

export interface MagicLinkRequest {
  readonly email: string;
  readonly metadata?: unknown;
  readonly token: string;
}

export interface AuthSettings {
  readonly linkMinutes: number;
  readonly sendMagicLink: (request: MagicLinkRequest) => Promise<void>;
  readonly sessionDays: number;
}

const SECONDS_PER_MINUTE = 60;

const SECONDS_PER_DAY = 86_400;

const ownOrigin = (request?: Request) =>
  request === undefined ? [] : [new URL(request.url).origin];

export interface AuthOptions {
  readonly advanced: {
    readonly ipAddress: { readonly ipAddressHeaders: string[] };
  };
  readonly basePath: "/auth";
  readonly emailAndPassword: { readonly enabled: false };
  readonly plugins: [ReturnType<typeof magicLink>];
  readonly rateLimit: { readonly enabled: true; readonly storage: "database" };
  readonly session: { readonly expiresIn: number; readonly updateAge: number };
  readonly trustedOrigins: (request?: Request) => string[];
}

export const authOptionsFor = (settings: AuthSettings): AuthOptions => ({
  advanced: { ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] } },
  basePath: "/auth",
  emailAndPassword: { enabled: false },
  plugins: [
    magicLink({
      expiresIn: settings.linkMinutes * SECONDS_PER_MINUTE,
      sendMagicLink: settings.sendMagicLink,
      storeToken: "hashed",
    }),
  ],
  rateLimit: { enabled: true, storage: "database" },
  session: {
    expiresIn: settings.sessionDays * SECONDS_PER_DAY,
    updateAge: SECONDS_PER_DAY,
  },
  trustedOrigins: ownOrigin,
});

export type AuthInstance = BetterAuthInstance<AuthOptions>;
