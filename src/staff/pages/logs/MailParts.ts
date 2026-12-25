/** The mails that went out, as lists and one by one. The pages of a customer show theirs in the same way. */
import type { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import type { IconName } from "#components/Icon";
import { Status, Facts, Moment, type Mood } from "#components/Show";
import type { Wording } from "#components/Words";
import { type MailState, mailStateOf, type StaffMailEntry, type StaffMailView } from "#domain/Mail";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { StaffRoute } from "../../routes.ts";

interface Reads {
  readonly words: Wording;
  readonly texts: StaffTexts;
}

const moods: Readonly<Record<MailState, Mood>> = { sent: "good", returned: "bad", failed: "bad", withheld: "quiet" };
const icons: Readonly<Record<MailState, IconName>> = {
  sent: "check",
  returned: "undo",
  failed: "warning",
  withheld: "suspend",
};

/** Whether a mail has gone out. */
export const MailBadge = <M>(
  h: Html.H<M>,
  { logs }: Pick<StaffTexts, "logs">,
  mail: Pick<StaffMailEntry, "error" | "returned" | "sentAt">,
) => {
  const state = mailStateOf(mail);
  return Status(h, moods[state], logs.mails.states[state]);
};

/** The line of a mail in a list. What went well needs no word. */
export const mailLine = ({ logs }: StaffTexts, mail: StaffMailEntry) => {
  const state = mailStateOf(mail);
  return {
    id: mail.id,
    title: mail.subject,
    about: [mail.recipient, state === "sent" ? "" : logs.mails.states[state]],
    createdAt: mail.createdAt,
    icon: icons[state],
    isBad: moods[state] === "bad",
  };
};

/** What stands against a mail that nobody has got. */
export const MailTrouble = <M>(h: Html.H<M>, { texts }: Reads, mail: StaffMailView) => {
  const { mails: own } = texts.logs;
  const state = mailStateOf(mail);
  return (
    state !== "sent" &&
    h.div.class(moods[state] === "bad" ? "notice notice-bad stack" : "notice stack").children(
      state === "withheld" && h.p(own.withheld),
      mail.error !== null && h.p(h.code(mail.error)),
      mail.returned !== null && h.p(h.code(mail.returned)),
      state !== "returned" &&
        h.div(
          state === "failed"
            ? LinkButton(h, { label: texts.titles.Failure, look: "text", href: StaffRoute.Health.href() })
            : LinkButton(h, {
                label: own.rules,
                look: "text",
                href: StaffRoute.Settings.href({ params: { section: "mails" } }),
              }),
        ),
    )
  );
};

/** What a mail says. */
export const MailText = <M>(h: Html.H<M>, { body, language }: Pick<StaffMailView, "body" | "language">) =>
  h.div.class("card written").attr("lang", language).children(body);

/** A mail, below its subject. */
export const MailContent = <M>(h: Html.H<M>, reads: Reads, mail: StaffMailView) => {
  const { texts, words } = reads;
  return h.div.class("stack").children(
    Facts(h, [
      [texts.logs.mails.to, mail.recipient],
      [texts.logs.when, Moment(h, words, mail.createdAt)],
      [texts.logs.calls.result, MailBadge(h, texts, mail)],
    ]),
    MailTrouble(h, reads, mail),
    MailText(h, mail),
  );
};
