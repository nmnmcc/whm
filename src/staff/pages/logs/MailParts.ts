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
  { logs }: StaffTexts,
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

/** A mail, below its subject. */
export const MailContent = <M>(
  h: Html.H<M>,
  { texts, words }: Reads,
  mail: StaffMailView,
  /** The page of the customer to whom it went, where that is not the one around it. */
  customer?: string,
) => {
  const { mails: own } = texts.logs;
  const state = mailStateOf(mail);
  return h.div.class("stack").children(
    Facts(h, [
      [own.to, mail.recipient],
      [own.date, Moment(h, words, mail.createdAt)],
      [own.state, Status(h, moods[state], own.states[state])],
    ]),
    state !== "sent" &&
      h.div.class(moods[state] === "bad" ? "notice notice-bad stack" : "notice stack").children(
        state === "withheld" && h.p(own.withheld),
        mail.error !== null && h.p(h.code(mail.error)),
        mail.returned !== null && h.p(h.code(mail.returned)),
        state !== "returned" &&
          h.div(
            state === "failed"
              ? LinkButton(h, { label: texts.titles.Failures, look: "text", href: StaffRoute.Failures.href() })
              : LinkButton(h, {
                  label: own.rules,
                  look: "text",
                  href: StaffRoute.Settings.href({ params: { section: "mails" } }),
                }),
          ),
      ),
    customer !== undefined && h.p(h.a.attr("href", customer).children(own.toCustomer)),
    h.div.class("card written").attr("lang", mail.language).children(mail.body),
  );
};
