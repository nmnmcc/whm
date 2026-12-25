import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, DateTime, Effect, Option, Record, Result, Schema, Stream, String, Struct } from "effect";

import { type CustomerCountsFilter, CustomerFilter, type CustomersInFile } from "#domain/Accounts";
import { Activity } from "#domain/Activity";
import * as Amount from "#domain/Amount";
import { CustomerGroupId, type CustomerId } from "#domain/Ids";
import { size } from "#domain/Page";
import * as Rate from "#domain/Rate";
import { CountryCode, CurrencyCode, HostName } from "#domain/Text";
import * as Accounts from "#server/Accounts";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Exports from "#server/Exports";
import { inquiry, ofAccount, operation } from "#server/Operation";
import * as Orders from "#server/Orders";
import * as Regrouping from "#server/Regrouping";
import * as Several from "#server/Several";

import { addAdmin, addColleague, answerOf, asAdmin } from "../support/desk.ts";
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

const counted = (filter: CustomerCountsFilter = {}) => inquiry(Accounts.counts(filter));

const fileOf = (which: CustomersInFile) =>
  inquiry(
    Effect.gen(function* () {
      const file = yield* Exports.ofCustomers(which, { language: "en", timeZone: null });
      return { name: file.name, text: yield* file.content.pipe(Stream.decodeText, Stream.mkString) };
    }),
  );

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
      const product = yield* World.addProduct({ prices: { monthly: 500, annually: 5000 } });
      yield* World.running(zoe.id, product, {}, "annually");
      yield* World.running(ben.id, product);

      const expected = {
        name: ["Ada", "ben", "Émile", "Zoë"],
        owed: ["Zoë", "Ada", "Émile", "ben"],
        // Whoever has never come in is away the longest.
        lastSignIn: ["Émile", "Ada", "Zoë", "ben"],
        // Whoever has nothing to pay again comes after all others.
        nextDue: ["ben", "Zoë", "Émile", "Ada"],
      };
      for (const order of Struct.keys(expected)) {
        const names = expected[order];
        assert.deepStrictEqual(yield* all({ order }), [names], order);
        assert.deepStrictEqual(yield* all({ order: `-${order}` }), [Array.reverse(names)], `-${order}`);
      }
      assert.deepStrictEqual(yield* all({}), [Array.reverse(expected.lastSignIn)]);
    }),
  );

  test.effect("goes on where a part ended, also among those that are alike", () =>
    Effect.gen(function* () {
      const count = size * 2 + 5;
      yield* Effect.forEach(Array.range(1, count), (at) =>
        // Three names for all of them, one of which is longer than what decides about its place.
        World.addCustomer(["Ada", "Émile", String.repeat(150)("z")][at % 3]),
      );
      for (const order of ["name", "-name", "owed", "-lastSignIn", "nextDue", "-nextDue"] as const) {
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
        Array.map(entries, ({ debt, name }): ReadonlyArray<unknown> => [name, debt?.owed.amount, debt?.owed.currency]),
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
        Array.map(entries, ({ debt, holdings, name }): ReadonlyArray<unknown> => [
          name,
          debt?.owed.amount !== Amount.zero,
          debt?.overdueSince,
          Array.map(holdings?.products ?? [], Struct.get("count")),
          holdings?.nextDue,
        ]),
        [
          ["Early", true, null, [], null],
          ["Late", true, World.begin, [], null],
          ["Paid", false, null, [1], "2025-02-15"],
        ],
      );

      const { countries, products } = yield* inquiry(Accounts.choices);
      assert.sameMembers([...countries], ["DE", World.registrant.address.country]);
      assert.deepStrictEqual(Array.map(products, Struct.get("id")), [product]);
    }),
  );

  test.effect("finds customers by their domains and numbers, and counts how many of them are in each part", () =>
    Effect.gen(function* () {
      const { id: lena } = yield* World.addCustomer("Lena", { taxId: "DE 811 569 869" });
      const joao = yield* World.addCustomer("João");
      const grace = yield* World.addCustomer("Grace", { status: "inactive" });
      yield* change(grace.id, { createdAt: DateTime.makeUnsafe("2024-12-01T10:00:00Z") });
      yield* World.addCustomer("Noah", { status: "closed" });
      yield* World.order(lena, { domains: [World.cartDomain("lenas-shop.com")] });
      const product = yield* World.addProduct({ prices: { monthly: 500 } });
      yield* World.running(joao.id, product, {
        products: [{ ...World.cartProduct(product), domain: HostName.make("xn--padro-dra.example") }],
      });
      yield* owing(lena, 700);

      assert.deepStrictEqual(yield* all({ search: "lenas-shop" }), [["Lena"]]);
      assert.deepStrictEqual(yield* all({ search: "811 569" }), [["Lena"]]);
      assert.deepStrictEqual(yield* all({ search: "Padrão.ex" }), [["João"]]);

      assert.deepStrictEqual(yield* counted(), { all: 4, overdue: 0, recent: 3, inactive: 1, closed: 1 });
      assert.deepStrictEqual(yield* all({ joinedWithin: 60, status: "inactive" }), [["Grace"]]);
      yield* World.setDay("2025-03-15");
      assert.deepStrictEqual(yield* counted(), { all: 4, overdue: 1, recent: 3, inactive: 1, closed: 1 });
      assert.deepStrictEqual(yield* counted({ search: "noah" }), {
        all: 1,
        overdue: 0,
        recent: 1,
        inactive: 0,
        closed: 1,
      });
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

  test.effect("says what another group changes for customers, and lets them keep what was agreed with theirs", () =>
    Effect.gen(function* () {
      const { id: agencies } = yield* World.addGroup("Agencies", {
        discount: Rate.Rate.make(Rate.whole * 0.15),
        separateLines: true,
        overdueExempt: true,
      });
      const { id: clubs } = yield* World.addGroup("Clubs", { overdueExempt: true });
      const { id: lena } = yield* World.addCustomer("Lena", { groupId: agencies });
      const { id: noah } = yield* World.addCustomer("Noah", { separateLines: true, groupId: agencies });
      const { id: joao } = yield* World.addCustomer("João");
      const product = yield* World.addProduct({ prices: { monthly: 500, annually: 12_000 } });
      yield* World.running(lena, product);
      yield* World.running(lena, product, {}, "annually");
      yield* World.order(joao, { domains: [World.cartDomain("joao.com")] });
      yield* operation(Writer.use((writer) => writer.update(tables.domains).set({ status: "active" })));

      const foreseen = (groupId: CustomerGroupId | null) =>
        Effect.map(
          inquiry(Regrouping.foresee([lena, noah, joao], groupId)),
          Record.fromIterableWith(({ after, before, id, lost }) => [
            id,
            { before: Number(before.amount), after: Number(after.amount), lost },
          ]),
        );
      assert.deepStrictEqual(yield* foreseen(clubs), {
        [lena]: { before: 1275, after: 1500, lost: ["separateLines"] },
        [noah]: { before: 0, after: 0, lost: [] },
        [joao]: { before: 100, after: 100, lost: [] },
      });
      assert.deepStrictEqual((yield* foreseen(null))[lena]?.lost, ["overdueExempt", "separateLines"]);
      assert.strictEqual((yield* foreseen(agencies))[joao]?.after, 85);

      const agreed = Effect.gen(function* () {
        const { read } = yield* Database;
        const customer = yield* read.query.customers.findFirst({ where: { id: lena } });
        return Option.map(Option.fromNullishOr(customer), Struct.pick(["overdueExempt", "separateLines"]));
      });
      yield* World.onAccount(lena, Regrouping.move({ groupId: clubs, keepsTerms: true }));
      assert.deepStrictEqual(yield* agreed, Option.some({ overdueExempt: false, separateLines: true }));
      yield* World.onAccount(lena, Regrouping.move({ groupId: null, keepsTerms: false }));
      assert.deepStrictEqual(yield* agreed, Option.some({ overdueExempt: false, separateLines: true }));
    }),
  );

  test.effect("gives those that are chosen or that match for a spreadsheet, and nobody else", () =>
    Effect.gen(function* () {
      const one = yield* World.addCustomer("One", { company: "=1+1" });
      yield* World.addCustomer("Two");
      const three = yield* World.addCustomer("Three");
      const { name, text } = yield* fileOf({ customers: [one.id, three.id] });
      assert.strictEqual(name, `customers ${World.begin}.csv`);
      const rows = String.split(text, "\r\n");
      assert.strictEqual(rows.length, 4);
      assert.include(rows[0], "Customer,Company,Email");
      assert.isTrue(Array.some(rows, String.startsWith("One,'=1+1,")));
      assert.isTrue(Array.some(rows, String.startsWith("Three,")));

      const matching = String.split((yield* fileOf({ search: "two" })).text, "\r\n");
      assert.strictEqual(matching.length, 3);
      assert.include(matching[1], "Two,");
    }),
  );

  test.effect("tells what customers owe and have only to those who may see it, also by whom it finds", () =>
    Effect.gen(function* () {
      yield* addAdmin("Root");
      const clerk = yield* addColleague("Clerk", ["customers"]);
      const { id } = yield* World.addCustomer("Late");
      yield* World.addCustomer("Early");
      const product = yield* World.addProduct({ prices: { monthly: 500 } });
      const { order } = yield* World.order(id, { domains: [World.cartDomain("lates-shop.com")] });
      yield* World.running(id, product);
      yield* owing(id, 700);
      yield* World.setDay("2025-03-15");

      const { entries } = yield* part({ order: "-owed" }).pipe(asAdmin(clerk));
      assert.deepStrictEqual(Array.map(entries, Struct.get("name")), ["Early", "Late"]);
      for (const entry of entries) assert.doesNotHaveAnyKeys(entry, ["debt", "holdings"]);
      assert.notProperty(yield* inquiry(ofAccount(id)(Accounts.staffView)).pipe(asAdmin(clerk)), "money");
      assert.notProperty(yield* counted().pipe(asAdmin(clerk)), "overdue");
      assert.deepStrictEqual((yield* inquiry(Accounts.choices).pipe(asAdmin(clerk))).products, []);
      assert.include((yield* fileOf({})).text, "Credit");
      const seller = yield* addColleague("Seller", ["orders"]);
      const { checks } = yield* inquiry(Orders.staffView(order.id));
      assert.lengthOf(checks.owed ?? [], 1);
      assert.notProperty((yield* inquiry(Orders.staffView(order.id)).pipe(asAdmin(seller))).checks, "owed");
      assert.notInclude((yield* fileOf({}).pipe(asAdmin(clerk))).text, "Credit");
      const telling: ReadonlyArray<Address> = [
        { owing: "any" },
        { owing: "overdue" },
        { productId: product },
        { dueWithin: 60 },
        { search: "lates-shop" },
      ];
      for (const address of telling) {
        assert.include(Array.flatten(yield* all(address)), "Late");
        assert.deepStrictEqual(yield* all(address).pipe(asAdmin(clerk)), [[]]);
      }
    }),
  );
});
