import { assert, layer } from "@effect/vitest";
import { Array, Effect, Struct } from "effect";

import { Amount } from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import type { CustomerId, InvoiceId, PayableId } from "#domain/Ids";
import type { WaySettings } from "#domain/Payments";
import { CurrencyCode } from "#domain/Text";
import { computer } from "#plugin/Testing";
import * as BankTransfers from "#server/BankTransfers";
import * as Billing from "#server/Billing";
import * as Currencies from "#server/Currencies";
import * as Holds from "#server/Holds";
import * as Invoices from "#server/Invoices";
import { inquiry, known, ofAccount, operation } from "#server/Operation";
import * as OwnInvoices from "#server/OwnInvoices";
import * as Payables from "#server/Payables";
import * as Payments from "#server/Payments";
import * as Ways from "#server/Ways";

import { answerOf } from "../support/desk.ts";
import * as World from "../support/world.ts";

const way = "banktransfer";

const saved = (settings: Partial<typeof World.bankAccount> = {}) =>
  Payments.saveGateway({ name: way, enabled: true, settings: { ...World.bankAccount, ...settings } });

const viewOf = (customerId: CustomerId, id: PayableId) => inquiry(ofAccount(customerId)(BankTransfers.view(id, way)));
const invoiceOf = (customerId: CustomerId, id: InvoiceId) => inquiry(ofAccount(customerId)(OwnInvoices.view(id)));
const announce = (customerId: CustomerId, id: PayableId, gateway = way) =>
  World.onAccount(customerId, BankTransfers.announce(id, gateway));
const withdraw = (customerId: CustomerId, id: PayableId) => World.onAccount(customerId, BankTransfers.withdraw(id));

/** A service whose renewal is due on the 15th of February, after which it is suspended on the 18th. */
const renewed = Effect.gen(function* () {
  yield* saved();
  const { id: customerId } = yield* World.addCustomer();
  const service = yield* World.running(customerId, yield* World.addProduct({ prices: { monthly: 1000 } }));
  yield* World.liveThrough("2025-02-14");
  const [invoice] = yield* World.unpaid(customerId);
  const { id } = yield* known(Effect.succeed(invoice));
  return { customerId, service, id };
});

const billed = (customerId: CustomerId, cents: number) =>
  Effect.map(
    World.onAccount(
      customerId,
      Invoices.raise({
        lines: [{ kind: "manual", description: "Work", amount: Amount.make(cents), taxable: false }],
        due: CalendarDate.make("2025-03-01"),
      }),
    ),
    Struct.get("id"),
  );

layer(World.layer, { buildPerTest: true })("A bank transfer", (test) => {
  test.effect("has all that is written on it, for one invoice as for several", () =>
    Effect.gen(function* () {
      const { customerId, id } = yield* renewed;
      const one = yield* viewOf(customerId, id);
      World.isWith(one, {
        payee: { holder: "Example Hosting", number: "DE02 1203 0000 0000 2020 51", bank: "", bic: "" },
        text: World.bankAccount.instructions,
        amount: World.dollars(1000),
        owed: World.dollars(1000),
        reference: "INV-2",
        isAnnounced: false,
        waitsUntil: "2025-02-21",
      });
      const other = yield* billed(customerId, 500);
      const both = yield* World.onAccount(customerId, Payables.gatherOwn({ invoices: [id, other] }));
      const together = yield* viewOf(customerId, both);
      World.isWith(together, { amount: World.dollars(1500), reference: "INV-2, INV-3" });
      assert.deepStrictEqual(Array.map(together.invoices, Struct.get("number")), ["INV-2", "INV-3"]);

      const { id: stranger } = yield* World.addCustomer();
      assert.strictEqual(yield* answerOf(viewOf(stranger, id)), "NotFound");
      assert.strictEqual(yield* answerOf(announce(stranger, id)), "NotFound");
      // Whoever is paid by a processor has nothing to announce.
      assert.strictEqual(yield* answerOf(announce(customerId, id, "stripe")), "NotFound");
    }),
  );

  test.effect("says how much it is in the currency that the operator takes, at a rate that holds", () =>
    Effect.gen(function* () {
      const { customerId, id } = yield* renewed;
      const eur = CurrencyCode.make("EUR");
      const usual: WaySettings = { name: {}, position: 0, atOrder: true, convertsTo: eur };
      yield* operation(Currencies.add({ code: eur, decimals: 2, rate: 0.9 }));
      yield* operation(Ways.save(way, usual));
      const offered = Effect.map(invoiceOf(customerId, id), ({ ways }) =>
        Array.map(ways?.gateways ?? [], Struct.pick(["converts", "gateway"])),
      );
      const currency = { code: eur, decimals: 2 };
      assert.deepStrictEqual(yield* offered, [
        { gateway: way, converts: { currency, rate: 0.9 } },
        { gateway: "stripe", converts: null },
      ]);
      World.isWith(yield* viewOf(customerId, id), { amount: { amount: 900, currency }, owed: World.dollars(1000) });
      // From when the customer has begun, the amount stays as they were told.
      yield* Payments.checkout({ customerId, id }, way, computer);
      yield* operation(Currencies.edit(eur, { decimals: 2, rate: 0.8 }));
      World.isWith(yield* viewOf(customerId, id), { amount: { amount: 900, currency } });
      assert.deepStrictEqual((yield* offered)[0]?.converts?.rate, 0.9);
    }),
  );

  test.effect("that is announced keeps what comes next away for some days, once", () =>
    Effect.gen(function* () {
      const { customerId, id, service } = yield* renewed;
      yield* announce(customerId, id);
      World.isWith(yield* World.invoiceNow(id), {
        hold: { _tag: "Transfer", gateway: way, until: "2025-02-21" },
        transferUntil: "2025-02-21",
      });
      World.isWith(yield* viewOf(customerId, id), { isAnnounced: true, waitsUntil: "2025-02-21" });
      World.isWith(yield* invoiceOf(customerId, id), {
        hold: "Transfer",
        awaited: { gateway: way, reference: null, until: "2025-02-21" },
        ways: null,
      });
      assert.deepStrictEqual(
        [
          yield* answerOf(announce(customerId, id)),
          yield* answerOf(Payments.checkout({ customerId, id }, "stripe", computer)),
        ],
        ["payment_under_way", "payment_under_way"],
      );
      yield* World.liveThrough("2025-02-21");
      World.isWith(yield* World.serviceNow(service.id), { status: "active" });
      assert.strictEqual(yield* World.mailsOf("InvoiceOverdue"), 0);
      yield* World.liveThrough("2025-02-22");
      World.isWith(yield* World.invoiceNow(id), { hold: null });
      World.isWith(yield* World.serviceNow(service.id), { status: "suspended" });
      World.isWith(yield* viewOf(customerId, id), { isAnnounced: false, waitsUntil: null });
      assert.strictEqual(yield* answerOf(announce(customerId, id)), "transfer_not_awaited");
    }),
  );

  test.effect("can be taken back, which gives no more days than there were", () =>
    Effect.gen(function* () {
      const { customerId, id } = yield* renewed;
      yield* announce(customerId, id);
      yield* World.liveThrough("2025-02-17");
      yield* withdraw(customerId, id);
      World.isWith(yield* World.invoiceNow(id), { hold: null });
      World.isWith(yield* viewOf(customerId, id), { isAnnounced: false, waitsUntil: "2025-02-21" });
      yield* announce(customerId, id);
      World.isWith(yield* World.invoiceNow(id), { hold: { _tag: "Transfer", gateway: way, until: "2025-02-21" } });
      // What staff wait for is not the customer's to take back.
      const until = CalendarDate.make("2025-03-01");
      yield* operation(Billing.withOwnerOf(id)(Holds.put(id, { _tag: "Payment", until })));
      yield* withdraw(customerId, id);
      World.isWith(yield* World.invoiceNow(id), { hold: { _tag: "Payment", gateway: null, reference: null, until } });
    }),
  );

  test.effect("is waited for no more once money is there, whoever tells of it", () =>
    Effect.gen(function* () {
      const { customerId, id } = yield* renewed;
      yield* announce(customerId, id);
      yield* World.pay({ customerId, id }, "2025-02-17/0042");
      World.isWith(yield* World.invoiceNow(id), { status: "paid", hold: null });
      assert.strictEqual(yield* answerOf(viewOf(customerId, id)), "invoice_not_unpaid");

      const other = yield* billed(customerId, 500);
      yield* announce(customerId, other);
      yield* World.tell({ _tag: "Pending", payableId: other, reference: "debit-1" });
      World.isWith(yield* World.invoiceNow(other), {
        hold: { _tag: "Payment", gateway: "stripe", reference: "debit-1", until: "2025-02-28" },
      });
    }),
  );

  test.effect("is not announced where the operator waits for none, and goes to no wrong IBAN", () =>
    Effect.gen(function* () {
      const { customerId, id } = yield* renewed;
      yield* World.setRules({ transferDays: null });
      World.isWith(yield* viewOf(customerId, id), { waitsUntil: null });
      assert.strictEqual(yield* answerOf(announce(customerId, id)), "transfer_not_awaited");
      assert.strictEqual(yield* answerOf(saved({ account: "DE02 1203 0000 0000 2020 52" })), "iban_wrong");
      assert.strictEqual(yield* answerOf(saved({ account: "普通 1234567" })), "done");
    }),
  );
});
