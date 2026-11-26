import * as Cloudflare from "@alchemy.run/cloudflare";

export const AuthDatabase = Cloudflare.D1.Database("auth-d1");
