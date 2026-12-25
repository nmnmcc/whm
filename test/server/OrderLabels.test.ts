import { assert, layer } from "@effect/vitest";
import { Array, Effect, Struct } from "effect";

import type { Refused } from "#domain/Errors";
import type { OrderId, OrderLabelId } from "#domain/Ids";
import type { OrderLabelDraft, OrderLabelView } from "#domain/Orders";
import * as Acceptance from "#server/Acceptance";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Logs from "#server/Logs";
import { inquiry, known, operation } from "#server/Operation";
import * as OrderLabels from "#server/OrderLabels";
import * as OrderList from "#server/OrderList";
import * as Orders from "#server/Orders";

import { addAdmin, asAdmin } from "../support/desk.ts";
import * as World from "../support/world.ts";

const on = <A, E, R>(id: OrderId, effect: Effect.Effect<A, E, R>) => operation(Orders.withOwnerOf(id)(effect));

/** The rule for which something was refused. */
const ruleOf = <A, E extends { readonly _tag: string }, R>(effect: Effect.Effect<A, E | Refused, R>) =>
  Effect.match(effect, {
    onSuccess: () => "done",
    onFailure: (error) => ("rule" in error ? error.rule : error._tag),
  });

const save = (labels: ReadonlyArray<OrderLabelDraft>, removed: ReadonlyArray<OrderLabelId> = []) =>
  operation(OrderLabels.save({ labels, removed }));
const labels = inquiry(OrderLabels.list);
const names = Effect.map(labels, Array.map(Struct.get("name")));
const draft = ({ id, name, status }: OrderLabelView): OrderLabelDraft => ({ id, name, status });

/** Two labels, and an order that waits. */
const start = Effect.gen(function* () {
  yield* save([
    { id: null, name: "Waits for papers", status: "pending" },
    { id: null, name: "Finished", status: "active" },
  ]);
  const [papers, finished] = yield* labels;
  const { id } = yield* World.addCustomer();
  const plan = yield* World.addProduct({ prices: { monthly: 1000 }, setup: "accept" });
  const { order } = yield* World.order(id, { products: [World.cartProduct(plan)] });
  return {
    orderId: order.id,
    papers: yield* known(Effect.succeed(papers)),
    finished: yield* known(Effect.succeed(finished)),
    label: Effect.map(inquiry(Orders.staffView(order.id)), ({ label }) => label?.name ?? null),
  };
});

layer(World.layer, { buildPerTest: true })("The labels of orders", (test) => {
  test.effect("are each for orders of one status", () =>
    Effect.gen(function* () {
      const { finished, label, orderId, papers } = yield* start;
      const give = (id: OrderLabelId) => on(orderId, OrderLabels.give(orderId, id));
      assert.strictEqual(yield* ruleOf(give(finished.id)), "order_label_unfit");
      yield* give(papers.id);
      assert.strictEqual(yield* label, "Waits for papers");
      assert.deepStrictEqual(Array.map(yield* labels, Struct.get("orders")), [1, 0]);
      assert.lengthOf((yield* inquiry(OrderList.list({ labelId: papers.id }))).entries, 1);

      yield* on(orderId, Acceptance.accept(orderId));
      assert.isNull(yield* label, "it was for another status than the order has now");
      yield* give(finished.id);
      yield* save([draft(papers), { ...draft(finished), status: "pending" }]);
      assert.isNull(yield* label);
    }),
  );

  test.effect("change places and names with each other, and never share one", () =>
    Effect.gen(function* () {
      const { finished, papers } = yield* start;
      yield* save([
        { ...draft(finished), name: papers.name },
        { ...draft(papers), name: finished.name },
      ]);
      assert.deepStrictEqual(Array.map(yield* labels, draft), [
        { id: finished.id, name: "Waits for papers", status: "active" },
        { id: papers.id, name: "Finished", status: "pending" },
      ]);
      assert.strictEqual(
        yield* ruleOf(save([draft(papers), { id: null, name: papers.name, status: "pending" }])),
        "order_labels_name_taken",
      );
      const [entry] = (yield* inquiry(Logs.activities({}))).entries;
      World.isWith(entry?.activity ?? {}, { _tag: "OrderLabelsSaved", labels: ["Waits for papers", "Finished"] });
    }),
  );

  test.effect("stay if nobody has said a word of them, as one that a colleague has just added", () =>
    Effect.gen(function* () {
      const { finished, papers } = yield* start;
      yield* save([draft(finished), { id: null, name: "Called", status: "pending" }]);
      assert.deepStrictEqual(yield* names, ["Finished", "Called", "Waits for papers"]);
      yield* save([draft(finished)], [papers.id]);
      assert.deepStrictEqual(yield* names, ["Finished", "Called"]);
      assert.strictEqual(yield* ruleOf(save([draft(papers)])), "NotFound");
    }),
  );

  test.effect("are deleted by those who may, and leave the orders as they are", () =>
    Effect.gen(function* () {
      const { finished, label, orderId, papers } = yield* start;
      yield* on(orderId, OrderLabels.give(orderId, papers.id));
      const roleId = yield* operation(
        Effect.gen(function* () {
          const writer = yield* Writer;
          const [role] = yield* writer
            .insert(tables.roles)
            .values({ name: "Clerks", permissions: ["orders.change", "settings.change"] })
            .returning();
          return (yield* known(Effect.succeed(role))).id;
        }),
      );
      yield* addAdmin("Ada");
      const clerk = yield* addAdmin("Bea", [], { roleId });
      assert.strictEqual(
        yield* ruleOf(save([draft(finished)], [papers.id]).pipe(asAdmin(clerk))),
        "permission_not_yours",
      );
      yield* save([draft(finished), draft(papers)]).pipe(asAdmin(clerk));
      assert.strictEqual(yield* label, "Waits for papers");

      yield* save([], [finished.id, papers.id]);
      assert.deepStrictEqual(yield* names, []);
      assert.isNull(yield* label);
      World.isWith(yield* inquiry(Orders.staffView(orderId)), { status: "pending" });
    }),
  );
});
