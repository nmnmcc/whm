/** What invoices are for, in a few words. */
import { Array, Effect, Record } from "effect";

import type { InvoiceId } from "#domain/Ids";
import type { InvoiceContent } from "#domain/InvoiceContents";

import { Database } from "./database/Database.ts";
import { itemName, ofProduct } from "./Reference.ts";

/** What each invoice is for. What several lines are for is told once. */
export const contentsOf = Effect.fnUntraced(function* (ids: ReadonlyArray<InvoiceId>) {
  const { read } = yield* Database;
  const items = yield* read.query.invoiceItems.findMany({
    where: { invoiceId: { in: [...ids] }, standing: "billed" },
    columns: { invoiceId: true, description: true },
    with: {
      service: { columns: { custom: true }, with: { product: ofProduct } },
      domain: { columns: { name: true } },
    },
    orderBy: { id: "asc" },
  });
  return Record.map(
    Array.groupBy(items, ({ invoiceId }) => invoiceId),
    (lines) =>
      Array.dedupe(
        Array.map(lines, ({ description, domain, service }): InvoiceContent => {
          if (service !== null) return { _tag: "Service", name: itemName(service) };
          return domain === null ? { _tag: "Other", description } : { _tag: "Domain", name: domain.name };
        }),
      ),
  );
});
