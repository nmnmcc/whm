/** The end of services: on which day, what is billed until then, and what comes back of what is paid for longer. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Struct } from "effect";

import { CalendarDate } from "#domain/CalendarDate";
import { Rate } from "#domain/Rate";
import type { ServiceEnding } from "#domain/Services";
import { foreseen } from "#server/Consequences";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Endings from "#server/Endings";
import { inquiry, ofAccount, operation, withAccount } from "#server/Operation";
import * as Outlook from "#server/Outlook";
import * as OwnServices from "#server/OwnServices";
import * as Services from "#server/Services";
import * as Upgrades from "#server/Upgrades";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

type Running = Effect.Success<ReturnType<typeof World.running>>;

const ending = (day: string, terms: Partial<ServiceEnding> = {}): ServiceEnding => ({
  endsOn: CalendarDate.make(day),
  cause: "discontinued",
  reason: "",
  isRefunded: false,
  stopDomain: false,
  isMailed: true,
  ...terms,
});

const end = ({ customerId, id }: Pick<Running, "customerId" | "id">, day: string, terms?: Partial<ServiceEnding>) =>
  Desk.answerOf(World.onAccount(customerId, Endings.decide(id, ending(day, terms))));

const quotes = ({ customerId, id }: Pick<Running, "customerId" | "id">, on: string | null = null) =>
  Effect.map(
    World.onAccount(customerId, Endings.quotes(id, on === null ? null : CalendarDate.make(on))),
    ({ chosen, due, today }) =>
      `${due?.endsOn}: ${due?.refund.amount}, ${today.refund.amount} today, ${chosen?.refund.amount}`,
  );

/** What was invoiced for the time of a service: from when to when, for how much, and whether that still counts. */
const billed = ({ id }: Pick<Running, "id">) =>
  Database.use(({ read }) =>
    read.query.invoiceItems.findMany({
      where: { serviceId: id, kind: "service", standing: "billed", invoice: { status: { in: ["paid", "unpaid"] } } },
      columns: { amount: true, periodEnd: true, periodStart: true },
      orderBy: { id: "asc" },
    }),
  ).pipe(Effect.map(Array.map(({ amount, periodEnd, periodStart }) => `${periodStart} ${periodEnd} ${amount}`)));

/** A service that is paid until 15 February, for ten dollars a month. */
const monthly = Effect.gen(function* () {
  const { id } = yield* World.addCustomer();
  return yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 } }));
});

const statusOf = ({ id }: Pick<Running, "id">) => Effect.map(World.serviceNow(id), Struct.get("status"));

layer(World.layer, { buildPerTest: true })("The end of a service", (test) => {
  test.effect("comes on the day that staff have set, and the time until then is billed", () =>
    Effect.gen(function* () {
      const service = yield* monthly;
      assert.strictEqual(yield* end(service, "2025-03-01"), "done");
      yield* World.liveThrough("2025-02-01");
      assert.deepStrictEqual(yield* billed(service), ["2025-01-15 2025-02-15 1000", "2025-02-15 2025-03-01 500"]);
      const [invoice] = yield* World.unpaid(service.customerId);
      assert.isDefined(invoice);
      yield* World.pay(invoice, "February");
      yield* World.liveThrough("2025-02-28");
      assert.strictEqual(yield* statusOf(service), "active");
      yield* World.liveThrough("2025-03-01");
      World.isWith(yield* World.serviceNow(service.id), { status: "terminated", terminatedOn: "2025-03-01" });
      assert.deepStrictEqual(yield* World.unpaid(service.customerId), []);
    }),
  );

  test.effect("is told of when it is decided and when it has come, or not at all", () =>
    Effect.gen(function* () {
      const told = yield* monthly;
      yield* end(told, "2025-02-01", { reason: "The server is switched off" });
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("ServiceEnding"), 1);
      assert.strictEqual(yield* World.mailsOf("CancellationReceived"), 0);
      yield* World.liveThrough("2025-02-01");
      assert.strictEqual(yield* World.mailsOf("ServiceEnded"), 1);

      const wished = yield* monthly;
      yield* end(wished, "2025-03-01", { cause: "wish" });
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("CancellationReceived"), 1);

      const quiet = yield* monthly;
      yield* end(quiet, "2025-02-01", { cause: "wish", isMailed: false });
      yield* World.work;
      // Whoever wants it cancels. What ends for another reason is terminated.
      assert.strictEqual(yield* statusOf(quiet), "cancelled");
      assert.strictEqual(yield* World.mailsOf("CancellationReceived"), 1);
      assert.strictEqual(yield* World.mailsOf("ServiceEnded"), 1);
    }),
  );

  test.effect("can be moved and taken back until it comes", () =>
    Effect.gen(function* () {
      const service = yield* monthly;
      yield* end(service, "2025-02-05", { cause: "abuse", isRefunded: true });
      yield* end(service, "2025-02-10", { cause: "unpaid", reason: "Too late" });
      const { read } = yield* Database;
      const requests = yield* read.query.cancelRequests.findMany();
      assert.strictEqual(requests.length, 1);
      const { cancellation } = yield* inquiry(Services.staffView(service.id));
      assert.deepStrictEqual(cancellation, {
        endsOn: CalendarDate.make("2025-02-10"),
        cause: "unpaid",
        isMailed: true,
        isRefunded: false,
        reason: "Too late",
      });
      yield* World.liveThrough("2025-02-05");
      assert.strictEqual(yield* statusOf(service), "active");
      yield* World.onAccount(service.customerId, Endings.dismiss(service.id));
      yield* World.liveThrough("2025-02-11");
      assert.strictEqual(yield* statusOf(service), "active");
      // The period that was cut short is billed as a whole again.
      assert.deepStrictEqual(yield* billed(service), ["2025-01-15 2025-02-15 1000", "2025-02-15 2025-03-15 1000"]);
      const again = World.onAccount(service.customerId, Endings.dismiss(service.id));
      assert.strictEqual(yield* Desk.answerOf(again), "NotFound");
    }),
  );

  test.effect("is refused for a day that is over, and for what does not run any more", () =>
    Effect.gen(function* () {
      const service = yield* monthly;
      assert.strictEqual(yield* end(service, "2025-01-14"), "end_too_early");
      assert.strictEqual(yield* end(service, World.begin), "done");
      yield* World.work;
      assert.strictEqual(yield* statusOf(service), "terminated");
      assert.strictEqual(yield* end(service, "2025-02-01"), "service_not_active");
      assert.strictEqual(yield* Desk.answerOf(quotes(service)), "service_not_active");
    }),
  );

  test.effect("can be taken back by its customer only if they have asked for it", () =>
    Effect.gen(function* () {
      const service = yield* monthly;
      const { customerId, id } = service;
      const owner = yield* World.ownerOf(customerId);
      const taken = World.onAccount(customerId, Endings.dismiss(id)).pipe(
        Desk.as({ ...owner, contactId: null, ip: Desk.ip }),
        Desk.answerOf,
      );
      const switches = inquiry(ofAccount(customerId)(Outlook.view(World.contactOf(customerId, ["services"]), {}))).pipe(
        Effect.map(({ entries }) => Array.map(entries, Struct.get("isChangeable"))),
      );
      yield* end(service, "2025-03-01", { cause: "abuse" });
      assert.strictEqual(yield* taken, "end_decided");
      yield* end(service, "2025-02-15", { cause: "abuse" });
      assert.strictEqual(yield* taken, "end_decided");
      assert.deepStrictEqual(yield* switches, [false]);
      yield* end(service, "2025-02-15", { cause: "wish" });
      assert.deepStrictEqual(yield* switches, [true]);
      assert.strictEqual(yield* taken, "done");
    }),
  );

  test.effect("shows customers the day and what staff say to them, and not why it was decided", () =>
    Effect.gen(function* () {
      const service = yield* monthly;
      yield* end(service, "2025-02-01", { cause: "abuse", reason: "Mass mails" });
      const seen = yield* World.onAccount(
        service.customerId,
        OwnServices.view(World.contactOf(service.customerId, ["services"]), service.id),
      );
      const [said] = Array.fromNullishOr(seen.cancellation);
      assert.isDefined(said);
      assert.deepStrictEqual(Struct.omit(said, ["askedAt"]), {
        endsOn: CalendarDate.make("2025-02-01"),
        isOwn: false,
        reason: "Mass mails",
      });
    }),
  );
});

layer(World.layer, { buildPerTest: true })("What is paid for the time after the end of a service", (test) => {
  test.effect("becomes credit when the end comes, if staff want that", () =>
    Effect.gen(function* () {
      const service = yield* monthly;
      assert.strictEqual(yield* quotes(service, "2025-01-25"), "2025-02-15: 0, 1000 today, 677");
      yield* end(service, "2025-01-25", { isRefunded: true });
      assert.strictEqual(yield* World.creditOf(service.customerId), 0);
      yield* World.liveThrough("2025-01-25");
      assert.strictEqual(yield* statusOf(service), "terminated");
      assert.strictEqual(yield* World.creditOf(service.customerId), 677);
      assert.strictEqual(yield* World.mailsOf("CreditNoteIssued"), 1);
      yield* World.liveThrough("2025-01-26");
      assert.strictEqual(yield* World.creditOf(service.customerId), 677);
    }),
  );

  test.effect("is lost if they do not", () =>
    Effect.gen(function* () {
      const service = yield* monthly;
      yield* end(service, "2025-01-25");
      yield* World.liveThrough("2025-01-25");
      assert.strictEqual(yield* statusOf(service), "terminated");
      assert.strictEqual(yield* World.creditOf(service.customerId), 0);
    }),
  );

  test.effect("comes back with its taxes, and with that of the add-ons", () =>
    Effect.gen(function* () {
      yield* World.setRules({ taxes: true });
      yield* operation(
        Writer.use((writer) =>
          writer.insert(tables.taxRules).values({ name: { en: "VAT" }, level: 1, rate: Rate.make(10_000) }),
        ),
      );
      const { id } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const backups = yield* World.addAddon(plan, 300, 0);
      const service = yield* World.running(id, plan, {
        products: [{ ...World.cartProduct(plan), addons: [{ productId: backups, quantity: 1 }] }],
      });
      // 21 of 31 days: 6.77 and 2.03, and a tenth of both.
      assert.strictEqual(yield* quotes(service, "2025-01-25"), "2025-02-15: 0, 1430 today, 968");
      yield* end(service, "2025-01-25", { isRefunded: true });
      yield* World.liveThrough("2025-01-25");
      assert.strictEqual(yield* World.creditOf(id), 968);
    }),
  );

  test.effect("is never more than that time costs now", () =>
    Effect.gen(function* () {
      yield* World.setRules({ creditDowngrades: true });
      const { id } = yield* World.addCustomer();
      const large = yield* World.addProduct({ prices: { monthly: 3000 } });
      const small = yield* World.addProduct({ prices: { monthly: 1000 } });
      yield* World.makeExchangeable(large, small);
      const service = yield* World.running(id, large);
      yield* World.setDay("2025-01-25");
      const { choices, cycle, quantity } = yield* World.serviceNow(service.id);
      yield* World.onAccount(id, Upgrades.order(service.id, { productId: small, choices, cycle, quantity }));
      yield* World.work;
      assert.strictEqual(yield* World.creditOf(id), 1355);
      yield* end(service, "2025-01-25", { isRefunded: true });
      yield* World.work;
      assert.strictEqual(yield* World.creditOf(id), 1355 + 677);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("What comes of an end", (test) => {
  test.effect("is known before it is decided, and nothing is done", () =>
    Effect.gen(function* () {
      const service = yield* monthly;
      const { customerId } = service;
      yield* World.liveThrough("2025-02-01");
      const [invoice] = yield* World.unpaid(customerId);
      assert.isDefined(invoice);
      const { id, number } = invoice;
      const foresee = (day: string) =>
        foreseen([customerId], withAccount(customerId)(Endings.decide(service.id, ending(day))));
      const relief = { _tag: "Relief", invoice: { id, number, status: "unpaid" } } as const;
      const [whole, mails, suspension] = yield* foresee("2025-02-15");
      assert.deepStrictEqual(whole, { ...relief, by: World.dollars(1000), isWhole: true });
      // The credit note, and the end itself.
      assert.deepStrictEqual(mails, { _tag: "Mails", count: 2 });
      World.isWith(suspension ?? {}, { _tag: "Suspension", from: "2025-02-18", to: null });
      assert.isUndefined(yield* Endings.openOf(service.id));
      World.isWith(yield* World.invoiceNow(id), { status: "unpaid", payable: 1000 });
    }),
  );

  test.effect("is only a part of an invoice that is for something else too", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const service = yield* World.running(id, plan);
      yield* World.running(id, plan);
      yield* World.liveThrough("2025-02-01");
      const [relief] = yield* foreseen([id], withAccount(id)(Endings.decide(service.id, ending("2025-02-15"))));
      World.isWith(relief ?? {}, { _tag: "Relief", by: World.dollars(1000), isWhole: false });
    }),
  );

  test.effect("is one credit note for a service with its add-on", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const productId = yield* World.addAddon(plan, 200, 0);
      const service = yield* World.running(id, plan, {
        products: [{ ...World.cartProduct(plan), addons: [{ productId, quantity: 1 }] }],
      });
      yield* World.liveThrough("2025-02-01");
      const { read } = yield* Database;
      const notes = Effect.map(read.query.corrections.findMany(), Array.length);
      assert.strictEqual(yield* notes, 0);
      assert.strictEqual(yield* end(service, "2025-02-15"), "done");
      assert.strictEqual(yield* notes, 1);
      assert.deepStrictEqual(yield* World.unpaid(id), []);
    }),
  );
});
