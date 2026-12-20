/** What the list of the received mails and the page of each have alike. */
import type { Html } from "effect/ui/html";

import { Badge, type Mood } from "#components/Show";
import type { IncomingEntry } from "#domain/Incoming";
import type { MailOutcome } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

const moods: Readonly<Record<MailOutcome, Mood>> = {
  opened: "good",
  answered: "good",
  held: "warn",
  ignored: "quiet",
  refused: "bad",
};

export const OutcomeBadge = <M>(h: Html.H<M>, { logs }: StaffTexts, outcome: MailOutcome) =>
  Badge(h, moods[outcome], logs.incoming.outcomes[outcome]);

/** Who sent a mail, as it says itself. */
export const senderIn = ({ logs }: StaffTexts, { sender, senderName }: IncomingEntry): string =>
  sender === null ? logs.incoming.unknown : senderName === "" ? sender : `${senderName} <${sender}>`;

/** Some mails have none. */
export const subjectIn = ({ logs }: StaffTexts, { subject }: IncomingEntry): string =>
  subject === "" ? logs.incoming.unknown : subject;
