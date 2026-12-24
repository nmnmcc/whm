import { assert, layer } from "@effect/vitest";
import { Array, Effect, Schema, Struct } from "effect";

import { Amount } from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import type { CustomerId, InvoiceId } from "#domain/Ids";
import { Owed } from "#domain/Invoices";
import * as Billing from "#server/Billing";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Holds from "#server/Holds";
import * as Invoices from "#server/Invoices";
import { inquiry, ofAccount, operation } from "#server/Operation";
import * as OwnInvoices from "#server/OwnInvoices";

import * as World from "../support/world.ts";

/** Refuses what has more in it than its schema tells. */
const exact = { onExcessProperty: "error" } as const;

const owedBy = (id: CustomerId) =>
  inquiry(ofAccount(id)(OwnInvoices.owed)).pipe(Effect.tap(Schema.decodeEffect(Schema.toType(Owed), exact)));

const write = (due: string, amount: number, ...descriptions: Array.NonEmptyReadonlyArray<string>) =>
  Billing.write({
    due: CalendarDate.make(due),
    notes: "",
    lines: Array.map(descriptions, (description) => ({ description, amount: Amount.make(amount), taxable: false })),
  });

const invoiceFor = (id: CustomerId, due: string, amount: number, ...about: Array.NonEmptyReadonlyArray<string>) =>
  World.onAccount(
    id,
    Effect.tap(write(due, amount, ...about), (invoice) => Invoices.publish(invoice, false)),
  );

const hold = (id: InvoiceId) =>
  operation(Billing.withOwnerOf(id)(Holds.put(id, { _tag: "Payment", until: CalendarDate.make("2025-03-20") })));

layer(World.layer, { buildPerTest: true })("What a customer owes", (test) => {
  test.effect("is every unpaid invoice that they got, what is due first before the others, to the cent", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const { id: other } = yield* World.addCustomer("Grace Hopper");
      assert.deepStrictEqual(yield* owedBy(id), { balance: World.dollars(0), invoices: [] });
      yield* invoiceFor(other, "2025-01-20", 77_777, "Work by hand");
      const second = yield* invoiceFor(id, "2025-02-10", 21_420, "Work by hand");
      const first = yield* invoiceFor(id, "2025-01-31", 9639, "Work by hand");
      // A draft is with staff alone.
      yield* World.onAccount(id, write("2025-01-31", 5000, "Not sent yet"));

      const { balance, invoices } = yield* owedBy(id);
      assert.deepStrictEqual(balance, World.dollars(31_059));
      assert.deepStrictEqual(Array.map(invoices, Struct.get("id")), [first, second]);

      yield* World.pay(yield* World.invoiceNow(first), "one");
      yield* World.pay(yield* World.invoiceNow(second), "two");
      assert.deepStrictEqual(yield* owedBy(id), { balance: World.dollars(0), invoices: [] });
    }),
  );

  test.effect("leaves out of the sum what a payment is under way for, and says so", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const paying = yield* invoiceFor(id, "2025-01-31", 1000, "Work by hand");
      yield* invoiceFor(id, "2025-02-10", 500, "Work by hand");
      yield* hold(paying);
      const { balance, invoices } = yield* owedBy(id);
      assert.deepStrictEqual(balance, World.dollars(500));
      assert.deepStrictEqual(Array.map(invoices, Struct.get("hold")), ["Payment", null]);
    }),
  );

  test.effect("names three of the things on an invoice, each once, and counts all", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* invoiceFor(id, "2025-01-31", 100, "One", "Two", "One", "Three", "Four");
      const { invoices } = yield* owedBy(id);
      assert.deepStrictEqual(invoices[0]?.about, {
        count: 4,
        first: Array.map(["One", "Two", "Three"], (text) => ({ _tag: "Words", text }) as const),
      });
    }),
  );

  test.effect("says of a renewal which service it is for, by what it is charged, and when that is suspended", () =>
    Effect.gen(function* () {
      yield* World.setRules({ suspendAfter: 3 });
      const { id } = yield* World.addCustomer();
      const service = yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 } }));
      yield* World.addPayMethod(id);
      yield* World.liveThrough("2025-02-01");
      const { invoices } = yield* owedBy(id);
      const [renewal] = invoices;
      World.isWith(renewal?.about.first[0], { _tag: "Service", id: service.id });
      World.isWith(renewal, { dueOn: "2025-02-15", suspendsOn: "2025-02-18" });
      World.isWith(renewal?.charge?.method, { label: "4242" });
      yield* operation(Writer.use((writer) => writer.delete(tables.payMethods)));
      World.isWith((yield* owedBy(id)).invoices[0], { charge: null });
    }),
  );
});
