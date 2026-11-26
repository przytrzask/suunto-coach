import { Option } from "effect";
import type { HtmlBuilder } from "foldkit/html";

import { Message } from "../../client/coach/message.js";
import type { CoachMessage } from "../../client/coach/message.js";
import type { CoachModel } from "../../client/coach/model.js";
import {
  Account,
  Connection,
  SIGN_IN_EMAIL_ID,
  SIGN_OUT_URL,
} from "../../client/coach/model.js";
import { accountCopy, signInNoticeText } from "./copy.js";
import * as styles from "./styles.js";

const signInForm = (
  account: typeof Account.SignedOut.Type,
  h: HtmlBuilder<CoachMessage>
) =>
  h.form(
    [h.Class(styles.signInCard), h.OnSubmit(Message.SubmittedEmail())],
    [
      h.h2([h.Class(styles.connectTitle)], [accountCopy.signInTitle]),
      h.p([h.Class(styles.connectText)], [accountCopy.signInText]),
      h.label(
        [h.For(SIGN_IN_EMAIL_ID), h.Class(styles.label)],
        [accountCopy.emailLabel]
      ),
      h.input([
        h.Id(SIGN_IN_EMAIL_ID),
        h.Type("email"),
        h.Name("email"),
        h.Autocomplete("email"),
        h.Required(true),
        h.Class(styles.control),
        h.Placeholder(accountCopy.emailPlaceholder),
        h.Value(account.email),
        h.Disabled(account.sending),
        h.OnInput((email) => Message.TypedEmail({ email })),
      ]),
      Option.match(account.refusal, {
        onNone: () => h.empty,
        onSome: (refusal) =>
          h.p([h.Class(styles.refusal), h.Role("alert")], [refusal]),
      }),
      h.button(
        [
          h.Type("submit"),
          h.Class(`${styles.button.primary} ${styles.signInActions}`),
          h.Disabled(account.sending),
        ],
        [account.sending ? accountCopy.sending : accountCopy.send]
      ),
    ]
  );

const linkSentView = (
  { email, expiresInMinutes }: typeof Account.LinkSent.Type,
  h: HtmlBuilder<CoachMessage>
) =>
  h.section(
    [h.Class(styles.signInCard), h.Role("status")],
    [
      h.h2([h.Class(styles.connectTitle)], [accountCopy.linkSentTitle]),
      h.p(
        [h.Class(styles.connectText)],
        [accountCopy.linkSentText(email, expiresInMinutes)]
      ),
      h.button(
        [
          h.Type("button"),
          h.Class(`${styles.button.secondary} ${styles.signInActions}`),
          h.OnClick(Message.ClickedUseDifferentEmail()),
        ],
        [accountCopy.differentEmail]
      ),
    ]
  );

export const signedInRow = (email: string, h: HtmlBuilder<CoachMessage>) =>
  h.div(
    [h.Class(styles.accountRow)],
    [
      h.span(
        [],
        [
          `${accountCopy.signedInAs} `,
          h.span([h.Class(styles.accountEmail)], [email]),
        ]
      ),
      h.form(
        [h.Method("post"), h.Action(SIGN_OUT_URL)],
        [
          h.button(
            [h.Type("submit"), h.Class(styles.button.secondary)],
            [accountCopy.signOut]
          ),
        ]
      ),
    ]
  );

export const signInNoticeView = (
  model: CoachModel,
  h: HtmlBuilder<CoachMessage>
) =>
  Option.match(model.signInNotice, {
    onNone: () => h.empty,
    onSome: (notice) =>
      h.p(
        [
          h.Class(
            notice === "signed-in" || notice === "signed-out"
              ? styles.banner.ok
              : styles.banner.warn
          ),
          h.Role("status"),
        ],
        [signInNoticeText[notice]]
      ),
  });

export const signedOutView = (
  model: CoachModel,
  h: HtmlBuilder<CoachMessage>
) =>
  Account.match(model.account, {
    Checking: () =>
      Connection.guards.Unreachable(model.connection)
        ? h.p([h.Class(styles.banner.warn)], [accountCopy.unreachable])
        : h.p([h.Class(styles.banner.neutral)], [accountCopy.checking]),
    LinkSent: (sent) => linkSentView(sent, h),
    SignedIn: () => h.empty,
    SignedOut: (account) => signInForm(account, h),
  });
