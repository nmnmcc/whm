/** What a project costs its customer. */
import type { Html } from "effect/ui/html";

import { worked } from "#components/Projects";
import { Part } from "#components/Record";
import { Day, Facts } from "#components/Show";
import type { Wording } from "#components/Words";
import type { CalendarDate } from "#domain/CalendarDate";
import type { ProjectFee } from "#domain/Projects";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

/** How many minutes can be worked until the limit is reached, if both that and an hour have a price. */
export const hoursWithin = ({ limit, rate }: ProjectFee): number | null =>
  limit === null || rate === null || rate === 0 ? null : Math.floor((limit * 60) / rate);

/** What all of it costs, or what was billed so far and what it may be at most. */
export const feeText = (
  { projects: own }: CustomerTexts,
  { format }: Wording,
  { billed, currency, limit, price }: ProjectFee,
): string => {
  const money = (amount: ProjectFee["billed"]) => format.money({ amount, currency });
  return price === null ? own.ofLimit(money(billed), limit === null ? null : money(limit)) : money(price);
};

export const FeePart = <M>(
  h: Html.H<M>,
  texts: CustomerTexts,
  words: Wording,
  fee: ProjectFee,
  invoicedOn: CalendarDate | null,
) => {
  const { billed, currency, limit, minutes, price, rate } = fee;
  const { format } = words;
  const { projects: own } = texts;
  const { project: shown } = words.messages.common;
  const within = hoursWithin(fee);
  const money = (amount: ProjectFee["billed"], lasting: number | null) => {
    const text = format.money({ amount, currency });
    return lasting === null || lasting === 0 ? text : own.forTime(text, worked(words, lasting));
  };
  return Part(
    h,
    { title: own.fee },
    Facts(h, [
      [shown.price, price === null ? null : money(price, null)],
      [shown.rate, rate === null ? null : shown.hourly(money(rate, null))],
      [shown.limit, limit === null ? null : money(limit, within)],
      [shown.billed, money(billed, minutes)],
      [shown.nextInvoice, invoicedOn === null ? null : Day(h, words, invoicedOn)],
    ]),
  );
};
