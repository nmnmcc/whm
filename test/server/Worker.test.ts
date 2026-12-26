import { assert, layer } from "@effect/vitest";
import { Array, Effect, Exit, Layer, Logger, Redacted, Ref } from "effect";
import { TestClock } from "effect/testing";

import * as Amount from "#domain/Amount";
import { type FailureId, MailId } from "#domain/Ids";
import type { Job } from "#domain/Job";
import { computer } from "#plugin/Testing";
import * as Billing from "#server/Billing";
import { Database } from "#server/database/Database";
import * as Failures from "#server/Failures";
import { Unsettled } from "#server/Jobs";
import { ModuleError } from "#server/modules/ModuleError";
import { inquiry, operation } from "#server/Operation";
import * as Payments from "#server/Payments";
import * as Plugins from "#server/Plugins";
import { Postman } from "#server/Postman";
import * as Provisioning from "#server/Provisioning";
import * as Worker from "#server/Worker";

import * as World from "../support/world.ts";

const failureOf = (id: FailureId) => inquiry(Failures.view(id));
const failures = World.failures;

/** A paid order whose service is not set up yet. */
const paid = Effect.gen(function* () {
  const { id: customerId } = yield* World.addCustomer();
  const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
  const { invoice, order } = yield* World.order(customerId, { products: [World.cartProduct(plan)] });
  yield* World.pay(invoice, "payment");
  const { read } = yield* Database;
  const service = yield* read.query.services.findFirst({ where: { orderId: order.id } });
  assert(service !== undefined);
  return { customerId, invoice, service, job: { _tag: "Provision", serviceId: service.id, work: "create" } } as const;
});

layer(World.layer, { buildPerTest: true })("Jobs", (test) => {
  test.effect("are tried again when another system does not answer, and given up in the end", () =>
    Effect.gen(function* () {
      const { trouble } = yield* World.Outside;
      const { job, service } = yield* paid;
      yield* Ref.set(trouble, World.unreachable);
      assert.isTrue(Exit.isFailure(yield* Effect.exit(World.handle(job, 1))));
      assert.lengthOf(yield* failures, 0);
      assert.isTrue(Exit.isSuccess(yield* Effect.exit(World.handle(job, 8))));
      World.isWith(yield* World.serviceNow(service.id), { status: "pending" });
      const [failure, ...more] = yield* failures;
      assert(failure !== undefined);
      assert.lengthOf(more, 0);
      World.isWith(failure, { job, trouble: { _tag: "Elsewhere", detail: "No answer." } });
      assert.include(failure.subject, "example.com");

      yield* Ref.set(trouble, undefined);
      yield* operation(Failures.retry(failure.id));
      assert.lengthOf(yield* failures, 0);
      yield* World.work;
      World.isWith(yield* World.serviceNow(service.id), { status: "active" });
      assert.strictEqual(yield* World.mailsOf("StaffFailure"), 1);
    }),
  );

  test.effect("tell staff of each time that they were tried, also after they were done again", () =>
    Effect.gen(function* () {
      const { trouble } = yield* World.Outside;
      const { read } = yield* Database;
      const { customerId, job, service } = yield* paid;
      const known = read.query.attempts.findMany();
      // The mails to staff do not get away either.
      const retried = read.query.attempts.findFirst({ where: { jobId: { like: "again:%" } } });
      const turn = (id: string, attempt: number) => Effect.exit(Worker.handle(job, { id, attempt, occasion: null }));
      yield* Ref.set(trouble, World.unreachable);
      yield* turn("setup", 1);
      yield* turn("setup", 2);
      const [noted] = yield* known;
      World.isWith(noted, { jobId: "setup", names: [service.id] });
      assert.lengthOf(noted?.made ?? [], 2);

      yield* turn("setup", 8);
      assert.deepStrictEqual(yield* known, []);
      const [failure] = yield* failures;
      assert(failure !== undefined);
      const view = yield* failureOf(failure.id);
      assert.lengthOf(view.attempts, 3);
      for (const { took, trouble: why } of view.attempts) {
        assert.isNumber(took);
        assert.deepStrictEqual(why, { _tag: "Elsewhere", detail: "No answer." });
      }
      World.isWith(view, { task: "create", domain: "example.com", amount: null });
      assert.strictEqual(view.customer?.id, customerId);
      assert.isNotNull(view.order);
      World.isWith(view.call ?? undefined, { action: "create", failed: true });

      yield* operation(Failures.retry(failure.id));
      yield* World.work;
      const again = yield* retried;
      assert.lengthOf(again?.made ?? [], 4);
      yield* turn(again?.jobId ?? "", 8);
      const [last] = yield* failures;
      assert(last !== undefined);
      assert.lengthOf((yield* failureOf(last.id)).attempts, 5);

      // Once it is done, nobody has to know how long that took.
      yield* operation(Failures.retry(last.id));
      yield* Ref.set(trouble, undefined);
      yield* World.work;
      World.isWith(yield* World.serviceNow(service.id), { status: "active" });
      assert.isUndefined(yield* retried);
    }),
  );

  test.effect("are given up at once when another system refuses", () =>
    Effect.gen(function* () {
      const { trouble } = yield* World.Outside;
      const { job } = yield* paid;
      yield* Ref.set(trouble, new ModuleError({ reason: "Refused", detail: "The name is taken." }));
      yield* World.handle(job, 1);
      const [failure] = yield* failures;
      assert(failure !== undefined);
      yield* operation(Failures.dismiss(failure.id));
      World.isWith(yield* Effect.flip(operation(Failures.dismiss(failure.id))), { _tag: "NotFound" });
    }),
  );

  test.effect("at which wsctl fails leave the cause in the log, and no word of it where staff read", () =>
    Effect.gen(function* () {
      const { ownerId: id } = yield* World.addCustomer();
      const job: Job = {
        _tag: "Mail",
        id: MailId.make("01948a3e-0000-7000-8000-000000000002"),
        recipient: { _tag: "Person", person: { _tag: "User", id } },
        message: {
          _tag: "ResetPassword",
          link: Redacted.make("https://my.example/reset/one-time-secret"),
          until: World.soon,
          from: null,
        },
      };
      const lines = Array.empty<string>();
      const logger = Logger.map(Logger.formatLogFmt, (line) => lines.push(line));
      const broken = Postman.of({
        deliver: ({ message }) => Effect.die(new Error("A broken pipe", { cause: message })),
      });
      const loggers = yield* Layer.build(Logger.layer([logger]));
      const run = (attempt: number) =>
        World.handle(job, attempt).pipe(Effect.provideService(Postman, broken), Effect.provideContext(loggers));
      assert.instanceOf(yield* Effect.flip(run(1)), Unsettled);
      yield* run(8);
      const [failure] = yield* failures;
      assert(failure !== undefined);
      assert.deepStrictEqual(failure.trouble, { _tag: "Fault" });
      const [again = "", givenUp = "", ...more] = lines;
      assert.isEmpty(more);
      assert.include(again, "A broken pipe");
      assert.include(givenUp, "A broken pipe");
      assert.include(givenUp, `failure=${failure.id}`);
      assert.notInclude(Array.join(lines, "\n"), "one-time-secret");
    }),
  );

  test.effect("are done once, however often they are run", () =>
    Effect.gen(function* () {
      const { calls } = yield* World.Outside;
      const { job } = yield* paid;
      yield* World.handle(job, 1);
      yield* World.handle(job, 1);
      assert.deepStrictEqual(yield* Ref.get(calls), ["create example.com"]);
      assert.lengthOf(yield* failures, 0);
    }),
  );

  test.effect("do not work on the same service at the same time", () =>
    Effect.gen(function* () {
      const { calls } = yield* World.Outside;
      const { job, service } = yield* paid;
      const exits = yield* Effect.all(Array.replicate(Effect.exit(World.handle(job, 1)), 6), {
        concurrency: "unbounded",
      });
      assert.isTrue(Array.some(exits, Exit.isSuccess));
      assert.deepStrictEqual(yield* Ref.get(calls), ["create example.com"]);
      World.isWith(yield* World.serviceNow(service.id), { status: "active" });
    }),
  );

  test.effect("that a process left behind can be done by another one later", () =>
    Effect.gen(function* () {
      const { calls } = yield* World.Outside;
      const { customerId, service } = yield* paid;
      yield* World.work;
      yield* World.leaveLease(`service:${service.id}`, 1);
      const suspend = Provisioning.suspend({ customerId, id: service.id }, { _tag: "Staff", note: "Spam" });
      World.isWith(yield* Effect.flip(suspend), { _tag: "Refused", rule: "action_in_progress" });
      yield* World.leaveLease(`service:${service.id}`, 21);
      yield* suspend;
      assert.include(yield* Ref.get(calls), "suspend example.com");
    }),
  );
});

/** An invoice that was paid through a processor. */
const paidByCard = Effect.gen(function* () {
  const { id: customerId } = yield* World.addCustomer();
  const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
  const { invoice } = yield* World.order(customerId, { products: [World.cartProduct(plan)] });
  yield* Payments.returned({ id: invoice.id }, "stripe", { session: "session-1" });
  return { customerId, invoice };
});

layer(World.layer, { buildPerTest: true })("Payment processors", (test) => {
  test.effect("pay an invoice once, whoever tells it first", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { invoice } = yield* World.order(customerId, { products: [World.cartProduct(plan)] });
      const subject = { customerId, id: invoice.id };
      World.isWith(yield* Payments.checkout(subject, "stripe", computer), { _tag: "Redirect" });
      const back = Payments.returned({ id: invoice.id }, "stripe", { session: "session-1" });
      yield* Effect.all([back, back, back], { concurrency: "unbounded" });
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "paid", paid: 1000 });
      assert.strictEqual(yield* World.creditOf(customerId), 0);
      World.isWith(yield* Effect.flip(Payments.checkout(subject, "stripe", computer)), { rule: "invoice_not_unpaid" });
      World.isWith(yield* Effect.flip(Payments.checkout(subject, "paypal", computer)), { rule: "gateway_disabled" });
    }),
  );

  test.effect("pay back no more than they got", () =>
    Effect.gen(function* () {
      const { calls } = yield* World.Outside;
      const { invoice } = yield* paidByCard;
      const { read } = yield* Database;
      const payment = yield* read.query.transactions.findFirst({ where: { allocations: { invoiceId: invoice.id } } });
      assert(payment !== undefined);
      const refund = (amount: number) =>
        Payments.refund(payment.id, {
          amount: Amount.Positive.make(amount),
          way: { _tag: "Gateway" },
          reason: "",
          notify: false,
        });
      assert.isTrue((yield* refund(400)).isBooked);
      World.isWith(yield* Effect.flip(refund(700)), { _tag: "Refused", rule: "transactions_refund_limit" });
      const before = (yield* Ref.get(calls)).length;
      assert.isTrue((yield* refund(600)).isBooked);
      assert.strictEqual((yield* Ref.get(calls)).length, before + 1);
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "refunded" });
    }),
  );

  test.effect("that are switched off finish what has begun, and begin nothing", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { invoice } = yield* World.order(customerId, { products: [World.cartProduct(plan)] });
      const { invoice: next } = yield* World.order(customerId, { products: [World.cartProduct(plan)] });
      yield* Payments.checkout({ customerId, id: invoice.id }, "stripe", computer);
      yield* Payments.saveGateway({
        name: "stripe",
        enabled: false,
        settings: { keepMethods: true, publishableKey: "" },
      });
      const begin = Payments.checkout({ customerId, id: next.id }, "stripe", computer);
      World.isWith(yield* Effect.flip(begin), { rule: "gateway_disabled" });
      yield* Payments.returned({ id: invoice.id }, "stripe", { session: "session-1" });
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "paid" });
      const { read } = yield* Database;
      const payment = yield* read.query.transactions.findFirst({ where: { allocations: { invoiceId: invoice.id } } });
      assert(payment !== undefined);
      const amount = Amount.Positive.make(1000);
      const back = yield* Payments.refund(payment.id, { amount, way: { _tag: "Gateway" }, reason: "", notify: false });
      assert.isTrue(back.isBooked);
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "refunded" });
    }),
  );

  test.effect("whose plugin is switched off are offered nowhere, and finish what has begun", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { invoice } = yield* World.order(customerId, { products: [World.cartProduct(plan)] });
      const subject = { customerId, id: invoice.id };
      yield* Payments.checkout(subject, "stripe", computer);
      yield* Plugins.switchTo("stripe", false);
      const { ways } = yield* World.onAccount(customerId, Billing.view(invoice.id));
      assert.deepStrictEqual(ways?.gateways, []);
      World.isWith(yield* Effect.flip(Payments.checkout(subject, "stripe", computer)), { rule: "gateway_disabled" });
      yield* Payments.returned({ id: invoice.id }, "stripe", { session: "session-1" });
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "paid" });
    }),
  );

  test.effect("that decline a card leave the invoice unpaid and tell the customer", () =>
    Effect.gen(function* () {
      const { trouble } = yield* World.Outside;
      const { id: customerId } = yield* World.addCustomer();
      yield* World.addPayMethod(customerId);
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { invoice } = yield* World.order(customerId, { products: [World.cartProduct(plan)] });
      yield* Ref.set(trouble, new ModuleError({ reason: "Refused", detail: "Declined." }));
      yield* World.handle({ _tag: "Charge", invoiceId: invoice.id, declined: [] }, 1);
      yield* Ref.set(trouble, undefined);
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("PaymentFailed"), 1);
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "unpaid" });
      assert.lengthOf(yield* failures, 0);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("What is done by time", (test) => {
  test.effect("is left until wsctl is set up, as only then is it known when a day begins", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(Date.parse("2025-03-29T12:00:00Z"));
      yield* Layer.build(Worker.layer);
      yield* TestClock.withLive(Effect.sleep("2 seconds"));
      const { read } = yield* Database;
      assert.lengthOf(yield* read.query.dailyRuns.findMany(), 0);
    }),
  );
});
