/** What one has to know of a customer before all else: whether the account is in use, what is owed, and how to reach them. */
import type { Html } from "effect/ui/html";

import { Copyable } from "#components/Copyable";
import { Status } from "#components/Show";
import { CustomerBadge } from "#components/Status";
import type { Wording } from "#components/Words";
import type { CustomerView } from "#domain/Accounts";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

/** The state of the account, and what is owed. */
export const Marks = <M>(
  h: Html.H<M>,
  { texts, words }: { readonly texts: StaffTexts; readonly words: Wording },
  { money, status }: Pick<typeof CustomerView.Type, "money" | "status">,
) => {
  const { marks } = texts.customers;
  if (money === undefined) return CustomerBadge(h, words, status);
  const { overdue, unpaid } = money;
  const isLate = overdue.amount > 0;
  return h.span.class("row").children(
    CustomerBadge(h, words, status),
    // If all of it is late, that is said once.
    unpaid.amount > overdue.amount && Status(h, isLate ? "bad" : "warn", marks.owed(words.format.money(unpaid))),
    isLate && Status(h, "bad", marks.overdue(words.format.money(overdue))),
  );
};

/** The address and the number, which write to the customer and call them. */
export const Ways = <M>(
  h: Html.H<M>,
  { format }: Wording,
  { email, phone }: Pick<typeof CustomerView.Type, "email" | "phone">,
  /** Tells it from another one on the same page. */
  key = "email",
) =>
  h.div
    .class("row")
    .children(
      Copyable(h, { key, props: { text: email, isName: true, href: `mailto:${email}` } }),
      phone !== null && h.a.attr("href", `tel:${phone}`).children(format.phone(phone)),
    );
