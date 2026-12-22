/** What one has to know of a customer before all else: whether the account is in use, whose rules hold, and what is owed. */
import type { Html } from "effect/ui/html";

import { Badge } from "#components/Show";
import { CustomerBadge } from "#components/Status";
import type { Wording } from "#components/Words";
import type { CustomerView } from "#domain/Accounts";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

export const Marks = <M>(
  h: Html.H<M>,
  { texts, words }: { readonly texts: StaffTexts; readonly words: Wording },
  { overdue, status, unpaid }: Pick<typeof CustomerView.Type, "overdue" | "status" | "unpaid">,
) => {
  const { marks } = texts.customers;
  const isLate = overdue.amount > 0;
  return h.span.class("row").children(
    CustomerBadge(h, words, status),
    // If all of it is late, that is said once.
    unpaid.amount > overdue.amount && Badge(h, isLate ? "bad" : "warn", marks.owed(words.format.money(unpaid))),
    isLate && Badge(h, "bad", marks.overdue(words.format.money(overdue))),
  );
};
