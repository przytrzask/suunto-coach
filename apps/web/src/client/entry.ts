import { Runtime } from "foldkit";

import { view } from "../features/coach/view.js";
import { CoachClient } from "./coach/coach-client.js";
import { Message } from "./coach/message.js";
import { CoachFlags, Model } from "./coach/model.js";
import { browserInit, update } from "./coach/update.js";

import "./coach.css";

const application = Runtime.makeApplication({
  Flags: CoachFlags,
  Model,
  container: document.querySelector("#root"),
  devTools: import.meta.env.DEV ? { Message } : false,
  init: browserInit,
  resources: CoachClient.layer,
  update,
  view,
});

Runtime.hydrate(application);
