/** How invoices are charged by themselves, through which provider, and what becomes of cards that end. */
import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Effect, Number, Redacted, Ref, String, Struct } from "effect";

import { Amount } from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import type { CustomerId, InvoiceId, ServiceId } from "#domain/Ids";
import type { GatewayName } from "#domain/Modules";
import { CurrencyCode } from "#domain/Text";
import { computer } from "#plugin/Testing";
import * as Billing from "#server/Billing";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Invoices from "#server/Invoices";
import type { Gateway } from "#server/modules/Gateway";
import { ModuleError } from "#server/modules/ModuleError";
import { inquiry, known, ofAccount, operation } from "#server/Operation";
import * as OwnInvoices from "#server/OwnInvoices";
import * as Payments from "#server/Payments";
import * as PaymentTokens from "#server/security/PaymentTokens";
import * as Worker from "#server/Worker";

import * as World from "../support/world.ts";

const declined = new ModuleError({ reason: "Refused", detail: "Do not honour." });

/** Switches bank transfers on or off. In the world, they are off. */
const transfer = (enabled: boolean) =>
  Payments.saveGateway({ name: "banktransfer", enabled, settings: World.bankAccount });

const payThrough = (id: ServiceId, gateway: GatewayName | null) =>
  operation(Writer.use((writer) => writer.update(tables.services).set({ gateway }).where(eq(tables.services.id, id))));

/** A customer with a monthly service that is due on the 15th, and invoiced for February on the 1st. */
const renewing = Effect.fnUntraced(function* (gateway: GatewayName | null = null) {
  const { id } = yield* World.addCustomer();
  const service = yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 } }));
  yield* payThrough(service.id, gateway);
  return { id, service };
});

const methodsOf = (customerId: CustomerId) =>
  Database.use(({ read }) => read.query.payMethods.findMany({ where: { customerId } }));

const firstMethodOf = (customerId: CustomerId) =>
  Effect.flatMap(methodsOf(customerId), (all) => Effect.orDie(Effect.fromNullishOr(all[0])));

const keepCard = (customerId: CustomerId, token: string, expires: string) =>
  World.tell({ _tag: "Kept", customerId, kept: { token: Redacted.make(token), label: "Visa •••• 4242", expires } });

/** What the mails of a kind number after each of some days. */
const mailsThrough = (tag: Parameters<typeof World.mailsOf>[0], days: ReadonlyArray<string>) =>
  Effect.forEach(days, (day) => Effect.andThen(World.liveThrough(day), World.mailsOf(tag)));

layer(World.layer, { buildPerTest: true })("Automatic charges", (test) => {
  test.effect("are tried again on the days that the operator chose, and not on those of notices", () =>
    Effect.gen(function* () {
      const { trouble } = yield* World.Outside;
      yield* World.setRules({ chargeAgain: { every: 3, times: 2 }, suspendAfter: null });
      const { id } = yield* renewing();
      yield* World.addPayMethod(id);
      yield* World.liveThrough("2025-02-01");
      // Every charge is declined, and the customer is told each time.
      yield* Ref.set(trouble, declined);
      const days = ["2025-02-15", "2025-02-16", "2025-02-18", "2025-02-21", "2025-02-22", "2025-02-24"];
      assert.deepStrictEqual(yield* mailsThrough("PaymentFailed", days), [1, 1, 2, 3, 3, 3]);
      assert.strictEqual(yield* World.mailsOf("InvoiceOverdue"), 3);
    }),
  );

  test.effect("are not made again if the money was taken and cannot be booked", () =>
    Effect.gen(function* () {
      yield* World.setRules({ chargeAgain: { every: 1, times: 5 }, suspendAfter: 2 });
      const { id, service } = yield* renewing();
      yield* World.addPayMethod(id);
      yield* World.liveThrough("2025-02-01");
      const charged = yield* Ref.make(0);
      const yen = { amount: Amount.make(1500), currency: { code: CurrencyCode.make("JPY"), decimals: 0 } };
      const charge: Gateway["charge"] = ({ payableId }) =>
        Effect.as(Ref.update(charged, Number.increment), [
          { _tag: "Paid", payableId, reference: "pi_yen", amount: yen, fee: null, kept: null },
        ]);
      yield* Effect.forEach(["2025-02-15", "2025-02-16", "2025-02-18"], World.liveThrough).pipe(
        World.stripeWith({ charge }),
      );
      assert.strictEqual(yield* Ref.get(charged), 1);
      assert.deepStrictEqual(Array.map(yield* World.failures, Struct.get("task")), ["book"]);
      World.isWith(yield* World.serviceNow(service.id), { status: "active" });
    }),
  );

  test.effect("are tried once only if the operator wants that", () =>
    Effect.gen(function* () {
      const { trouble } = yield* World.Outside;
      yield* World.setRules({ chargeAgain: null, suspendAfter: null });
      const { id } = yield* renewing();
      yield* World.addPayMethod(id);
      yield* World.liveThrough("2025-02-01");
      yield* Ref.set(trouble, declined);
      assert.deepStrictEqual(
        yield* mailsThrough("PaymentFailed", ["2025-02-15", "2025-02-18", "2025-02-28"]),
        [1, 1, 1],
      );
    }),
  );

  test.effect("take what is kept for the provider of a service, and tell once if nothing is", () =>
    Effect.gen(function* () {
      const { calls } = yield* World.Outside;
      yield* World.setRules({ suspendAfter: null });
      yield* transfer(true);
      const byTransfer = yield* renewing("banktransfer");
      yield* World.addPayMethod(byTransfer.id);
      const byCard = yield* renewing("stripe");
      const anyhow = yield* renewing();
      yield* World.liveThrough("2025-02-01");
      const renewals = yield* Effect.forEach([byTransfer, byCard, anyhow], ({ id }) => World.unpaid(id));
      assert.deepStrictEqual(
        Array.map(renewals, (unpaid) => unpaid[0]?.gateway),
        ["banktransfer", "stripe", null],
      );
      yield* Ref.set(calls, []);
      // Only the customer who pays by card and has none kept learns of it, and only once.
      assert.deepStrictEqual(
        yield* mailsThrough("ChargeImpossible", ["2025-02-15", "2025-02-18", "2025-02-21"]),
        [1, 1, 1],
      );
      assert.isFalse(Array.some(yield* Ref.get(calls), String.startsWith("charge")));
    }),
  );

  test.effect("are kept to the provider of the services on one invoice, if they agree", () =>
    Effect.gen(function* () {
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      const ways = [
        ["stripe", "stripe"],
        ["stripe", "banktransfer"],
      ] as const;
      const customers = yield* Effect.forEach(ways, (both) =>
        Effect.gen(function* () {
          const { id } = yield* World.addCustomer();
          const services = yield* Effect.forEach(both, () => World.running(id, product));
          yield* Effect.forEach(services, (service, index) => payThrough(service.id, both[index] ?? null));
          return id;
        }),
      );
      yield* World.liveThrough("2025-02-01");
      const renewals = yield* Effect.forEach(customers, World.unpaid);
      assert.deepStrictEqual(
        Array.map(renewals, (unpaid) => Array.map(unpaid, ({ gateway }) => gateway)),
        [["stripe"], [null]],
      );
    }),
  );
});

/** An invoice that is due and paid through bank transfer. */
const byTransfer = Effect.gen(function* () {
  const { id: customerId } = yield* World.addCustomer();
  const id = yield* World.onAccount(
    customerId,
    Effect.gen(function* () {
      const line = { description: "Work", amount: Amount.make(1000), taxable: false };
      const draft = yield* Billing.write({ due: CalendarDate.make("2025-02-01"), notes: "", lines: [line] });
      yield* Invoices.publish(draft, false);
      yield* Invoices.chooseWay(draft, "banktransfer");
      return draft;
    }),
  );
  return { customerId, id };
});

layer(World.layer, { buildPerTest: true })("The provider of an invoice", (test) => {
  test.effect("binds customers only if the operator wants that, and only while it is switched on", () =>
    Effect.gen(function* () {
      yield* transfer(true);
      const subject = yield* byTransfer;
      const { customerId, id } = subject;
      const waysOf = Effect.map(World.onAccount(customerId, Billing.view(id)), ({ ways }) =>
        Array.map(ways?.gateways ?? [], Struct.get("gateway")),
      );
      assert.deepStrictEqual(yield* waysOf, ["banktransfer", "stripe"]);
      yield* Payments.checkout(subject, "stripe", computer);

      yield* World.setRules({ gatewayChoice: false });
      assert.deepStrictEqual(yield* waysOf, ["banktransfer"]);
      const refusal = yield* Effect.flip(Payments.checkout(subject, "stripe", computer));
      assert.deepInclude(refusal, { _tag: "Refused", rule: "gateway_not_chosen" });
      yield* World.addPayMethod(customerId);
      const method = yield* firstMethodOf(customerId);
      assert.deepInclude(yield* Effect.flip(Payments.pay(subject, method.id)), { rule: "gateway_not_chosen" });

      yield* transfer(false);
      assert.deepStrictEqual(yield* waysOf, ["stripe"]);
      yield* Payments.checkout(subject, "stripe", computer);
    }),
  );

  test.effect("charges nothing kept with a provider that was switched off", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* World.addPayMethod(id);
      assert.isDefined(yield* Payments.methodFor(id, "stripe"));
      assert.isDefined(yield* Payments.methodFor(id, "gocardless"), "a way that is off is as if none was chosen");
      yield* Payments.saveGateway({
        name: "stripe",
        enabled: false,
        settings: {
          secretKey: Redacted.make("sk"),
          webhookSecret: Redacted.make("whsec"),
          keepMethods: true,
          publishableKey: "",
        },
      });
      assert.isUndefined(yield* Payments.methodFor(id, "stripe"));
      assert.isUndefined(yield* Payments.methodFor(id, null));
    }),
  );

  test.effect("is chosen by staff as long as it is not paid", () =>
    Effect.gen(function* () {
      const { customerId, id } = yield* byTransfer;
      yield* World.onAccount(customerId, Invoices.chooseWay(id, null));
      World.isWith(yield* World.invoiceNow(id), { gateway: null });
      yield* World.pay({ customerId, id }, "transfer-1");
      const refusal = yield* Effect.flip(World.onAccount(customerId, Invoices.chooseWay(id, "stripe")));
      assert.deepInclude(refusal, { _tag: "Refused", rule: "invoice_not_unpaid" });
    }),
  );
});

layer(World.layer, { buildPerTest: true })("Cards that end", (test) => {
  test.effect("are told of once in their last month, from the day that the operator chose", () =>
    Effect.gen(function* () {
      yield* World.setRules({ endingNoticeDay: 5 });
      const { id } = yield* World.addCustomer();
      yield* keepCard(id, "tok_1", "2025-02");
      yield* keepCard(id, "tok_2", "2025-03");
      const days = ["2025-02-04", "2025-02-05", "2025-02-06", "2025-03-04", "2025-03-09"];
      assert.deepStrictEqual(yield* mailsThrough("PayMethodEnding", days), [0, 1, 1, 1, 2]);
    }),
  );

  test.effect("are told of again when the bank has sent one that ends later", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* keepCard(id, "tok_1", "2025-02");
      assert.deepStrictEqual(yield* mailsThrough("PayMethodEnding", ["2025-02-01", "2025-02-02"]), [1, 1]);
      yield* World.tell({
        _tag: "Renewed",
        kept: { token: Redacted.make("tok_1"), label: "Visa •••• 4242", expires: "2025-03" },
      });
      World.isWith((yield* methodsOf(id))[0], { endingTold: false, expires: "2025-03" });
      assert.deepStrictEqual(yield* mailsThrough("PayMethodEnding", ["2025-03-01"]), [2]);
    }),
  );

  test.effect("are not told of if the operator does not want that", () =>
    Effect.gen(function* () {
      yield* World.setRules({ endingNoticeDay: null });
      const { id } = yield* World.addCustomer();
      yield* keepCard(id, "tok_1", "2025-02");
      assert.deepStrictEqual(yield* mailsThrough("PayMethodEnding", ["2025-02-01", "2025-02-28"]), [0, 0]);
    }),
  );

  test.effect("are forgotten here and at the provider after their last month, unless the operator keeps them", () =>
    Effect.gen(function* () {
      const { calls } = yield* World.Outside;
      const { id } = yield* World.addCustomer();
      yield* keepCard(id, "tok_1", "2025-02");
      yield* keepCard(id, "tok_2", "2025-03");
      yield* World.setRules({ keepExpiredMethods: true });
      yield* World.liveThrough("2025-03-01");
      assert.lengthOf(yield* methodsOf(id), 2);
      yield* World.setRules({ keepExpiredMethods: false });
      yield* World.liveThrough("2025-03-02");
      const remaining = yield* methodsOf(id);
      const tokens = yield* Effect.forEach(remaining, ({ token }) => PaymentTokens.open(token));
      assert.deepStrictEqual(Array.map(tokens, Redacted.value), ["tok_2"]);
      assert.include(yield* Ref.get(calls), "forget tok_1");
      const forgotten = yield* World.dailyReport({ task: "forget_card" });
      assert.deepStrictEqual(
        Array.map(forgotten.entries.entries, ({ subject }) => subject?._tag === "Customer" && subject.customer.id),
        [id],
      );
    }),
  );
});

/** An invoice that staff wrote, due on the first of February. */
const written = (customerId: CustomerId) =>
  World.onAccount(
    customerId,
    Effect.gen(function* () {
      const line = { description: "Work", amount: Amount.make(1000), taxable: false };
      const draft = yield* Billing.write({ due: CalendarDate.make("2025-02-01"), notes: "", lines: [line] });
      yield* Invoices.publish(draft, false);
      return draft;
    }),
  );

/** The processor of the world, as one that charges what it keeps only without its holder. */
const absentOnly = World.stripeWith({ chargesAbsentOnly: true });

layer(World.layer, { buildPerTest: true })("Who starts a charge", (test) => {
  const charges = Effect.flatMap(World.Outside, ({ calls }) =>
    Effect.map(Ref.get(calls), Array.filter(String.startsWith("charge"))),
  );

  test.effect("is told to the provider: the customer who pays, or wsctl and staff without them", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      yield* World.addPayMethod(customerId);
      const { id: method } = yield* firstMethodOf(customerId);
      const [byHand, byStaff, byItself] = yield* Effect.all([
        written(customerId),
        written(customerId),
        written(customerId),
      ]);
      yield* Payments.pay({ customerId, id: byHand }, method);
      yield* Payments.collect(byStaff, method);
      yield* Worker.handle({ _tag: "Charge", invoiceId: byItself }, 1);
      const numbers = yield* Effect.forEach([byHand, byStaff, byItself], (id) =>
        Effect.map(World.invoiceNow(id), Struct.get("number")),
      );
      // Renewals, which wsctl charges on their days, say so as well.
      assert.deepStrictEqual(
        yield* charges,
        Array.zipWith(numbers, ["customer", "unscheduled", "unscheduled"], (number, by) => `charge ${number} as ${by}`),
      );
    }),
  );

  test.effect("is never the customer with a provider that charges only without them", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      yield* World.addPayMethod(customerId);
      const { id: method } = yield* firstMethodOf(customerId);
      const id = yield* written(customerId);
      const offered = yield* absentOnly(World.onAccount(customerId, Billing.view(id)));
      assert.deepStrictEqual(offered.ways?.payMethods, []);
      const refusal = yield* Effect.flip(absentOnly(Payments.pay({ customerId, id }, method)));
      assert.deepInclude(refusal, { _tag: "Refused", rule: "gateway_disabled" });
      yield* absentOnly(Worker.handle({ _tag: "Charge", invoiceId: id }, 1));
      World.isWith(yield* World.invoiceNow(id), { status: "paid" });
      assert.lengthOf(yield* charges, 1);
    }),
  );
});

/** Moves the charge of an invoice as its customer does. */
const move = (customerId: CustomerId, id: InvoiceId, on: string) =>
  World.onAccount(customerId, OwnInvoices.moveCharge(id, CalendarDate.make(on)));

const seen = (customerId: CustomerId, id: InvoiceId) => inquiry(ofAccount(customerId)(OwnInvoices.view(id)));

/** A renewal that is charged on the 15th, and whose service would be suspended on the 18th. */
const charging = Effect.gen(function* () {
  const { id: customerId } = yield* renewing();
  yield* World.addPayMethod(customerId);
  yield* World.liveThrough("2025-02-10");
  const [invoice] = yield* World.unpaid(customerId);
  const { id } = yield* known(Effect.succeed(invoice));
  return { customerId, id };
});

layer(World.layer, { buildPerTest: true })("A charge that its customer moves", (test) => {
  test.effect("comes on the day that they chose, and nothing is said or done before", () =>
    Effect.gen(function* () {
      const { customerId, id } = yield* charging;
      const { charge, movable } = yield* seen(customerId, id);
      assert.strictEqual(charge?.day, "2025-02-15");
      assert.deepStrictEqual(movable, {
        from: CalendarDate.make("2025-02-15"),
        until: CalendarDate.make("2025-02-17"),
      });

      yield* move(customerId, id, "2025-02-17");
      const moved = yield* seen(customerId, id);
      World.isWith(moved, { hold: "Postponed" });
      assert.strictEqual(moved.charge?.day, "2025-02-17");
      assert.deepStrictEqual(yield* mailsThrough("InvoiceOverdue", ["2025-02-15", "2025-02-16"]), [0, 0]);
      World.isWith(yield* World.invoiceNow(id), { status: "unpaid" });
      yield* World.liveThrough("2025-02-17");
      World.isWith(yield* World.invoiceNow(id), { status: "paid", paidOn: "2025-02-17" });
    }),
  );

  test.effect("can be moved back, and paid before", () =>
    Effect.gen(function* () {
      const { customerId, id } = yield* charging;
      yield* move(customerId, id, "2025-02-16");
      yield* move(customerId, id, "2025-02-15");
      World.isWith(yield* World.invoiceNow(id), { hold: null });
      yield* move(customerId, id, "2025-02-17");
      yield* World.pay(yield* World.invoiceNow(id), "by hand");
      World.isWith(yield* World.invoiceNow(id), { status: "paid", hold: null });
    }),
  );

  test.effect("stays before the day on which the delay would cost anything, and within the days of the operator", () =>
    Effect.gen(function* () {
      const { customerId, id } = yield* charging;
      const refused = { rule: "charge_not_movable" };
      yield* Effect.forEach(["2025-02-14", "2025-02-18"], (day) =>
        Effect.gen(function* () {
          World.isWith(yield* Effect.flip(move(customerId, id, day)), refused);
        }),
      );
      const { id: stranger } = yield* World.addCustomer();
      World.isWith(yield* Effect.flip(move(stranger, id, "2025-02-16")), { _tag: "NotFound" });

      yield* World.setRules({ postponeDays: 1 });
      assert.strictEqual((yield* seen(customerId, id)).movable?.until, "2025-02-16");
      yield* World.setRules({ suspendAfter: null });
      assert.strictEqual((yield* seen(customerId, id)).movable?.until, "2025-02-22");
      yield* World.setRules({ postponeDays: null });
      World.isWith(yield* Effect.flip(move(customerId, id, "2025-02-16")), refused);
    }),
  );

  test.effect("is one that comes by itself", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* renewing();
      yield* World.liveThrough("2025-02-10");
      const [invoice] = yield* World.unpaid(customerId);
      const { id } = yield* known(Effect.succeed(invoice));
      World.isWith(yield* seen(customerId, id), { charge: null, movable: null });
    }),
  );
});
