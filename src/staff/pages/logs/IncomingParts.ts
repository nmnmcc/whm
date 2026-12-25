/** What the mails that came in say of themselves, and what became of them. */
import type { Mood } from "#components/Show";
import type { IncomingEntry, UnfiledMail } from "#domain/Incoming";
import type { MailOutcome } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { StaffRoute } from "../../routes.ts";

export const outcomeMoods: Readonly<Record<MailOutcome, Mood>> = {
  opened: "good",
  answered: "good",
  held: "warn",
  ignored: "quiet",
  refused: "bad",
};

/** Where staff change what kept a mail out. */
export const placeOf = (reason: UnfiledMail | null) =>
  reason === "filtered"
    ? { tag: "MailFilters" as const, href: StaffRoute.MailFilters.href() }
    : reason === "no_department" || reason === "customers_only"
      ? { tag: "Departments" as const, href: StaffRoute.Departments.href() }
      : null;

/** Who sent a mail, as it says itself. */
export const senderIn = (
  { logs }: StaffTexts,
  { sender, senderName }: Pick<IncomingEntry, "sender" | "senderName">,
): string => (sender === null ? logs.incoming.unknown : senderName === "" ? sender : `${senderName} <${sender}>`);

/** The same where there is little room. */
export const senderNameIn = (
  { logs }: StaffTexts,
  { sender, senderName }: Pick<IncomingEntry, "sender" | "senderName">,
): string => (senderName === "" ? (sender ?? logs.incoming.unknown) : senderName);

/** Some mails have none. */
export const subjectIn = ({ logs }: StaffTexts, { subject }: Pick<IncomingEntry, "subject">): string =>
  subject === "" ? logs.incoming.unknown : subject;
