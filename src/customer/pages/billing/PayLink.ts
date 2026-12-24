/** Where an invoice is paid: on its page, with the ways to pay in front of it. */
import type { InvoiceId } from "#domain/Ids";

import { CustomerRoute } from "../../routes.ts";

export const payLink = (id: InvoiceId): string =>
  CustomerRoute.Invoice.href({ params: { id }, search: { form: "pay" } });
