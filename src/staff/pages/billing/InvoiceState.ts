/** What staff have to know of an invoice first: whether it is paid, late, or left alone. */
import type { Html } from "effect/ui/html";

import { Status } from "#components/Show";
import { HoldBadge, InvoiceBadge } from "#components/Status";
import type { Wording } from "#components/Words";
import { daysUntil } from "#domain/CalendarDate";
import type { StaffInvoiceEntry } from "#domain/Invoices";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

export const InvoiceState = <M>(
  h: Html.H<M>,
  words: Wording,
  { billing }: StaffTexts,
  { dueOn, hold, status }: Pick<StaffInvoiceEntry, "dueOn" | "hold" | "status">,
) => {
  if (hold !== null) return HoldBadge(h, words, hold);
  if (status !== "unpaid" || dueOn >= words.today) return InvoiceBadge(h, words, status);
  return Status(h, "bad", billing.invoices.late(words.format.count(daysUntil(dueOn, words.today))));
};
