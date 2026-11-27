import type { Rive } from "@rive-app/canvas-lite";
import wasmUrl from "@rive-app/canvas-lite/rive.wasm?url";
import { Effect } from "effect";

import rivUrl from "../../assets/coach-mascot.riv?url&no-inline";
import { MascotRuntimeUnavailable } from "./mascot-runtime-unavailable.js";
import type { Mood } from "./mood.js";

const STATE_MACHINE = "Mood";

const MOOD_PROPERTY = "mood";

const REDUCED_MOTION_SETTLE_MS = 400;

const SHADOW_STYLE = `
:host { position: relative; contain: strict; }
canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
:host([data-rive="ready"]) slot { visibility: hidden; }
`;

const prefersReducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export class CoachMascotElement extends HTMLElement {
  #mood: Mood = "idle";

  #rive: Rive | undefined;

  #canvas: HTMLCanvasElement | undefined;

  #lifetime: AbortController | undefined;

  #settle: number | undefined;

  constructor() {
    super();
    const shadow = this.attachShadow({ mode: "open" });
    const style = document.createElement("style");

    style.textContent = SHADOW_STYLE;
    shadow.append(style, document.createElement("slot"));
  }

  get mood(): Mood {
    return this.#mood;
  }

  set mood(next: Mood) {
    this.#mood = next;
    this.#applyMood();
  }

  connectedCallback() {
    const lifetime = new AbortController();

    this.#lifetime = lifetime;
    document.addEventListener(
      "visibilitychange",
      () => {
        this.#followVisibility();
      },
      { signal: lifetime.signal }
    );
    Effect.runFork(this.#load(), { signal: lifetime.signal });
  }

  disconnectedCallback() {
    this.#lifetime?.abort();
    this.#lifetime = undefined;
    window.clearTimeout(this.#settle);
    this.#rive?.cleanup();
    this.#rive = undefined;
    this.#canvas?.remove();
    this.#canvas = undefined;
    delete this.dataset.rive;
  }

  #load() {
    return Effect.tryPromise({
      catch: (cause) =>
        new MascotRuntimeUnavailable({
          cause,
          message:
            "The Rive runtime did not load, so the mascot keeps its fallback.",
        }),
      try: () => import("@rive-app/canvas-lite"),
    }).pipe(
      Effect.flatMap(({ Fit, Layout, Rive: RiveRuntime, RuntimeLoader }) =>
        Effect.sync(() => {
          RuntimeLoader.setWasmUrl(wasmUrl);

          const canvas = document.createElement("canvas");

          canvas.setAttribute("aria-hidden", "true");
          this.shadowRoot?.append(canvas);
          this.#canvas = canvas;
          this.#rive = new RiveRuntime({
            autoBind: true,
            autoplay: true,
            canvas,
            layout: new Layout({ fit: Fit.Contain }),
            onLoad: () => {
              this.#rive?.resizeDrawingSurfaceToCanvas();
              this.dataset.rive = "ready";
              this.#applyMood();
              this.#followVisibility();
            },
            onLoadError: () => {
              Effect.runFork(
                Effect.logWarning(
                  "coach-mascot: the Rive file did not load, so the mascot keeps its fallback."
                )
              );
            },
            src: rivUrl,
            stateMachine: STATE_MACHINE,
          });
        })
      ),
      Effect.catchTag("MascotRuntimeUnavailable", (unavailable) =>
        Effect.logWarning(unavailable.message)
      )
    );
  }

  #applyMood() {
    const rive = this.#rive;
    const mood = rive?.viewModelInstance?.enum(MOOD_PROPERTY);

    if (rive === undefined || mood === null || mood === undefined) {
      return;
    }

    mood.value = this.#mood;

    if (prefersReducedMotion()) {
      rive.play();
      window.clearTimeout(this.#settle);
      this.#settle = window.setTimeout(() => {
        rive.pause();
      }, REDUCED_MOTION_SETTLE_MS);
    }
  }

  #followVisibility() {
    if (document.hidden) {
      this.#rive?.stopRendering();
    } else {
      this.#rive?.startRendering();
    }
  }
}

export const defineCoachMascot = (tag: string) => {
  if (customElements.get(tag) === undefined) {
    customElements.define(tag, CoachMascotElement);
  }
};
