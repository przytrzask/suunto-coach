import { DateTime, Effect, Schema } from "effect";
import {
  Rendered,
  Responded,
  renderToString,
} from "foldkit/experimental/server";

import {
  CoachFlags,
  SignInNoticeSchema,
  SuuntoNoticeSchema,
} from "./client/coach/model.js";
import { init } from "./client/coach/update.js";
import { view } from "./features/coach/view.js";
import { WebsiteBindings } from "./server/website-bindings.js";

export { renderDocument } from "foldkit/experimental/server";

export const prerenderPaths: readonly string[] = [];

export const SUUNTO_CONNECT_PATH = "/suunto/connect";

const backendPrefixes = ["/rpc", "/suunto/", "/auth/", "/plans/"];

const isBackendPath = (pathname: string) =>
  backendPrefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(prefix)
  );

export const renderCoachPage = Effect.fn("coach.renderPage")(
  function* renderCoachPage(request: Request) {
    const { pathname, searchParams } = new URL(request.url);

    if (isBackendPath(pathname)) {
      const bindings = yield* WebsiteBindings;

      return Responded(yield* bindings.forward(request));
    }

    if (pathname !== "/") {
      return Responded(new Response("Not found", { status: 404 }));
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return Responded(
        new Response("The coach page accepts GET or HEAD", {
          headers: { Allow: "GET, HEAD" },
          status: 405,
        })
      );
    }

    const today = DateTime.formatIsoDateUtc(yield* DateTime.now);

    const application = yield* renderToString(
      { Flags: CoachFlags, init, view },
      {
        flags: {
          connectUrl: SUUNTO_CONNECT_PATH,
          signInNotice: Schema.decodeUnknownOption(SignInNoticeSchema)(
            searchParams.get("signin")
          ),
          suuntoNotice: Schema.decodeUnknownOption(SuuntoNoticeSchema)(
            searchParams.get("suunto")
          ),
          today,
        },
      }
    );

    return Rendered(application, {
      headers: { "cache-control": "private, no-store" },
    });
  }
);

export const renderPage = (request: Request) =>
  Effect.runPromise(
    renderCoachPage(request).pipe(Effect.provide(WebsiteBindings.layer))
  );
