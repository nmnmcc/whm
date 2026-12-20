import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, Option, Ref, Struct } from "effect";
import { SqlClient } from "effect/sql";

import { CalendarDate } from "#domain/CalendarDate";
import type { DailyEntry } from "#domain/DailyWork";
import * as Accounts from "#server/Accounts";
import * as Daily from "#server/Daily";
import * as DailyHistory from "#server/DailyHistory";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { inquiry, ofAccount, operation } from "#server/Operation";
import * as Services from "#server/Services";
import * as Support from "#server/Support";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const days = Effect.map(inquiry(DailyHistory.days({})), Struct.get("entries"));
const dayOf = (day: string) => inquiry(DailyHistory.day(CalendarDate.make(day), {}));
const told = (entries: ReadonlyArray<DailyEntry>) =>
  Array.map(Array.reverse(entries), ({ subject, task, trouble }) => [task, subject?._tag, trouble?._tag]);

const lastMail = World.Outside.use(({ mails }) =>
  Effect.map(Ref.get(mails), (all) => Option.getOrUndefined(Array.last(all))),
);

layer(World.layer, { buildPerTest: true })("The history of the daily work", (test) => {
  test.effect("has what was done for whom, with what has become of it", () =>
    Effect.gen(function* () {
      yield* World.setRules({ suspendAfter: 5, closeTicketsAfter: 48 });
      const { id } = yield* World.addCustomer("Kim Lee");
      const service = yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 } }));
      const departmentId = yield* Desk.addDepartment("Help");
      const { number } = yield* World.onAccount(
        id,
        Support.open({ departmentId, subject: "Hello", priority: "low", message: "Hello.", serviceId: null }, []),
      );
      yield* operation(Writer.use((writer) => writer.update(tables.tickets).set({ status: "answered" })));

      yield* World.liveThrough("2025-02-10");
      const { entries, summary } = yield* dayOf("2025-02-10");
      assert.deepStrictEqual(told(entries.entries), [
        ["invoice", "Invoice", undefined],
        ["close", "Ticket", undefined],
      ]);
      const [ticket, invoice] = Array.map(entries.entries, Struct.get("subject"));
      assert(ticket?._tag === "Ticket" && invoice?._tag === "Invoice");
      World.isWith(ticket, { number, status: "closed" });
      assert.strictEqual(invoice.customer.name, "Kim Lee");
      assert.deepStrictEqual(summary.counts, [
        { task: "invoice", done: 1, failed: 0 },
        { task: "close", done: 1, failed: 0 },
      ]);

      // What is done again on the same day is the same day.
      yield* World.liveThrough("2025-02-10");
      assert.lengthOf((yield* dayOf("2025-02-10")).entries.entries, 2);

      yield* World.liveThrough("2025-02-20");
      const [suspension] = (yield* inquiry(DailyHistory.day(CalendarDate.make("2025-02-20"), { task: "suspend" })))
        .entries.entries;
      assert(suspension?.subject?._tag === "Service");
      World.isWith(suspension.subject, { status: "suspended" });
      assert.strictEqual(suspension.subject.service.id, service.id);
      assert.deepStrictEqual(Array.map(yield* days, Struct.get("day")), ["2025-02-20", "2025-02-10"]);
    }),
  );

  test.effect("says why something was not done, until it is", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 } }));
      const sql = yield* SqlClient.SqlClient;
      yield* sql`alter table invoices add constraint full_up check (issued_on < '2025-02-10')`;
      yield* World.setDay("2025-02-10");
      assert.strictEqual(yield* Daily.run, 1);
      assert.deepStrictEqual(told((yield* dayOf("2025-02-10")).entries.entries), [["invoice", "Customer", "Fault"]]);
      const failed = DailyHistory.day(CalendarDate.make("2025-02-10"), { only: "failed" });
      assert.lengthOf((yield* inquiry(failed)).entries.entries, 1);

      yield* sql`alter table invoices drop constraint full_up`;
      yield* World.liveThrough("2025-02-10");
      assert.deepStrictEqual(told((yield* dayOf("2025-02-10")).entries.entries), [["invoice", "Invoice", undefined]]);
      assert.isEmpty((yield* inquiry(failed)).entries.entries);
    }),
  );

  test.effect("notices that the work has not been done", () =>
    Effect.gen(function* () {
      const state = inquiry(DailyHistory.state);
      yield* Desk.addAdmin("Ada", [], { createdAt: DateTime.makeUnsafe("2025-01-15T08:00:00Z") });
      yield* World.setRules({ dailyHour: 3 });
      World.isWith(yield* state, { endedAt: null, isLate: false });
      yield* World.setDay("2025-02-10");
      World.isWith(yield* state, { endedAt: null, isLate: true });
      yield* World.liveThrough("2025-02-10");
      assert.isFalse((yield* state).isLate);
      yield* World.setDay("2025-02-11");
      assert.isTrue((yield* state).isLate);
    }),
  );

  test.effect("goes to the staff once a day, as do the wishes of customers", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const service = yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 } }));
      yield* World.liveThrough("2025-02-10");
      yield* World.liveThrough("2025-02-10");
      assert.strictEqual(yield* World.mailsOf("StaffSummary"), 1);

      const asCustomer = Desk.as({ _tag: "Customer", id, contactId: null, ip: Desk.ip });
      const { address, company, language, marketing, name, phone, taxId, timeZone } = yield* inquiry(
        ofAccount(id)(Accounts.view),
      );
      const profile = { address, company, language, marketing, name, phone, taxId, timeZone };
      yield* World.onAccount(id, Accounts.changeProfile(profile)).pipe(asCustomer);
      assert.strictEqual(yield* World.mailsOf("StaffProfile"), 0);
      yield* World.onAccount(id, Accounts.changeProfile({ ...profile, name: "Ada King" })).pipe(asCustomer);
      yield* World.work;
      assert.deepStrictEqual(yield* lastMail, { _tag: "StaffProfile", customerId: id, changed: ["name"] });

      const cancel = Services.requestCancellation(service.id, { kind: "end_of_period", reason: "Moving" });
      yield* World.onAccount(id, cancel).pipe(asCustomer);
      yield* World.work;
      assert.deepStrictEqual(yield* lastMail, { _tag: "StaffCancellation", serviceId: service.id });
    }),
  );
});
