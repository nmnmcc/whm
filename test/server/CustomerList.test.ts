import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, DateTime, Effect, Option, Result, Schema, Stream, String, Struct } from "effect";

import { CustomerFilter } from "#domain/Accounts";
import { Activity } from "#domain/Activity";
import * as Amount from "#domain/Amount";
import { CustomerGroupId, type CustomerId } from "#domain/Ids";
import { size } from "#domain/Page";
import { CountryCode, CurrencyCode } from "#domain/Text";
import * as Accounts from "#server/Accounts";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Exports from "#server/Exports";
import { inquiry, operation } from "#server/Operation";
import * as Several from "#server/Several";

import { answerOf } from "../support/desk.ts";
import * as World from "../support/world.ts";

type Address = typeof CustomerFilter.Encoded;

/** One part of the list, as the address of the page asks for it, and what the address of the next part says. */
const part = (address: Address) =>
  Effect.gen(function* () {
    const { entries, next } = yield* inquiry(Accounts.list(yield* Schema.decodeEffect(CustomerFilter)(address)));
    return { entries, next: next === null ? null : yield* Schema.encodeEffect(CustomerFilter)({ before: next }) };
  });

/** All parts of the list, with one thing of each customer. */
const all = (address: Address, of: "id" | "name" = "name") =>
  Stream.paginate(address, (now) =>
    Effect.map(
      part(now),
      ({ entries, next }) =>
        [
          [Array.map(entries, (entry): string => entry[of])],
          Option.map(Option.fromNullOr(next), (rest): Address => ({ ...now, ...rest })),
        ] as const,
    ),
  ).pipe(Stream.runCollect);

const change = (id: CustomerId, values: Partial<typeof tables.customers.$inferInsert>) =>
  operation(Writer.use((writer) => writer.update(tables.customers).set(values).where(eq(tables.customers.id, id))));

const seen = (id: CustomerId, moment: string) => change(id, { lastLoginAt: DateTime.makeUnsafe(moment) });

/** Lets a customer owe the price of something that they have ordered and not paid. */
const owing = (id: CustomerId, amount: number, currency = World.usd) =>
  Effect.gen(function* () {
    const product = yield* World.addProduct({ prices: {} });
    const price = { productId: product, currency, cycle: "monthly", price: Amount.Amount.make(amount) } as const;
    yield* operation(Writer.use((writer) => writer.insert(tables.prices).values({ ...price, setupFee: Amount.zero })));
    yield* World.order(id, { products: [World.cartProduct(product)] });
    return product;
  });

const join = (customers: ReadonlyArray<CustomerId>, groupId: CustomerGroupId | null) =>
  Several.each(customers, (id) => World.onAccount(id, Accounts.join(groupId)));

layer(World.layer, { buildPerTest: true })("The list of customers", (test) => {
  test.effect("is in the order that staff ask for, either way", () =>
    Effect.gen(function* () {
      const zoe = yield* World.addCustomer("Zoë");
      const emile = yield* World.addCustomer("Émile");
      const ben = yield* World.addCustomer("ben");
      yield* World.addCustomer("Ada");
      yield* seen(zoe.id, "2025-01-02T10:00:00Z");
      yield* seen(ben.id, "2025-01-02T10:00:00.5Z");
      yield* owing(emile.id, 900);
      yield* owing(ben.id, 10_000);

      const expected = {
        name: ["Ada", "ben", "Émile", "Zoë"],
        owed: ["Zoë", "Ada", "Émile", "ben"],
        // Whoever has never come in is away the longest.
        lastSignIn: ["Émile", "Ada", "Zoë", "ben"],
        since: ["Zoë", "Émile", "ben", "Ada"],
      };
      for (const order of Struct.keys(expected)) {
        const names = expected[order];
        assert.deepStrictEqual(yield* all({ order }), [names], order);
        assert.deepStrictEqual(yield* all({ order: `-${order}` }), [Array.reverse(names)], `-${order}`);
      }
      assert.deepStrictEqual(yield* all({}), [Array.reverse(expected.since)]);
    }),
  );

  test.effect("goes on where a part ended, also among those that are alike", () =>
    Effect.gen(function* () {
      const count = size * 2 + 5;
      yield* Effect.forEach(Array.range(1, count), (at) =>
        // Three names for all of them, one of which is longer than what decides about its place.
        World.addCustomer(["Ada", "Émile", String.repeat(150)("z")][at % 3]),
      );
      for (const order of ["name", "-name", "owed", "-lastSignIn", "since", "-since"] as const) {
        const parts = yield* all({ order }, "id");
        assert.deepStrictEqual(Array.map(parts, Array.length), [size, size, 5], order);
        assert.strictEqual(new Set(Array.flatten(parts)).size, count, order);
      }
    }),
  );

  test.effect("tells nobody twice when one of them changes meanwhile", () =>
    Effect.gen(function* () {
      const added = yield* Effect.forEach(Array.range(1, size + 3), (at) =>
        World.addCustomer(`Customer ${String.padStart(3, "0")(`${at}`)}`),
      );
      const first = yield* part({ order: "name" });
      // The last of the part is called something else now, and one that was told is gone to the end.
      yield* change(added[size - 1]?.id ?? added[0].id, { name: "AAA" });
      const second = yield* part(first.next ?? {});
      assert.deepStrictEqual(Array.map(second.entries, Struct.get("name")), [
        "Customer 051",
        "Customer 052",
        "Customer 053",
      ]);
    }),
  );

  test.effect("compares what is owed in several currencies by what it is worth", () =>
    Effect.gen(function* () {
      const yen = CurrencyCode.make("JPY");
      const far = yield* World.addCustomer("Far", { currency: yen });
      const near = yield* World.addCustomer("Near");
      const further = yield* World.addCustomer("Further", { currency: yen });
      yield* owing(far.id, 500, yen);
      yield* owing(near.id, 400);
      yield* owing(further.id, 5000, yen);
      // 150 yen are a dollar, and have no cents.
      const { entries } = yield* part({ order: "-owed" });
      assert.deepStrictEqual(
        Array.map(entries, ({ name, owed }) => [name, owed.amount, owed.currency]),
        [
          ["Further", 5000, { code: yen, decimals: 0 }],
          ["Near", 400, { code: World.usd, decimals: 2 }],
          ["Far", 500, { code: yen, decimals: 0 }],
        ],
      );
    }),
  );

  test.effect("narrows down to those who owe something, are late, live somewhere or have a product", () =>
    Effect.gen(function* () {
      const germany = { ...World.registrant.address, country: CountryCode.make("DE") };
      const late = yield* World.addCustomer("Late", { address: germany });
      const early = yield* World.addCustomer("Early");
      const paid = yield* World.addCustomer("Paid", { address: World.registrant.address });
      const product = yield* World.addProduct({ prices: { monthly: 500 } });
      yield* World.running(paid.id, product);
      const unpaid = yield* owing(late.id, 700);
      yield* World.setDay("2025-03-15");
      yield* owing(early.id, 700);

      assert.deepStrictEqual(yield* all({ owing: "any" }), [["Early", "Late"]]);
      assert.deepStrictEqual(yield* all({ owing: "overdue" }), [["Late"]]);
      assert.deepStrictEqual(yield* all({ country: "DE" }), [["Late"]]);
      assert.deepStrictEqual(yield* all({ productId: product }), [["Paid"]]);
      // What waits to be paid does not run yet.
      assert.deepStrictEqual(yield* all({ productId: unpaid }), [[]]);
      assert.deepStrictEqual(yield* all({ owing: "any", search: "ear", order: "name" }), [["Early"]]);

      const { entries } = yield* part({ order: "name" });
      assert.deepStrictEqual(
        Array.map(entries, ({ isOverdue, name, owed, services }) => [
          name,
          owed.amount > Amount.zero,
          isOverdue,
          services,
        ]),
        [
          ["Early", true, false, 0],
          ["Late", true, true, 0],
          ["Paid", false, false, 1],
        ],
      );

      const { countries, products } = yield* inquiry(Accounts.choices);
      assert.sameMembers([...countries], ["DE", World.registrant.address.country]);
      assert.deepStrictEqual(Array.map(products, Struct.get("id")), [product]);
    }),
  );

  test.effect("puts those that are chosen into a group, and says so in the log of each", () =>
    Effect.gen(function* () {
      const { id: agencies } = yield* World.addGroup("Agencies", {});
      const inside = yield* World.addCustomer("Inside", { groupId: agencies });
      const outside = yield* World.addCustomer("Outside");
      const closed = yield* World.addCustomer("Closed", { status: "closed" });
      assert.deepStrictEqual(yield* join([inside.id, outside.id, closed.id], agencies), []);
      assert.deepStrictEqual(yield* all({ groupId: agencies, order: "name" }), [["Closed", "Inside", "Outside"]]);

      const { read } = yield* Database;
      const told = Effect.map(read.query.activities.findMany({ orderBy: { id: "asc" } }), (rows) =>
        Array.filterMap(rows, ({ activity, customerId }) =>
          Schema.is(Activity.cases.GroupChanged)(activity)
            ? Result.succeed([customerId, activity.group])
            : Result.failVoid,
        ),
      );
      // Nothing has changed for whom was there already.
      assert.sameDeepMembers(
        [...(yield* told)],
        [
          [outside.id, "Agencies"],
          [closed.id, "Agencies"],
        ],
      );

      yield* join([outside.id], null);
      assert.deepStrictEqual(yield* all({ groupId: agencies, order: "name" }), [["Closed", "Inside"]]);
      assert.deepStrictEqual(Option.getOrThrow(Array.last(yield* told)), [outside.id, null]);

      const nowhere = CustomerGroupId.make("019f0000-0000-7000-8000-000000000001");
      assert.strictEqual(yield* answerOf(World.onAccount(inside.id, Accounts.join(nowhere))), "NotFound");
    }),
  );

  test.effect("gives those that are chosen for a spreadsheet, and nobody else", () =>
    Effect.gen(function* () {
      const one = yield* World.addCustomer("One", { company: "=1+1" });
      yield* World.addCustomer("Two");
      const three = yield* World.addCustomer("Three");
      const { name, text } = yield* inquiry(
        Effect.gen(function* () {
          const file = yield* Exports.ofCustomers([one.id, three.id], { language: "en", timeZone: null });
          return { name: file.name, text: yield* file.content.pipe(Stream.decodeText, Stream.mkString) };
        }),
      );
      assert.strictEqual(name, `customers ${World.begin}.csv`);
      const rows = String.split(text, "\r\n");
      assert.strictEqual(rows.length, 4);
      assert.include(rows[0], "Customer,Company,Email");
      assert.isTrue(Array.some(rows, String.startsWith("One,'=1+1,")));
      assert.isTrue(Array.some(rows, String.startsWith("Three,")));
    }),
  );
});
