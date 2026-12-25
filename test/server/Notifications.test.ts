import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, Option, pipe, Ref, Struct } from "effect";

import { EventArea, EventName, type HookInput, isOf, unconditional } from "#domain/Hooks";
import type { AdminId, HookId } from "#domain/Ids";
import { eventsOfNotice, noticeOfEvent, type Turn, usualEvents } from "#domain/Notifications";
import { StaffNotice } from "#domain/Vocabulary";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Failures from "#server/Failures";
import * as Hooks from "#server/hooks/Hooks";
import * as Notifications from "#server/hooks/Notifications";
import { audit, inquiry, known, operation } from "#server/Operation";
import * as Timeline from "#server/Timeline";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const addHook = (events: HookInput["events"], values: Partial<HookInput> = {}) =>
  operation(
    Hooks.add({
      name: "Accounting",
      enabled: true,
      events,
      conditions: unconditional,
      withContact: false,
      language: "en",
      destination: { _tag: "Program", url: "https://program.example/events" },
      ...values,
    }),
  );

const eventsOf = (id: HookId) => Effect.map(inquiry(Hooks.view(id)), Struct.get("events"));
const noticesOf = (id: AdminId) =>
  Effect.gen(function* () {
    const { read } = yield* Database;
    return (yield* known(read.query.admins.findFirst({ where: { id } }))).notices;
  });
const change = (...turns: ReadonlyArray<Turn>) => operation(Notifications.change({ turns }));
const seenBy = (id: AdminId) => inquiry(Notifications.view).pipe(Desk.asAdmin(id));

const away = { _tag: "Elsewhere", detail: "It is away." } as const;

layer(World.layer, { buildPerTest: true })("Who is told of what", (test) => {
  test.effect("says how often each event has happened within 30 days, to whoever may see it", () =>
    Effect.gen(function* () {
      const all = yield* Desk.addAdmin("Ada");
      const some = yield* Desk.addClerk("Grace", ["settings", "customers"]);
      yield* operation(audit({ _tag: "AccountCreated" }));
      yield* operation(
        Writer.use((writer) =>
          writer.update(tables.activities).set({ createdAt: DateTime.makeUnsafe("2000-01-01T00:00:00Z") }),
        ),
      );
      yield* operation(audit({ _tag: "AccountCreated" }));
      yield* operation(audit({ _tag: "AccountCreated" }));
      yield* operation(audit({ _tag: "DailyWorkOrdered", tasks: null }));
      const often = Effect.fnUntraced(function* (id: AdminId, event: EventName) {
        const { counts } = yield* seenBy(id);
        return Option.map(
          Array.findFirst(counts, (each) => each.event === event),
          Struct.get("count"),
        );
      });
      assert.deepStrictEqual(yield* often(all, "AccountCreated"), Option.some(2));
      assert.deepStrictEqual(yield* often(all, "DailyWorkOrdered"), Option.some(1));
      assert.deepStrictEqual(yield* often(some, "AccountCreated"), Option.some(2));
      assert.deepStrictEqual(yield* often(some, "DailyWorkOrdered"), Option.none());
    }),
  );

  test.effect("shows whoever asks first, and the others only to those who may see who works here", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada", [], { notices: { orders: "digest" } });
      const grace = yield* Desk.addClerk("Grace", ["settings", "support"]);
      const boss = yield* Desk.addClerk("Zoe", ["settings", "support", "admins.change"]);
      yield* Desk.addAdmin("Gone", [], { disabled: true });
      assert.deepStrictEqual((yield* seenBy(grace)).colleagues, [
        { id: grace, name: "Grace", notices: {}, seen: ["tickets", "servers"], mayChange: true },
      ]);
      assert.deepStrictEqual(Array.map((yield* seenBy(boss)).colleagues, Struct.pick(["id", "mayChange"])), [
        { id: boss, mayChange: true },
        // Nobody has a say about somebody who may do more.
        { id: ada, mayChange: false },
        { id: grace, mayChange: true },
      ]);
      const [own] = (yield* seenBy(ada)).colleagues;
      World.isWith(own, { id: ada, notices: { orders: "digest" }, seen: StaffNotice.literals });
    }),
  );

  test.effect("changes only what is named", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada", [], { notices: { orders: "digest", tickets: "now" } });
      const { id } = yield* addHook(["InvoicePaid", "OrderPlaced"]);
      yield* change(
        { _tag: "Hook", id, event: "AccountCreated", isTold: true },
        { _tag: "Hook", id, event: "InvoicePaid", isTold: false },
        { _tag: "Colleague", id: ada, notice: "tickets", way: null },
        { _tag: "Colleague", id: ada, notice: "failures", way: "now" },
      ).pipe(Desk.asAdmin(ada));
      assert.sameMembers([...(yield* eventsOf(id))], ["OrderPlaced", "AccountCreated"]);
      assert.deepStrictEqual(yield* noticesOf(ada), { orders: "digest", failures: "now" });

      // A hook that tells nothing any more waits until something is chosen again.
      yield* change(
        { _tag: "Hook", id, event: "OrderPlaced", isTold: false },
        {
          _tag: "Hook",
          id,
          event: "AccountCreated",
          isTold: false,
        },
      );
      assert.deepStrictEqual(yield* eventsOf(id), []);
    }),
  );

  test.effect("is changed as a whole or not at all, and by nobody for whom it is not to decide", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const grace = yield* Desk.addClerk("Grace", ["settings.change", "customers"]);
      const { id } = yield* addHook(["AccountCreated"]);
      const turn = { _tag: "Hook", id, event: "ProfileChanged", isTold: true } as const;
      const asGrace = (...turns: ReadonlyArray<Turn>) => Desk.answerOf(change(...turns).pipe(Desk.asAdmin(grace)));

      assert.strictEqual(
        yield* asGrace(turn, { _tag: "Colleague", id: ada, notice: "orders", way: "now" }),
        "permission_not_yours",
      );
      assert.deepStrictEqual(yield* eventsOf(id), ["AccountCreated"]);
      assert.deepStrictEqual(yield* noticesOf(ada), {});
      // Nor may she have something sent elsewhere that she does not see herself.
      assert.strictEqual(
        yield* asGrace({ _tag: "Hook", id, event: "InvoicePaid", isTold: true }),
        "permission_not_yours",
      );
      // Everybody says for themselves what they want mails about.
      assert.strictEqual(
        yield* asGrace(turn, { _tag: "Colleague", id: grace, notice: "customers", way: "now" }),
        "done",
      );
      assert.deepStrictEqual(yield* eventsOf(id), ["AccountCreated", "ProfileChanged"]);
      assert.deepStrictEqual(yield* noticesOf(grace), { customers: "now" });
    }),
  );

  test.effect("includes work that has failed, but not that nobody could be told of something", () =>
    Effect.gen(function* () {
      const { id } = yield* addHook(["JobFailed"]);
      const { id: customerId } = yield* World.addCustomer();
      yield* operation(Failures.record({ _tag: "TaxId", customerId, number: "DE1" }, "DE1", away));
      const [delivery] = (yield* inquiry(Hooks.deliveryList(id, {}))).entries;
      World.isWith(delivery?.event, { _tag: "JobFailed", task: "taxId", subject: "DE1" });
      assert.strictEqual(delivery?.customer?.id, customerId);

      const { told, trouble } = yield* World.Outside;
      yield* World.work;
      assert.lengthOf(yield* Ref.get(told), 1);
      yield* Ref.set(trouble, World.unreachable);
      yield* operation(Failures.record({ _tag: "TaxRates" }, "EU", away));
      const [second] = (yield* inquiry(Hooks.deliveryList(id, {}))).entries;
      assert(second !== undefined);
      yield* World.handle({ _tag: "Tell", deliveryId: second.id }, 8);
      // Otherwise that would be told in the same way, and fail again.
      assert.lengthOf((yield* inquiry(Hooks.deliveryList(id, {}))).entries, 2);
    }),
  );

  test.effect("leaves work that waits for somebody in the log once", () =>
    Effect.gen(function* () {
      yield* operation(Failures.record({ _tag: "TaxRates" }, "EU", away));
      const kinds = Effect.map(inquiry(Timeline.list({})), ({ entries }) =>
        pipe(
          entries,
          Array.map((entry) => (entry._tag === "Activity" ? entry.activity._tag : entry._tag)),
          Array.intersection(["Failure", "JobDismissed", "JobFailed"]),
        ),
      );
      assert.deepStrictEqual(yield* kinds, ["Failure"]);
      const [failure] = (yield* inquiry(Failures.list({}))).entries;
      assert(failure !== undefined);
      yield* operation(Failures.dismiss(failure.id));
      assert.deepStrictEqual(yield* kinds, ["JobDismissed", "JobFailed"]);
    }),
  );

  test.effect("has a place for every event, and one for every topic among the usual ones", () =>
    Effect.sync(() => {
      for (const event of EventName.literals) {
        assert.lengthOf(
          Array.filter(EventArea.literals, (area) => isOf(area, event)),
          1,
          event,
        );
      }
      for (const notice of StaffNotice.literals) {
        assert.isTrue(
          Array.some(eventsOfNotice[notice], (event) => Array.contains(usualEvents, event)),
          notice,
        );
        for (const event of eventsOfNotice[notice]) assert.deepStrictEqual(noticeOfEvent(event), Option.some(notice));
      }
    }),
  );
});
