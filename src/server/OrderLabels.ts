/** The labels that staff give to orders, each for those of one status. */
import { and, asc, count, eq, inArray, ne, notInArray, sql } from "drizzle-orm";
import { Array, Effect, Predicate, Result, Struct } from "effect";

import type { OrderId, OrderLabelId } from "#domain/Ids";
import type { OrderLabelsInput } from "#domain/Orders";
import type { OrderStatus } from "#domain/Vocabulary";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { refuse } from "./Ledger.ts";
import { asked, audit, auditAccount, first } from "./Operation.ts";
import { find, reference } from "./Orders.ts";
import { requireOwn } from "./Staff.ts";

const { orderLabels, orders } = tables;

/** All of them, in the order of the operator. */
export const list = Database.use(({ read }) =>
  read
    .select({ id: orderLabels.id, name: orderLabels.name, status: orderLabels.status, orders: count(orders.id) })
    .from(orderLabels)
    .leftJoin(orders, eq(orders.labelId, orderLabels.id))
    .groupBy(orderLabels.id)
    .orderBy(asc(orderLabels.position)),
).pipe(Effect.withSpan("OrderLabels.list"));

/** Takes a label from the orders that have it and another status than one. Without a status it is taken from all. */
const free = Effect.fnUntraced(function* (labelId: OrderLabelId, status?: OrderStatus) {
  const writer = yield* Writer;
  yield* writer
    .update(orders)
    .set({ labelId: null })
    .where(and(eq(orders.labelId, labelId), status && ne(orders.status, status)));
});

/** Makes the labels what they shall be. Orders lose one that is deleted or for another status from now on. */
export const save = Effect.fn("OrderLabels.save")(function* ({ labels, removed }: OrderLabelsInput) {
  const writer = yield* Writer;
  if (Array.isReadonlyArrayNonEmpty(removed)) yield* requireOwn(["settings.delete"]);
  yield* Effect.forEach(
    removed,
    (id) => Effect.andThen(free(id), writer.delete(orderLabels).where(eq(orderLabels.id, id))),
    { discard: true },
  );
  const kept = Array.filterMap(labels, ({ id }) => Result.fromNullishOr(id, () => undefined));
  const others = yield* writer
    .select({ id: orderLabels.id, name: orderLabels.name })
    .from(orderLabels)
    .where(notInArray(orderLabels.id, kept))
    .orderBy(asc(orderLabels.position));
  // Two may swap their names, and none has the name of another at any moment.
  yield* writer
    .update(orderLabels)
    .set({ name: sql`${orderLabels.id}::text` })
    .where(inArray(orderLabels.id, kept));
  yield* Effect.forEach(
    labels,
    ({ id, ...label }, position) =>
      id === null
        ? writer.insert(orderLabels).values({ ...label, position })
        : Effect.andThen(
            free(id, label.status),
            asked(
              first(
                writer
                  .update(orderLabels)
                  .set({ ...label, position })
                  .where(eq(orderLabels.id, id))
                  .returning(),
              ),
            ),
          ),
    { discard: true },
  );
  yield* Effect.forEach(
    others,
    ({ id }, index) =>
      writer
        .update(orderLabels)
        .set({ position: labels.length + index })
        .where(eq(orderLabels.id, id)),
    { discard: true },
  );
  yield* audit({ _tag: "OrderLabelsSaved", labels: Array.map([...labels, ...others], Struct.get("name")) });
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
