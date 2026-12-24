import { assert, layer } from "@effect/vitest";
import { Array, Effect, Option } from "effect";

import { addDays, CalendarDate } from "#domain/CalendarDate";
import { isPostponable, needOf, type PostponableId, type ScheduleFilter } from "#domain/DailySchedule";
import * as Ahead from "#server/Ahead";
import * as DailySchedule from "#server/DailySchedule";
import { Database } from "#server/database/Database";
import * as Endings from "#server/Endings";
import { inquiry, known } from "#server/Operation";
import * as Provisioning from "#server/Provisioning";
import * as Upgrades from "#server/Upgrades";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const day = (text: string) => CalendarDate.make(text);

const rules = {
  terminateAfter: 6,
  lateFee: { after: 2, fee: { _tag: "Fixed", amount: 250 }, minimum: null },
} as const;

/** A service whose renewal is due on the 15th of February, and invoiced two weeks before. */
const renewed = Effect.fnUntraced(function* (name: string) {
  const { id: customerId } = yield* World.addCustomer(name);
  const service = yield* World.running(customerId, yield* World.addProduct({ prices: { monthly: 1000 } }));
  return { customerId, serviceId: service.id };
});

/** The same on the 10th of February, with an invoice that nobody has paid so far. */
const late = Effect.fnUntraced(function* (name: string) {
  yield* World.setRules(rules);
  const { customerId, serviceId } = yield* renewed(name);
  yield* World.liveThrough("2025-02-01");
  yield* World.liveThrough("2025-02-09");
  yield* World.setDay("2025-02-10");
  const [invoice] = yield* World.unpaid(customerId);
  return { customerId, serviceId, invoiceId: (yield* known(Effect.succeed(invoice))).id };
});

const planned = (filter: ScheduleFilter = {}) => inquiry(DailySchedule.list(filter));
const said = (filter: ScheduleFilter = {}) =>
  Effect.map(planned(filter), ({ entries }) =>
    Array.map(entries, ({ day: on, subject, task }) => `${on} ${task} ${subject.customer.name}`),
  );

const postpone = (id: PostponableId, until: string | null, note = "") =>
  DailySchedule.postpone({ what: [id], until: until === null ? null : day(until), note });

const refused = (id: PostponableId, until: string | null) =>
  Effect.map(postpone(id, until), (all) => Array.map(all, ({ rule }) => rule));

/** On which days the daily work has done something for which record. */
const done = Effect.gen(function* () {
  const { read } = yield* Database;
  const entries = yield* read.query.dailyEntries.findMany({ with: { run: { columns: { day: true } } } });
  return Array.map(entries, ({ customerId, domainId, invoiceId, orderId, run, serviceId, task }) => {
    const id = customerId ?? domainId ?? invoiceId ?? orderId ?? serviceId ?? "";
    return `${run.day} ${task}~${id}`;
  });
});

const liveFor = (from: string, days: number) =>
  Effect.forEach(
    Array.makeBy(days, (index) => addDays(day(from), index)),
    World.liveThrough,
    { discard: true },
  );

layer(World.layer, { buildPerTest: true })("The plan of the daily work", (test) => {
  test.effect("says what the work of the next days then does", () =>
    Effect.gen(function* () {
      yield* World.setRules(rules);
      const { serviceId } = yield* renewed("Late");
      const paying = yield* renewed("Paying");
      yield* World.addPayMethod(paying.customerId);
      yield* World.liveThrough("2025-01-31");
      assert.deepStrictEqual(yield* said(), ["2025-02-01 invoice Late", "2025-02-01 invoice Paying"]);
      const { entries: invoices } = yield* planned();
      World.isWith(invoices[0], { amount: World.dollars(1000), dueOn: "2025-02-15", invoice: null });
      assert.lengthOf(invoices[0]?.renews ?? [], 1);

      yield* World.liveThrough("2025-02-01");
      yield* World.liveThrough("2025-02-09");
      const { entries } = yield* planned({ days: 12 });
      assert.deepStrictEqual(
        Array.map(entries, ({ day: on, subject, task }) => `${on} ${task} ${subject.customer.name}`),
        ["2025-02-15 charge Paying", "2025-02-16 remind Late", "2025-02-17 late_fee Late", "2025-02-18 suspend Late"],
      );
      World.isWith(entries[1], { amount: World.dollars(1000), dueOn: "2025-02-15" });

      yield* liveFor("2025-02-10", 9);
      const did = yield* done;
      for (const { day: on, id } of entries) assert.include(did, `${on} ${id}`);
      World.isWith(yield* World.serviceNow(paying.serviceId), { status: "active", nextDue: "2025-03-15" });
      World.isWith(yield* World.serviceNow(serviceId), { status: "suspended" });
      // Only what is suspended can end after that.
      assert.include(yield* said(), "2025-02-21 terminate Late");
    }),
  );

  test.effect("says when a suspended service runs again, which nobody postpones there", () =>
    Effect.gen(function* () {
      const { customerId, serviceId } = yield* renewed("Ada");
      const suspension = World.suspending("Spam", { resumesOn: day("2025-01-20") });
      const admin = yield* Desk.addAdmin("Grace");
      yield* Provisioning.work({ customerId, id: serviceId }, suspension).pipe(Desk.asAdmin(admin));
      yield* World.work;
      World.isWith(yield* World.serviceNow(serviceId), { status: "suspended" });
      assert.deepStrictEqual(yield* said({ days: 4 }), []);
      const { entries } = yield* planned();
      World.isWith(entries[0], { id: `resume~${serviceId}`, day: "2025-01-20", task: "resume", invoice: null });
      assert.strictEqual(entries[0]?.subject.customer.id, customerId);
      assert.isNull(needOf("resume"));
      assert.isFalse(isPostponable(`resume~${serviceId}`));

      yield* World.liveThrough("2025-01-20");
      assert.include(yield* done, `2025-01-20 resume~${serviceId}`);
      World.isWith(yield* World.serviceNow(serviceId), { status: "active" });
      assert.notInclude(yield* said(), "2025-01-20 resume Ada");
    }),
  );

  test.effect("bills a service whose end is set up to that day, and says when it ends", () =>
    Effect.gen(function* () {
      const { customerId, serviceId } = yield* renewed("Ending");
      const ending = {
        endsOn: day("2025-03-01"),
        cause: "discontinued",
        reason: "",
        isRefunded: false,
        stopDomain: false,
        isMailed: true,
      } as const;
      yield* World.onAccount(customerId, Endings.decide(serviceId, ending));
      yield* World.liveThrough("2025-01-31");
      assert.deepStrictEqual(yield* said(), ["2025-02-01 invoice Ending"]);
      const { entries } = yield* planned();
      // Half of the month from the 15th of February on.
      World.isWith(entries[0], { amount: World.dollars(500), dueOn: "2025-02-15" });

      yield* World.liveThrough("2025-02-01");
      const [invoice] = yield* World.unpaid(customerId);
      World.isWith(invoice, { payable: 500 });
      assert.deepStrictEqual(yield* done, [`2025-02-01 invoice~${invoice?.id}`]);
      yield* World.setDay("2025-02-25");
      assert.include(yield* said(), "2025-03-01 end Ending");
    }),
  );

  test.effect("does not say what only follows if a charge fails, but does once one has", () =>
    Effect.gen(function* () {
      const { customerId } = yield* late("Ada");
      yield* World.addPayMethod(customerId);
      assert.deepStrictEqual(yield* said({ days: 14 }), ["2025-02-15 charge Ada"]);
      assert.deepStrictEqual(yield* said({ days: 14, task: "suspend" }), []);
    }),
  );

  test.effect("says what happens to a service on its day although the renewal will be paid by then", () =>
    Effect.gen(function* () {
      yield* World.setRules(rules);
      const { customerId, serviceId } = yield* renewed("Ada");
      const big = yield* World.addProduct({ prices: { monthly: 4000 }, package: "business" });
      const { productId } = yield* World.serviceNow(serviceId);
      assert(productId !== null);
      yield* World.makeExchangeable(productId, big);
      yield* World.addPayMethod(customerId);
      const change = {
        productId: big,
        cycle: "monthly" as const,
        quantity: 1,
        choices: [],
        starts: "renewal" as const,
      };
      yield* World.onAccount(customerId, Upgrades.decide(serviceId, change));
      yield* World.liveThrough("2025-02-01");
      yield* World.liveThrough("2025-02-09");
      yield* World.setDay("2025-02-10");
      assert.deepStrictEqual(yield* said({ days: 14 }), ["2025-02-15 change_plan Ada", "2025-02-15 charge Ada"]);
    }),
  );

  test.effect("tells some of it: for some days, a task, a group and what is looked for", () =>
    Effect.gen(function* () {
      const { customerId } = yield* late("Ada Lovelace");
      const [invoice] = yield* World.unpaid(customerId);
      const number = (yield* known(Effect.succeed(invoice))).number ?? "";
      assert.deepStrictEqual(yield* said({ days: 6 }), []);
      assert.deepStrictEqual(yield* said({ days: 14, task: "late_fee" }), ["2025-02-17 late_fee Ada Lovelace"]);
      assert.lengthOf(yield* said({ days: 14, search: "love ada" }), 3);
      assert.lengthOf(yield* said({ days: 14, search: number }), 2);
      assert.lengthOf(yield* said({ days: 14, search: "grace" }), 0);
      const group = yield* World.addGroup("Friends", {});
      assert.lengthOf(yield* said({ days: 14, groupId: group.id }), 0);
      const { entries } = yield* planned({ days: 14 });
      const [first, second] = entries;
      const { entries: rest } = yield* planned({
        days: 14,
        ...Option.match(Option.fromNullishOr(first), { onNone: () => ({}), onSome: ({ id }) => ({ before: id }) }),
      });
      assert.strictEqual(rest[0]?.id, second?.id);
    }),
  );

  test.effect("leaves alone until a day what staff put off", () =>
    Effect.gen(function* () {
      const { customerId, invoiceId, serviceId } = yield* late("Ada");
      assert.deepStrictEqual(yield* postpone(`remind~${invoiceId}`, "2025-02-19", "On holiday"), []);
      assert.deepStrictEqual(yield* postpone(`late_fee~${invoiceId}`, "2025-02-20"), []);
      assert.deepStrictEqual(yield* postpone(`suspend~${serviceId}`, "2025-02-22"), []);
      assert.deepStrictEqual(yield* said({ days: 14 }), [
        "2025-02-19 remind Ada",
        "2025-02-20 late_fee Ada",
        "2025-02-22 suspend Ada",
      ]);
      // The pages about the invoice say the same.
      const { reminders, steps } = yield* inquiry(
        Effect.gen(function* () {
          const ahead = yield* Ahead.of([invoiceId]);
          return { reminders: [...ahead], steps: yield* Ahead.stepsOf(invoiceId) };
        }),
      );
      assert.lengthOf(reminders, 1);
      World.isWith(reminders[0]?.[1].next ?? undefined, { on: "2025-02-19" });
      assert.deepStrictEqual(
        Array.map(steps, ({ on, step }) => `${on} ${step}`),
        ["2025-02-20 late_fee", "2025-02-22 suspension", "2025-02-22 termination"],
      );

      yield* liveFor("2025-02-11", 8);
      World.isWith(yield* World.invoiceNow(invoiceId), { remindersSent: 1, lateFeeAdded: false });
      yield* World.liveThrough("2025-02-19");
      World.isWith(yield* World.invoiceNow(invoiceId), { remindersSent: 3, lateFeeAdded: false });
      yield* World.liveThrough("2025-02-20");
      World.isWith(yield* World.invoiceNow(invoiceId), { lateFeeAdded: true });
      yield* World.liveThrough("2025-02-21");
      World.isWith(yield* World.serviceNow(serviceId), { status: "active" });
      yield* World.liveThrough("2025-02-22");
      World.isWith(yield* World.serviceNow(serviceId), { status: "suspended" });

      // Whose day has come is forgotten, and the log keeps why.
      const { read } = yield* Database;
      assert.lengthOf(yield* read.query.postponements.findMany(), 0);
      const logged = yield* read.query.activities.findMany({ where: { customerId } });
      const told = Array.filter(
        Array.map(logged, ({ activity }) => activity),
        ({ _tag }) => _tag === "TaskPostponed",
      );
      assert.lengthOf(told, 3);
      World.isWith(told[0], { task: "remind", until: "2025-02-19", note: "On holiday" });
    }),
  );

  test.effect("issues the invoices of a customer later, and ends a suspended service later", () =>
    Effect.gen(function* () {
      yield* World.setRules(rules);
      const { customerId, serviceId } = yield* renewed("Ada");
      yield* World.liveThrough("2025-01-31");
      assert.deepStrictEqual(yield* postpone(`invoice~${customerId}`, "2025-02-05"), []);
      assert.deepStrictEqual(yield* said(), ["2025-02-05 invoice Ada"]);
      yield* liveFor("2025-02-01", 4);
      assert.lengthOf(yield* World.unpaid(customerId), 0);
      yield* World.liveThrough("2025-02-05");
      assert.lengthOf(yield* World.unpaid(customerId), 1);

      yield* World.liveThrough("2025-02-18");
      World.isWith(yield* World.serviceNow(serviceId), { status: "suspended" });
      assert.deepStrictEqual(yield* postpone(`terminate~${serviceId}`, "2025-02-25"), []);
      assert.include(yield* said({ days: 14 }), "2025-02-25 terminate Ada");
      yield* World.liveThrough("2025-02-24");
      World.isWith(yield* World.serviceNow(serviceId), { status: "suspended" });
      yield* World.liveThrough("2025-02-25");
      World.isWith(yield* World.serviceNow(serviceId), { status: "terminated" });
    }),
  );

  test.effect("charges on the day to which staff move it", () =>
    Effect.gen(function* () {
      const { customerId, invoiceId } = yield* late("Ada");
      yield* World.addPayMethod(customerId);
      assert.deepStrictEqual(yield* postpone(`charge~${invoiceId}`, "2025-02-17"), []);
      assert.deepStrictEqual(yield* said({ days: 14 }), ["2025-02-17 charge Ada"]);
      yield* World.liveThrough("2025-02-15");
      yield* World.liveThrough("2025-02-16");
      World.isWith(yield* World.invoiceNow(invoiceId), { status: "unpaid" });
      yield* World.liveThrough("2025-02-17");
      World.isWith(yield* World.invoiceNow(invoiceId), { status: "paid" });
    }),
  );

  test.effect("leaves out the next reminder, charge and late fee", () =>
    Effect.gen(function* () {
      const { customerId, invoiceId } = yield* late("Ada");
      assert.deepStrictEqual(yield* postpone(`remind~${invoiceId}`, null), []);
      assert.deepStrictEqual(yield* postpone(`late_fee~${invoiceId}`, null), []);
      assert.deepStrictEqual(yield* said({ days: 14 }), ["2025-02-18 remind Ada", "2025-02-18 suspend Ada"]);
      yield* World.liveThrough("2025-02-17");
      World.isWith(yield* World.invoiceNow(invoiceId), { total: 1000 });

      yield* World.addPayMethod(customerId);
      yield* World.setRules({ ...rules, chargeAgain: { times: 2, every: 3 } });
      // There was nothing to charge on the 15th, so that this is done next.
      assert.deepStrictEqual(yield* said(), ["2025-02-17 charge Ada"]);
      assert.deepStrictEqual(yield* postpone(`charge~${invoiceId}`, null), []);
      assert.include(yield* said(), "2025-02-18 charge Ada");
    }),
  );

  test.effect("puts nothing off that cannot be, and the rest of it nevertheless", () =>
    Effect.gen(function* () {
      const { customerId, invoiceId, serviceId } = yield* late("Ada");
      assert.deepStrictEqual(yield* refused(`remind~${invoiceId}`, "2025-02-10"), ["day_not_ahead"]);
      assert.deepStrictEqual(yield* refused(`suspend~${serviceId}`, null), ["task_not_skippable"]);
      assert.deepStrictEqual(yield* refused(`give_up~${invoiceId}`, null), ["task_not_skippable"]);
      assert.deepStrictEqual(
        yield* DailySchedule.postpone({
          what: [`remind~${invoiceId}`, `suspend~${serviceId}`],
          until: null,
          note: "",
        }),
        [{ id: `suspend~${serviceId}`, rule: "task_not_skippable" }],
      );
      yield* World.pay({ customerId, id: invoiceId }, "transfer");
      assert.deepStrictEqual(yield* refused(`late_fee~${invoiceId}`, "2025-02-20"), ["invoice_not_unpaid"]);
      assert.deepStrictEqual(yield* said({ days: 14 }), []);
    }),
  );

  test.effect("asks for the rights that a change of the records needs", () =>
    Effect.gen(function* () {
      const { invoiceId, serviceId } = yield* late("Ada");
      assert.deepStrictEqual(
        yield* DailySchedule.needsOf({
          what: [`remind~${invoiceId}`, `charge~${invoiceId}`, `suspend~${serviceId}`],
        }),
        ["billing.change", "services.change"],
      );
    }),
  );
});
