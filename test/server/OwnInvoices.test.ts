import { assert, layer } from "@effect/vitest";
import { Array, Effect, Schema, Stream, String, Struct } from "effect";

import { Amount } from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import type { CustomerId, InvoiceId } from "#domain/Ids";
import { OwnInvoiceEntry, type OwnInvoiceFilter, OwnInvoiceSummary, OwnInvoiceView, Scheduled } from "#domain/Invoices";
import { HostName } from "#domain/Text";
import { ContactPermission } from "#domain/Vocabulary";
import * as Billing from "#server/Billing";
import { ownInvoicesPdf } from "#server/documents/Documents";
import * as Invoices from "#server/Invoices";
import * as Ledger from "#server/Ledger";
import { inquiry, known, ofAccount } from "#server/Operation";
import * as OwnInvoices from "#server/OwnInvoices";
import * as Payments from "#server/Payments";

import * as World from "../support/world.ts";

/** Refuses what has more in it than its schema tells. */
const exact = { onExcessProperty: "error" } as const;

const listOf = (id: CustomerId, filter: OwnInvoiceFilter = {}) =>
  inquiry(ofAccount(id)(OwnInvoices.list(filter))).pipe(
    Effect.map(Struct.get("entries")),
    Effect.tap(Schema.decodeEffect(Schema.toType(Schema.Array(OwnInvoiceEntry)), exact)),
  );

const idsOf = (...asked: Parameters<typeof listOf>) => Effect.map(listOf(...asked), Array.map(Struct.get("id")));

const summaryOf = (id: CustomerId) =>
  inquiry(ofAccount(id)(OwnInvoices.summary)).pipe(
    Effect.tap(Schema.decodeEffect(Schema.toType(OwnInvoiceSummary), exact)),
  );

const scheduledFor = (id: CustomerId, permissions: ReadonlyArray<ContactPermission> = ContactPermission.literals) =>
  inquiry(ofAccount(id)(OwnInvoices.scheduled(World.contactOf(id, permissions)))).pipe(
    Effect.tap(Schema.decodeEffect(Schema.toType(Schema.Array(Scheduled)), exact)),
  );

const invoiceFor = (id: CustomerId, due: string, amount: number, description: string) =>
  World.onAccount(
    id,
    Effect.tap(
      Billing.write({
        due: CalendarDate.make(due),
        notes: "",
        lines: [{ description, amount: Amount.make(amount), taxable: false }],
      }),
      (invoice) => Invoices.publish(invoice, false),
    ),
  );

const numberOf = (id: InvoiceId) => Effect.map(World.invoiceNow(id), ({ number }) => number ?? "");

layer(World.layer, { buildPerTest: true })("The invoices of a customer", (test) => {
  test.effect("are found by their number, a line, an amount, their status and their year", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const { id: other } = yield* World.addCustomer("Grace Hopper");
      yield* invoiceFor(other, "2025-01-31", 1500, "Website work");
      const design = yield* invoiceFor(id, "2025-01-31", 1500, "Website work");
      yield* World.setDay("2026-02-01");
      const move = yield* invoiceFor(id, "2026-02-15", 4250, "Moving a mailbox");
      yield* World.pay(yield* World.invoiceNow(design), "one");

      assert.deepStrictEqual(yield* idsOf(id), [move, design]);
      assert.deepStrictEqual(yield* idsOf(id, { search: yield* numberOf(design) }), [design]);
      assert.deepStrictEqual(yield* idsOf(id, { search: "mailbox" }), [move]);
      assert.deepStrictEqual(yield* idsOf(id, { search: "15.00" }), [design]);
      assert.deepStrictEqual(yield* idsOf(id, { search: "42,50" }), [move]);
      assert.deepStrictEqual(yield* idsOf(id, { status: "unpaid" }), [move]);
      assert.deepStrictEqual(yield* idsOf(id, { year: "2025" }), [design]);
      assert.deepStrictEqual(yield* idsOf(id, { year: "2024" }), []);
      assert.deepStrictEqual((yield* summaryOf(id)).years, ["2026", "2025"]);
    }),
  );

  test.effect("are found by the website that they are for, as long as it is theirs", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 } }));
      const by = yield* invoiceFor(id, "2025-01-31", 1500, "Website work");
      const [, first] = yield* idsOf(id);
      assert.deepStrictEqual((yield* summaryOf(id)).sites, ["example.com"]);
      assert.deepStrictEqual(yield* idsOf(id, { site: HostName.make("example.com") }), [first]);
      assert.deepStrictEqual(yield* idsOf(id, { site: HostName.make("example.org") }), []);
      assert.deepStrictEqual(yield* idsOf(id), [by, first]);
    }),
  );

  test.effect("say with what they were paid, or what will be charged for them", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* World.onAccount(id, Ledger.grant(Amount.make(500), { _tag: "Adjusted", note: "" }));
      yield* World.addPayMethod(id);
      const invoice = yield* invoiceFor(id, "2025-01-31", 1500, "Website work");
      const [waiting] = yield* listOf(id);
      // What there is of credit is used as soon as the invoice is issued.
      World.isWith(waiting, { paidBy: [], usesCredit: true, balance: World.dollars(1000) });
      const method = yield* known(Effect.succeed(waiting?.charge?.method));
      assert.strictEqual(method.label, "4242");

      yield* Payments.collect(invoice, method.id);
      const [paid] = yield* listOf(id);
      World.isWith(paid, {
        status: "paid",
        paidBy: [{ gateway: "stripe", method: "4242" }],
        usesCredit: true,
        charge: null,
        suspendsOn: null,
      });
      World.isWith(yield* summaryOf(id), {
        credit: World.dollars(0),
        paidThisYear: World.dollars(1000),
        method,
      });

      const { content } = yield* inquiry(
        ofAccount(id)(OwnInvoices.file(World.contactOf(id, ContactPermission.literals), {})),
      );
      const [, row = ""] = String.split("\r\n")(yield* Stream.mkString(Stream.decodeText(content)));
      const number = yield* numberOf(invoice);
      assert.deepStrictEqual(String.split(",")(row), [
        number,
        "2025-01-15",
        "2025-01-31",
        "Website work",
        "Credit and 4242",
        "Paid",
        "15.00",
        "0.00",
      ]);
    }),
  );

  test.effect("tell on their page what else comes if nobody pays, without the mails about it", () =>
    Effect.gen(function* () {
      yield* World.setRules({
        chargeDaysBefore: 0,
        chargeAgain: { every: 3, times: 2 },
        suspendAfter: 10,
        terminateAfter: 40,
      });
      const { id } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      yield* World.running(id, plan);
      yield* World.liveThrough("2025-02-08");
      const [renewal] = yield* listOf(id, { status: "unpaid" });
      const { id: invoice, dueOn } = yield* known(Effect.succeed(renewal));
      assert.strictEqual(dueOn, "2025-02-15");
      const viewed = inquiry(ofAccount(id)(OwnInvoices.view(invoice))).pipe(
        Effect.tap(Schema.decodeEffect(Schema.toType(OwnInvoiceView), exact)),
      );
      const ending = [
        { step: "suspension", on: "2025-02-25" },
        { step: "termination", on: "2025-03-27" },
      ];
      // Whoever pays by hand is charged nothing.
      World.isWith(yield* viewed, { steps: ending });
      yield* World.addPayMethod(id);
      World.isWith(yield* viewed, {
        steps: [
          { step: "charge", on: "2025-02-15" },
          { step: "charge", on: "2025-02-18" },
          { step: "charge", on: "2025-02-21" },
          ...ending,
        ],
      });
      yield* Payments.collect(invoice, (yield* known(Effect.succeed((yield* viewed).charge?.method))).id);
      World.isWith(yield* viewed, { status: "paid", steps: [] });
    }),
  );

  test.effect("are followed by what comes by itself, as far as whoever asks may know of it", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const service = yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 } }));
      const byHand = yield* scheduledFor(id);
      assert.deepStrictEqual(Array.map(byHand, Struct.pick(["day", "step", "method", "amount"])), [
        { day: CalendarDate.make("2025-02-01"), step: "invoice", method: null, amount: World.dollars(1000) },
        { day: CalendarDate.make("2025-02-15"), step: "due", method: null, amount: World.dollars(1000) },
      ]);
      World.isWith(byHand[0]?.about, { _tag: "Renewal" });

      yield* World.addPayMethod(id);
      const charged = yield* scheduledFor(id);
      assert.deepStrictEqual(Array.map(charged, Struct.get("step")), ["invoice", "charge"]);
      World.isWith(charged[1]?.method ?? undefined, { label: "4242" });
      assert.deepStrictEqual(yield* scheduledFor(id, ["billing"]), []);

      // Once it is invoiced, the charge is for the invoice.
      yield* World.liveThrough("2025-02-01");
      const [next] = yield* scheduledFor(id, ["billing"]);
      World.isWith(next, { step: "charge", amount: World.dollars(1000) });
      assert.strictEqual(next?.about._tag, "Invoice");
      assert.strictEqual(service.customerId, id);
    }),
  );

  test.effect("are printed together, without those of others", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const { id: other } = yield* World.addCustomer("Grace Hopper");
      const first = yield* invoiceFor(id, "2025-01-31", 1500, "Website work");
      const second = yield* invoiceFor(id, "2025-01-31", 500, "Moving a mailbox");
      const strange = yield* invoiceFor(other, "2025-01-31", 900, "Secret work");
      const printed = yield* inquiry(ofAccount(id)(ownInvoicesPdf({ invoices: [first, second, strange] })));
      assert.include(printed.name, `${yield* numberOf(first)}-${yield* numberOf(second)}`);
      const failure = yield* Effect.flip(inquiry(ofAccount(id)(ownInvoicesPdf({ invoices: [strange] }))));
      assert.strictEqual(failure._tag, "NotFound");
    }),
  );
});
