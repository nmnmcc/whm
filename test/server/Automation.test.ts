import { assert, layer } from "@effect/vitest";
import { Array, Effect, Struct } from "effect";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";

import { noAction, type TicketPlanInput, type TicketRuleInput } from "#domain/Automation";
import type { AdminId, TicketId } from "#domain/Ids";
import * as Automation from "#server/Automation";
import * as Filing from "#server/Filing";
import { inquiry, operation } from "#server/Operation";
import * as Support from "#server/Support";
import * as TicketStatuses from "#server/TicketStatuses";

import {
  addAdmin,
  addDepartment,
  addStatus,
  answer,
  answerOf,
  as,
  asAdmin,
  ip,
  open,
  openAsGuest,
  question,
  reply,
  staffView,
  status,
  telling,
} from "../support/desk.ts";
import * as Post from "../support/mail.ts";
import * as World from "../support/world.ts";

/** An office with one department and one person. */
const office = Effect.gen(function* () {
  const { id } = yield* World.addCustomer();
  return { id, desk: yield* addDepartment("Desk"), admin: yield* addAdmin("Grace") };
});

const ruleWith = ({
  does,
  name = "Left alone",
  tells,
  when,
}: {
  readonly name?: string;
  readonly when?: Partial<TicketRuleInput["when"]>;
  readonly does?: Partial<TicketRuleInput["does"]>;
  readonly tells?: Partial<TicketRuleInput["tells"]>;
}): TicketRuleInput => ({
  name,
  when: { departmentIds: [], statuses: [], priorities: [], silentMinutes: 60, ...when },
  does: { ...noAction, ...does },
  tells: { adminIds: [], department: false, ...tells },
});

/** Adds a rule before anything else happens, as it is only about the tickets that come after it. */
const addRule = (rule: Parameters<typeof ruleWith>[0]) =>
  operation(Automation.addRule(ruleWith(rule))).pipe(Effect.tap(TestClock.adjust("1 minute")));

const plan = (admin: AdminId, ticket: TicketId, { does, ...values }: Partial<TicketPlanInput>) =>
  operation(
    Automation.plan(ticket, {
      due: { _tag: "After", hours: 2 },
      limit: "always",
      ...values,
      does: { ...noAction, ...does },
    }),
  ).pipe(asAdmin(admin));

const statesOf = (admin: AdminId, ticket: TicketId) =>
  Effect.map(staffView(admin, ticket), ({ plans }) => Array.map(plans, Struct.get("state")));

const runsOf = (admin: AdminId, ticket: TicketId) =>
  Effect.map(staffView(admin, ticket), ({ events }) =>
    Array.flatMap(events, ({ activity }) => (activity._tag === "TicketRuled" ? [activity.rule] : [])),
  );

layer(Post.layer, { buildPerTest: true })("Automation", (test) => {
  test.effect("follows a rule once, until somebody writes again", () =>
    Effect.gen(function* () {
      const { admin, desk, id } = yield* office;
      const before = yield* open(id, desk);
      yield* TestClock.adjust("1 minute");
      const boss = yield* addAdmin("Edsger");
      yield* addRule({
        when: { statuses: ["open", "customer_reply"] },
        does: {
          priority: "high",
          assigneeId: admin,
          note: "Nobody **cares**.",
          answer: "Dear {{name}}, we are at it.",
        },
        tells: { adminIds: [boss], department: true },
      });
      const { id: ticket, number } = yield* open(id, desk);
      yield* TestClock.adjust("59 minutes");
      assert.deepStrictEqual(yield* telling(Automation.run), []);
      yield* TestClock.adjust("1 minute");
      assert.sameMembers(yield* telling(Automation.run), ["StaffTicketRule to Staff", "TicketReplied to Customer"]);
      const seen = yield* staffView(admin, ticket);
      World.isWith(seen, { priority: "high", assignee: { id: admin, name: "Grace" } });
      assert.strictEqual(seen.status.id, "answered");
      assert.deepStrictEqual(
        Array.map(Array.drop(seen.replies, 1), Struct.pick(["author", "internal", "message", "name"])),
        [
          { author: "staff", internal: true, message: "Nobody **cares**.", name: null },
          { author: "staff", internal: false, message: "Dear Ada Lovelace, we are at it.", name: null },
        ],
      );
      assert.deepStrictEqual(yield* runsOf(admin, ticket), ["Left alone"]);

      // What the rule itself has written is nobody's answer, and changes by staff are none either.
      yield* TestClock.adjust("1 day");
      const { assignee, service, status: state, ...rest } = seen;
      yield* operation(
        Filing.edit(ticket, {
          ...Struct.pick(rest, ["subject", "departmentId", "priority", "pinned", "tags", "closedBy", "copies"]),
          status: "open",
          assigneeId: assignee?.id ?? null,
          serviceId: service?.id ?? null,
        }),
      ).pipe(asAdmin(admin));
      assert.strictEqual(state.id, "answered");
      yield* Automation.run;
      assert.lengthOf(yield* runsOf(admin, ticket), 1);

      yield* reply(id, number);
      yield* TestClock.adjust("1 hour");
      yield* Automation.run;
      assert.lengthOf(yield* runsOf(admin, ticket), 2);
      // The rule came later than this one.
      assert.isEmpty(yield* runsOf(admin, before.id));
    }),
  );

  test.effect("is only about what a rule names", () =>
    Effect.gen(function* () {
      const { admin, desk, id } = yield* office;
      const sales = yield* addDepartment("Sales");
      yield* addRule({ name: "Sales", when: { departmentIds: [sales] }, does: { pinned: true } });
      yield* addRule({ name: "Low", when: { priorities: ["low"] }, does: { priority: "medium" } });
      yield* addRule({ name: "All", does: { note: "Still here" } });
      const [one, other] = [yield* open(id, desk), yield* open(id, sales)];
      const guest = yield* openAsGuest(desk);
      const low = yield* World.onAccount(id, Support.open({ ...question, priority: "low", departmentId: desk }, []));
      const done = yield* open(id, sales);
      yield* answer(admin, done.id, { status: "closed" });
      yield* TestClock.adjust("2 hours");
      yield* Automation.run;
      const ran = yield* Effect.forEach([one, other, guest, low, done], (ticket) => runsOf(admin, ticket.id));
      assert.deepStrictEqual(ran, [["All"], ["All", "Sales"], ["All"], ["All", "Low"], []]);
    }),
  );

  test.effect("follows a rule once even if two do it at the same time", () =>
    Effect.gen(function* () {
      const { admin, desk, id } = yield* office;
      yield* addRule({ does: { answer: "We are at it." } });
      const { id: ticket } = yield* open(id, desk);
      yield* TestClock.adjust("2 hours");
      yield* Effect.all([Automation.run, Automation.run], { concurrency: 2 });
      assert.lengthOf((yield* staffView(admin, ticket)).replies, 2);
    }),
  );

  test.effect("tells those whom a rule names in their mail what it says", () =>
    Effect.gen(function* () {
      const { desk, id } = yield* office;
      const boss = yield* addAdmin("Edsger");
      const { id: ticket } = yield* open(id, desk);
      yield* Post.deliver(
        { _tag: "Staff", notice: "tickets", also: [boss] },
        { _tag: "StaffTicketRule", ticketId: ticket, rule: "Left alone" },
      );
      const { text } = yield* Post.onlyLetter;
      assert.include(text, "Left alone");
      assert.include(text, "Nothing arrives.");
    }),
  );

  test.effect("does what is planned when it is due, in the order of the plans", () =>
    Effect.gen(function* () {
      const { admin, desk, id } = yield* office;
      const { id: ticket } = yield* open(id, desk);
      const held = yield* addStatus("With the maker", "held");
      yield* plan(admin, ticket, { does: { ...noAction, status: held, answer: "We have asked the maker." } });
      yield* plan(admin, ticket, { does: { ...noAction, status: "closed", pinned: true, note: "Done with it" } });
      yield* TestClock.adjust("1 hour");
      yield* Automation.run;
      assert.deepStrictEqual(yield* statesOf(admin, ticket), ["planned", "planned"]);
      yield* TestClock.adjust("1 hour");
      assert.deepStrictEqual(yield* telling(Automation.run), ["TicketReplied to Customer"]);
      const seen = yield* staffView(admin, ticket);
      assert.isTrue(seen.pinned);
      assert.strictEqual(seen.status.id, "closed");
      assert.deepStrictEqual(Array.map(Array.drop(seen.replies, 1), Struct.pick(["message", "name"])), [
        { message: "We have asked the maker.", name: "Grace" },
        { message: "Done with it", name: "Grace" },
      ]);
      assert.deepStrictEqual(yield* statesOf(admin, ticket), ["done", "done"]);
    }),
  );

  test.effect("drops what is planned when the customer writes or somebody changes the ticket, as was said", () =>
    Effect.gen(function* () {
      const { admin, desk, id } = yield* office;
      const limits = ["always", "until_reply", "until_change"] as const;
      const planned = Effect.fnUntraced(function* () {
        const ticket = yield* open(id, desk);
        yield* Effect.forEach(limits, (limit) =>
          plan(admin, ticket.id, { limit, does: { ...noAction, pinned: true } }),
        );
        return ticket;
      });
      const [written, changed, untouched] = [yield* planned(), yield* planned(), yield* planned()];
      const owner = yield* World.ownerOf(id);
      yield* reply(id, written.number).pipe(as({ ...owner, contactId: null, ip }));
      yield* answer(admin, changed.id, { message: "Only for us", internal: true });
      yield* TestClock.adjust("2 hours");
      yield* Automation.run;
      const states = yield* Effect.forEach([written, changed, untouched], (ticket) => statesOf(admin, ticket.id));
      assert.deepStrictEqual(states, [
        ["done", "dropped", "dropped"],
        ["done", "done", "dropped"],
        ["done", "done", "done"],
      ]);
    }),
  );

  test.effect("gives up a plan when somebody says so, but none of another ticket", () =>
    Effect.gen(function* () {
      const { admin, desk, id } = yield* office;
      const [one, other] = [yield* open(id, desk), yield* open(id, desk)];
      yield* plan(admin, one.id, { does: { ...noAction, status: "closed" } });
      const planId = (yield* staffView(admin, one.id)).plans[0]?.id;
      assert.isDefined(planId);
      const drop = (ticket: TicketId) => answerOf(operation(Automation.drop(ticket, planId)).pipe(asAdmin(admin)));
      assert.strictEqual(yield* drop(other.id), "NotFound");
      assert.strictEqual(yield* drop(one.id), "done");
      assert.strictEqual(yield* drop(one.id), "NotFound");
      yield* TestClock.adjust("3 hours");
      yield* Automation.run;
      assert.strictEqual(yield* status(one.id), "open");
    }),
  );

  test.effect("tries for an hour what does not work, and only then goes on with the next", () =>
    Effect.gen(function* () {
      const { admin, desk, id } = yield* office;
      const { id: ticket } = yield* open(id, desk);
      yield* SqlClient.SqlClient.use((sql) => sql`alter table tickets add check (not pinned)`);
      yield* plan(admin, ticket, { does: { ...noAction, pinned: true } });
      yield* plan(admin, ticket, { does: { ...noAction, priority: "high" } });
      yield* TestClock.adjust("2 hours");
      yield* Automation.run;
      const [first] = (yield* staffView(admin, ticket)).plans;
      World.isWith(first, { state: "planned" });
      assert.isNotNull(first?.trouble);
      yield* TestClock.adjust("59 minutes");
      yield* Automation.run;
      assert.deepStrictEqual(yield* statesOf(admin, ticket), ["planned", "planned"]);
      yield* TestClock.adjust("1 minute");
      yield* Automation.run;
      assert.deepStrictEqual(yield* statesOf(admin, ticket), ["failed", "done"]);
    }),
  );

  test.effect("closes tickets in which nobody answers any more, and tells who asked", () =>
    Effect.gen(function* () {
      const { admin, desk, id } = yield* office;
      yield* World.setRules({ closeTicketsAfter: 72 });
      const [silent, waiting, held] = [yield* open(id, desk), yield* open(id, desk), yield* open(id, desk)];
      const asked = yield* addStatus("We have asked", "resting");
      const maker = yield* addStatus("With the maker", "held");
      yield* answer(admin, silent.id, { status: asked });
      yield* answer(admin, held.id, { status: maker });
      yield* TestClock.adjust("73 hours");
      assert.deepStrictEqual(yield* telling(Automation.run), ["TicketClosed to Customer"]);
      const states = yield* Effect.forEach([silent, waiting, held], (ticket) => status(ticket.id));
      assert.deepStrictEqual(states, ["closed", "open", maker]);
      assert.deepStrictEqual(yield* telling(Automation.run), []);
    }),
  );

  test.effect("puts another status in the place of one that goes, wherever it is named", () =>
    Effect.gen(function* () {
      const { admin, desk, id } = yield* office;
      const gone = yield* addStatus("Gone", "held");
      const kept = yield* addStatus("Kept", "waiting");
      yield* addRule({ when: { statuses: [gone, kept] }, does: { status: gone } });
      const { id: ticket } = yield* open(id, desk);
      yield* answer(admin, ticket, { status: gone });
      yield* plan(admin, ticket, { does: { ...noAction, status: gone } });
      assert.strictEqual(yield* answerOf(operation(TicketStatuses.remove(gone, {}))), "in_use");
      assert.strictEqual(yield* answerOf(operation(TicketStatuses.remove(gone, { successor: gone }))), "in_use");
      yield* operation(TicketStatuses.remove(gone, { successor: kept }));
      assert.strictEqual(yield* status(ticket), kept);
      const [rule] = yield* inquiry(Automation.ruleList);
      assert.deepStrictEqual(rule?.when.statuses, [kept]);
      assert.strictEqual(rule?.does.status, kept);
      assert.strictEqual((yield* staffView(admin, ticket)).plans[0]?.does.status, kept);
    }),
  );

  test.effect("keeps what the usual statuses mean", () =>
    Effect.gen(function* () {
      const looks = { name: { en: "New" }, hue: "red", position: 0 } as const;
      const edit = (id: "answered" | "closed" | "open", meaning: "done" | "held" | "waiting") =>
        answerOf(operation(TicketStatuses.edit(id, { ...looks, meaning })));
      assert.strictEqual(yield* edit("open", "waiting"), "done");
      assert.strictEqual(yield* edit("open", "done"), "ticket_statuses_meaning");
      assert.strictEqual(yield* edit("closed", "held"), "ticket_statuses_meaning");
      assert.strictEqual(yield* edit("answered", "held"), "done");
    }),
  );

  test.effect("moves the tickets of a department that goes to another one", () =>
    Effect.gen(function* () {
      const { admin, desk, id } = yield* office;
      const sales = yield* addDepartment("Sales");
      yield* addRule({ when: { departmentIds: [desk] }, does: { departmentId: desk } });
      const { id: ticket } = yield* open(id, desk);
      yield* operation(Support.removeDepartment(desk, { successor: sales }));
      assert.strictEqual((yield* staffView(admin, ticket)).departmentId, sales);
      const [rule] = yield* inquiry(Automation.ruleList);
      assert.deepStrictEqual(rule?.when.departmentIds, [sales]);
    }),
  );
});
