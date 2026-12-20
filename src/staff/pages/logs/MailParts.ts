/** The mails that went out, as lists and one by one. The pages of a customer show theirs in the same way. */
import type { Html } from "effect/ui/html";

import { Badge, Facts, Moment } from "#components/Show";
import { Table } from "#components/Table";
import type { Wording } from "#components/Words";
import type { StaffMailEntry, StaffMailView } from "#domain/Mail";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

interface Reads {
  readonly words: Wording;
  readonly texts: StaffTexts;
}

/** Whether a mail has gone out. */
export const MailBadge = <M>(
  h: Html.H<M>,
  { logs }: StaffTexts,
  { error, sentAt }: Pick<StaffMailEntry, "error" | "sentAt">,
) =>
  sentAt !== null
    ? Badge(h, "good", logs.mails.sent)
    : error !== null
      ? Badge(h, "bad", logs.mails.failed)
      : Badge(h, "quiet", logs.mails.withheld);

export const MailTable = <M>(
  h: Html.H<M>,
  { texts, words }: Reads,
  mails: ReadonlyArray<StaffMailEntry>,
  href: (mail: StaffMailEntry) => string,
) => {
  const { mails: own } = texts.logs;
  return Table(h, words, {
    rows: mails,
    key: ({ id }) => id,
    columns: [
      { name: own.subject, cell: (mail) => h.a.attr("href", href(mail)).children(mail.subject) },
      { name: own.to, cell: ({ recipient }) => recipient },
      { name: own.date, cell: ({ createdAt }) => Moment(h, words, createdAt) },
      { name: own.state, cell: (mail) => MailBadge(h, texts, mail) },
    ],
  });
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
  return h.div.class("stack").children(
    Facts(h, [
      [own.to, mail.recipient],
      [own.date, Moment(h, words, mail.createdAt)],
      [own.state, MailBadge(h, texts, mail)],
      [own.error, mail.error],
    ]),
    customer !== undefined && h.p(h.a.attr("href", customer).children(own.toCustomer)),
    h.div.class("card written").attr("lang", mail.language).children(mail.body),
  );
};
