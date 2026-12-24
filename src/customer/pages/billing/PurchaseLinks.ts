/** What something was paid for, each with the way to it for whoever may see it. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import type { Wording } from "#components/Words";
import { type CustomerSession, mayAccess } from "#domain/Access";
import { Purchase, type Purchases } from "#domain/Purchases";
import { purchaseName } from "#localization/Purchases";

import { CustomerRoute } from "../../routes.ts";

export const PurchaseLinks = <M>(
  h: Html.H<M>,
  words: Wording,
  session: CustomerSession | null,
  { count, first }: Purchases,
) => {
  const may = (area: "domains" | "services") => session !== null && mayAccess(session, area);
  const addressOf = Purchase.match({
    Service: ({ id }): string | null => (may("services") ? CustomerRoute.Service.href({ params: { id } }) : null),
    Domain: ({ name }) => (may("domains") ? CustomerRoute.Domain.href({ params: { name } }) : null),
    Words: () => null,
  });
  return h.div.children(
    ...Array.map(first, (purchase, index) => {
      const href = addressOf(purchase);
      const name = purchaseName(words, purchase);
      return h.div.key(`${index}`).children(href === null ? name : h.a.attr("href", href).children(name));
    }),
    count > first.length && h.div.key("more").children(`+${words.format.number(count - first.length)}`),
  );
};
