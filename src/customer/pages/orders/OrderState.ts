/** How an order stands, for whoever placed it: as long as it waits for its payment, that is what there is to say. */
import type { Html } from "effect/ui/html";

import { InvoiceBadge, OwnOrderBadge } from "#components/Status";
import type { Wording } from "#components/Words";
import type { OrderEntry } from "#domain/Orders";

export const OrderState = <M>(
  h: Html.H<M>,
  words: Wording,
  { invoice, status }: Pick<OrderEntry, "invoice" | "status">,
) =>
  status === "pending" && invoice?.status === "unpaid"
    ? InvoiceBadge(h, words, invoice.status)
    : OwnOrderBadge(h, words, status);
