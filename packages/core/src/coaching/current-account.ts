import type { Option } from "effect";
import { Context } from "effect";

import type { Account } from "./account.js";

export class CurrentAccount extends Context.Service<
  CurrentAccount,
  Option.Option<Account>
>()("@rat-stack/core/CurrentAccount") {}
