/** The taxes of countries and their parts: what staff see and change of them. `Invoices.ts` applies them. */
import { eq } from "drizzle-orm";
import { Effect } from "effect";

import type { TaxRuleId } from "#domain/Ids";
import type { TaxRuleInput } from "#domain/TaxRules";

import { logged } from "./Catalog.ts";
import { Database, Writer } from "./database/Database.ts";
import { taxRules } from "./database/schema/index.ts";
import { asked, first, known } from "./Operation.ts";

/** All rules, those of a country together. */
export const list = Database.use(({ read }) =>
  read.query.taxRules.findMany({ orderBy: { country: "asc", area: "asc", level: "asc" } }),
).pipe(Effect.withSpan("TaxRules.list"));

export const add = Effect.fn("TaxRules.add")(function* (input: TaxRuleInput) {
  const writer = yield* Writer;
  const { id } = yield* known(first(writer.insert(taxRules).values(input).returning({ id: taxRules.id })));
  yield* logged("RecordSaved", "taxRule", input.name);
  return id;
});

export const edit = Effect.fn("TaxRules.edit")(function* (id: TaxRuleId, input: TaxRuleInput) {
  const writer = yield* Writer;
  yield* asked(first(writer.update(taxRules).set(input).where(eq(taxRules.id, id)).returning({ id: taxRules.id })));
  yield* logged("RecordSaved", "taxRule", input.name);
});

export const remove = Effect.fn("TaxRules.remove")(function* (id: TaxRuleId) {
  const writer = yield* Writer;
  const { name } = yield* asked(
    first(writer.delete(taxRules).where(eq(taxRules.id, id)).returning({ name: taxRules.name })),
  );
  yield* logged("RecordDeleted", "taxRule", name);
});
