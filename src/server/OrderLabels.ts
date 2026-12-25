/** The labels that staff give to orders, each for those of one status. */
import { and, eq, ne } from "drizzle-orm";
import { Effect, Predicate } from "effect";

import type { OrderId, OrderLabelId } from "#domain/Ids";
import type { OrderLabelInput } from "#domain/Orders";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { refuse } from "./Ledger.ts";
import { asked, audit, auditAccount, first } from "./Operation.ts";
import { find, reference } from "./Orders.ts";

const { orderLabels, orders } = tables;

export const list = Database.use(({ read }) =>
  read.query.orderLabels.findMany({ orderBy: { position: "asc", name: "asc" } }),
);

const saved = (name: string) => audit({ _tag: "RecordSaved", record: "orderLabel", name });

export const add = Effect.fn("OrderLabels.add")(function* (input: OrderLabelInput) {
  const writer = yield* Writer;
  yield* writer.insert(orderLabels).values(input);
  yield* saved(input.name);
});

/** Orders that have it lose it if it counts as another status than theirs from now on. */
export const edit = Effect.fn("OrderLabels.edit")(function* (id: OrderLabelId, input: OrderLabelInput) {
  const writer = yield* Writer;
  yield* writer
    .update(orders)
    .set({ labelId: null })
    .where(and(eq(orders.labelId, id), ne(orders.status, input.status)));
  yield* asked(first(writer.update(orderLabels).set(input).where(eq(orderLabels.id, id)).returning()));
  yield* saved(input.name);
});

/** Orders that have it keep the status that it counted as. */
export const remove = Effect.fn("OrderLabels.remove")(function* (id: OrderLabelId) {
  const writer = yield* Writer;
  yield* writer.update(orders).set({ labelId: null }).where(eq(orders.labelId, id));
  const { name } = yield* asked(first(writer.delete(orderLabels).where(eq(orderLabels.id, id)).returning()));
  yield* audit({ _tag: "RecordDeleted", record: "orderLabel", name });
});

/** Gives an order one of them, or takes it away. */
export const give = Effect.fn("OrderLabels.give")(function* (id: OrderId, labelId: OrderLabelId | null) {
  const { read } = yield* Database;
  const writer = yield* Writer;
  const order = yield* asked(find(id));
  const label = Predicate.isNull(labelId)
    ? null
    : yield* asked(read.query.orderLabels.findFirst({ where: { id: labelId } }));
  if (label !== null && label.status !== order.status) return yield* refuse("order_label_unfit");
  yield* writer.update(orders).set({ labelId }).where(eq(orders.id, id));
  return yield* auditAccount({ _tag: "OrderLabelled", ...reference(order), label: label?.name ?? null });
});
