import { assert, layer } from "@effect/vitest";
import { Array, Effect, Option, Schema, Stream, Struct } from "effect";

import { Amount, Positive } from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import type { CustomerId, InvoiceId } from "#domain/Ids";
import { InvoiceSumsFilter, StaffInvoiceFilter } from "#domain/Invoices";
import { size } from "#domain/Page";
import { CurrencyCode } from "#domain/Text";
import * as Billing from "#server/Billing";
import { Database } from "#server/database/Database";
import * as Holds from "#server/Holds";
import * as InvoiceList from "#server/InvoiceList";
import * as Invoices from "#server/Invoices";
import { inquiry, operation } from "#server/Operation";
import * as Transactions from "#server/Transactions";

import * as World from "../support/world.ts";

const yen = { currency: CurrencyCode.make("JPY") };

type Address = typeof StaffInvoiceFilter.Encoded;

/** All parts of the list, as the address of the page asks for it. */
const all = (address: Address) =>
  Stream.paginate(address, (now) =>
    Effect.gen(function* () {
      const filter = yield* Schema.decodeEffect(StaffInvoiceFilter)(now);
      const { entries, next } = yield* inquiry(InvoiceList.list(filter));
      const rest = next === null ? null : yield* Schema.encodeEffect(StaffInvoiceFilter)({ before: next });
      return [
        [Array.map(entries, ({ id }) => id)],
        Option.map(Option.fromNullOr(rest), (more): Address => ({ ...now, ...more })),
      ] as const;
    }),
  ).pipe(Stream.runCollect);

const found = (address: Address) => Effect.map(all(address), Array.flatten);

/** How many are in each part of the list, and what is owed for those that match. */
const told = (address: typeof InvoiceSumsFilter.Encoded = {}) =>
  Effect.gen(function* () {
    const { counts, owed } = yield* inquiry(InvoiceList.sums(yield* Schema.decodeEffect(InvoiceSumsFilter)(address)));
    return { ...counts, owed: Array.map(owed, ({ amount, currency }) => `${currency.code} ${amount}`) };
  });

const invoiceFor = (customerId: CustomerId, amount: number, due = "2025-02-01") =>
  World.onAccount(
    customerId,
    Effect.map(
      Invoices.raise({
        lines: [{ kind: "manual", description: "Work", amount: Amount.make(amount), taxable: false }],
        due: CalendarDate.make(due),
      }),
      ({ id }) => id,
    ),
  );

const pay = (id: InvoiceId, amount: number, gateway: string = "banktransfer") =>
  operation(
    Billing.withOwnerOf(id)(
      Transactions.pay(id, {
        gateway,
        reference: `${gateway} ${id} ${amount}`,
        amount: Positive.make(amount),
        fee: Amount.make(0),
        paidOn: World.begin,
        note: "",
        notify: false,
      }),
    ),
  );

layer(World.layer, { buildPerTest: true })("The list of invoices", (test) => {
  test.effect("is in the order that staff ask for, and compares currencies by what they are worth", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer();
      const kiku = yield* World.addCustomer("Kikunae Ikeda", yen);
      // One dollar is 150 yen, so this is worth twenty dollars.
      const inYen = yield* invoiceFor(kiku.id, 3000, "2025-01-20");
      const large = yield* invoiceFor(ada.id, 5000, "2025-01-31");
      yield* World.setDay("2025-01-16");
      const small = yield* invoiceFor(ada.id, 1000, "2025-01-18");
      yield* pay(large, 4500);

      const expected = {
        number: [inYen, large, small],
        dueOn: [small, inYen, large],
        total: [small, inYen, large],
        balance: [large, small, inYen],
      };
      for (const order of ["number", "dueOn", "total", "balance"] as const) {
        assert.deepStrictEqual(yield* found({ order }), expected[order], order);
        assert.deepStrictEqual(yield* found({ order: `-${order}` }), Array.reverse(expected[order]), `-${order}`);
      }
      assert.deepStrictEqual(yield* found({ order: "issuedOn" }), [inYen, large, small]);
      assert.deepStrictEqual(yield* found({}), [small, large, inYen]);
      yield* pay(large, 500);
      assert.deepStrictEqual(yield* found({ order: "-balance" }), [inYen, small, large]);
    }),
  );

  test.effect("goes on where a part ended, also among those that are alike", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const count = size + 5;
      yield* Effect.forEach(Array.range(1, count), (at) => invoiceFor(id, at % 2 === 0 ? 1000 : 2000));
      for (const order of ["-balance", "dueOn", "-number"] as const) {
        const parts = yield* all({ order });
        assert.deepStrictEqual(Array.map(parts, Array.length), [size, 5], order);
        assert.strictEqual(new Set(Array.flatten(parts)).size, count, order);
      }
    }),
  );

  test.effect("is searched by number, customer and exact amount, however its decimals are written", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer("Ada Lovelace", { company: "Analytical Engines 100%" });
      const kiku = yield* World.addCustomer("Kikunae Ikeda", yen);
      const one = yield* invoiceFor(ada.id, 3908);
      const two = yield* invoiceFor(kiku.id, 3908);
      for (const search of ["39.08", "39,08", " 39.08 "]) assert.deepStrictEqual(yield* found({ search }), [one]);
      assert.deepStrictEqual(yield* found({ search: "3908" }), [two]);
      for (const search of ["39.8", "39.081", "9.08"]) assert.deepStrictEqual(yield* found({ search }), []);
      // What is left to pay is looked for as well, as that is what arrives.
      yield* pay(one, 908);
      assert.deepStrictEqual(yield* found({ search: "30" }), [one]);
      assert.deepStrictEqual(yield* found({ search: "39.08" }), [one]);

      assert.deepStrictEqual(yield* found({ search: "ikeda" }), [two]);
      assert.deepStrictEqual(yield* found({ search: "100%" }), [one]);
      const { number } = yield* World.invoiceNow(two);
      assert.deepStrictEqual(yield* found({ search: number ?? "" }), [two]);
      assert.deepStrictEqual(yield* found({ search: "" }), [two, one]);
    }),
  );

  test.effect("is narrowed down to what a service has cost", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { id } = yield* World.running(customerId, plan);
      yield* World.running(customerId, plan);
      const [invoice] = yield* found({ serviceId: id });
      assert.lengthOf(yield* found({ serviceId: id }), 1);
      assert.lengthOf(yield* found({}), 2);
      const { read } = yield* Database;
      const lines = yield* read.query.invoiceItems.findMany({ where: { serviceId: id }, columns: { invoiceId: true } });
      assert.deepStrictEqual(Array.dedupe(Array.map(lines, Struct.get("invoiceId"))), [invoice]);
    }),
  );

  test.effect("is narrowed down by the day of issue, the way to pay, and the currency", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer();
      const kiku = yield* World.addCustomer("Kikunae Ikeda", yen);
      const one = yield* invoiceFor(ada.id, 1000);
      yield* World.setDay("2025-02-03");
      const two = yield* invoiceFor(kiku.id, 2000);
      assert.deepStrictEqual(yield* found({ issuedFrom: "2025-01-15", issuedUntil: "2025-01-15" }), [one]);
      assert.deepStrictEqual(yield* found({ issuedFrom: "2025-01-16" }), [two]);
      assert.deepStrictEqual(yield* found({ currency: "JPY" }), [two]);
      yield* pay(one, 500, "paypal");
      yield* operation(Billing.withOwnerOf(two)(Invoices.chooseWay(two, "stripe")));
      assert.deepStrictEqual(yield* found({ gateway: "paypal" }), [one]);
      assert.deepStrictEqual(yield* found({ gateway: "stripe" }), [two]);
      assert.deepStrictEqual(yield* found({ gateway: "mollie" }), []);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("What the list of invoices comes to", (test) => {
  test.effect("is what it shows, and never adds two currencies", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer();
      const kiku = yield* World.addCustomer("Kikunae Ikeda", yen);
      const late = yield* invoiceFor(ada.id, 1000, "2025-01-16");
      const partly = yield* invoiceFor(ada.id, 2000, "2025-01-15");
      yield* invoiceFor(kiku.id, 5000, "2025-01-16");
      // Whoever pays today is in time.
      yield* invoiceFor(ada.id, 100, "2025-01-17");
      yield* pay(partly, 500);
      yield* pay(yield* invoiceFor(ada.id, 800), 800);
      yield* World.onAccount(
        ada.id,
        Billing.write({
          due: World.begin,
          notes: "",
          lines: [{ description: "", amount: Amount.make(9), taxable: false }],
        }),
      );
      yield* World.setDay("2025-01-17");
      yield* operation(Billing.withOwnerOf(late)(Holds.put(late, { _tag: "Collections" })));

      const counts = { all: 6, unpaid: 4, overdue: 3, held: 1, draft: 1 };
      assert.deepStrictEqual(yield* told(), { ...counts, owed: ["JPY 5000", "USD 2600"] });
      // Whichever part is asked for, the others say how many are in them.
      assert.deepStrictEqual(yield* told({ status: "overdue" }), { ...counts, owed: ["JPY 5000", "USD 2500"] });
      assert.deepStrictEqual(yield* told({ status: "held" }), { ...counts, owed: ["USD 1000"] });
      assert.deepStrictEqual(yield* told({ status: "paid" }), { ...counts, owed: [] });
      for (const status of ["unpaid", "overdue", "held", "draft"] as const) {
        assert.lengthOf(yield* found({ status }), counts[status], status);
      }

      // They are those of what is asked for besides.
      const none = { all: 0, unpaid: 0, overdue: 0, held: 0, draft: 0, owed: [] };
      const one = { ...none, all: 1, unpaid: 1, overdue: 1, owed: ["JPY 5000"] };
      assert.deepStrictEqual(yield* told({ customerId: kiku.id }), one);
      assert.deepStrictEqual(yield* told({ currency: "JPY" }), one);
      assert.deepStrictEqual(yield* told({ search: "nobody" }), none);
      assert.deepStrictEqual(yield* found({ status: "overdue", lateBy: 2 }), [partly]);
    }),
  );
});
