import { CustomElement } from "foldkit";
import type { HtmlBuilder } from "foldkit/html";

import type { Mood } from "../../client/coach/mood.js";
import { MoodSchema } from "../../client/coach/mood.js";
import * as styles from "./styles.js";

export const MASCOT_TAG = "coach-mascot";

export const coachMascot = CustomElement.define({
  events: {},
  properties: { mood: MoodSchema },
  tag: MASCOT_TAG,
});

export const mascotView = <Message>(
  h: HtmlBuilder<Message>,
  mood: Mood,
  size: keyof typeof styles.mascot
) => {
  const mascot = coachMascot.withMessage(h);

  return mascot(
    [
      h.Class(styles.mascot[size]),
      h.DataAttribute("mood", mood),
      mascot.Mood(mood),
    ],
    [h.span([h.Class(styles.mascotFallback), h.AriaHidden(true)], ["⏱"])]
  );
};
