import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, Option, Struct } from "effect";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";

import { noAction, type TicketPlanInput } from "#domain/Automation";
import type { AdminId, TicketId } from "#domain/Ids";
import { Rate } from "#domain/Rate";
import { Tag } from "#domain/Text";
import type { TicketCondition, TicketConditions } from "#domain/TicketConditions";
import type { TicketRuleInput, TicketRuleTrial } from "#domain/TicketRules";
import * as Automation from "#server/Automation";
import { Writer } from "#server/database/Database";
import { customerGroups, customers, tickets } from "#server/database/schema/index";
import * as Filing from "#server/Filing";
import { first, inquiry, known, operation } from "#server/Operation";
import * as RuleTrial from "#server/RuleTrial";
import * as Staff from "#server/Staff";
import * as Support from "#server/Support";
import { ofOpenTickets } from "#server/TicketConditions";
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

/** What is left alone for an hour, and is as is said besides. */
const alone = (...of: ReadonlyArray<TicketCondition>): TicketConditions => ({
  needs: "all",
  of: [{ _tag: "Silence", isNot: false, minutes: 60, inWorkTime: false }, ...of],
});

const isNot = false;

/** What a rule does that is only tried for the tickets that it finds. */
const idle = { does: noAction, tells: { adminIds: [], department: false } };

const inverse = (condition: TicketCondition) => ({ ...condition, isNot: true });

const isPriority = (priority: "high" | "low" | "medium"): TicketConditions => ({
  needs: "all",
  of: [{ _tag: "Priority", isNot, priorities: [priority] }],
});

const ruleWith = ({
  conditions = alone(),
  does,
  enabled = true,
  name = "Left alone",
  tells,
}: {
  readonly name?: string;
  readonly enabled?: boolean;
  readonly conditions?: TicketConditions;
  readonly does?: Partial<TicketRuleInput["does"]>;
  readonly tells?: Partial<TicketRuleInput["tells"]>;
}): TicketRuleInput => ({
  name,
  enabled,
  conditions,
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
        conditions: alone({ _tag: "Status", isNot, ticketStatuses: ["open"] }),
        does: {
          priority: "high",
          assignment: { _tag: "Person", adminId: admin },
          note: "Nobody **cares**.",
          answer: "Dear {{name}}, we are at it.",
        },
        tells: { adminIds: [boss], department: true },
      });
      const { id: ticket, number } = yield* open(id, desk);
      yield* TestClock.adjust("59 minutes");
      assert.deepStrictEqual(yield* telling(Automation.run), []);
      yield* TestClock.adjust("1 minute");
      // Whether the administrator wants such a mail is asked when it goes out.
      assert.sameMembers(yield* telling(Automation.run), [
        "StaffAssignment to Colleague",
        "StaffTicketRule to Staff",
        "TicketReplied to Customer",
      ]);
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
      yield* addRule({
        name: "Sales",
        conditions: alone({ _tag: "Department", isNot, departments: [sales] }),
        does: { pinned: true },
      });
      yield* addRule({
        name: "Low",
        conditions: alone({ _tag: "Priority", isNot, priorities: ["low"] }),
        does: { priority: "medium" },
      });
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
      const [stuck] = (yield* staffView(admin, ticket)).plans;
      World.isWith(stuck, { state: "planned" });
      assert.isNotNull(stuck?.trouble);
      yield* TestClock.adjust("59 minutes");
      yield* Automation.run;
      assert.deepStrictEqual(yield* statesOf(admin, ticket), ["planned", "planned"]);
      yield* TestClock.adjust("1 minute");
      yield* Automation.run;
      assert.deepStrictEqual(yield* statesOf(admin, ticket), ["failed", "done"]);
    }),
  );

  test.effect("tells nobody of a ticket who may not see any", () =>
    Effect.gen(function* () {
      const { desk, id } = yield* office;
      const roleId = yield* operation(Staff.addRole({ name: "Billing", permissions: ["billing"], leavesOut: [] }));
      const clerk = yield* addAdmin("Edsger", [], { roleId, notices: { tickets: "now" } });
      yield* Effect.forEach([true, false], (department) =>
        addRule({ name: `Left alone ${department}`, tells: { adminIds: [clerk], department } }),
      );
      const { id: ticket } = yield* open(id, desk);
      // Such as somebody whose role was changed after the ticket was given to them.
      yield* Support.tellAssignee(ticket, clerk);
      yield* TestClock.adjust("1 hour");
      yield* Automation.run;
      yield* Post.send;
      assert.deepStrictEqual(yield* Post.addressesWritten, ["customer0@example.com"]);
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
      yield* addRule({
        conditions: alone({ _tag: "Status", isNot, ticketStatuses: [gone, kept] }),
        does: { status: gone },
      });
      const { id: ticket } = yield* open(id, desk);
      yield* answer(admin, ticket, { status: gone });
      yield* plan(admin, ticket, { does: { ...noAction, status: gone } });
      assert.strictEqual(yield* answerOf(operation(TicketStatuses.remove(gone, { successor: gone }))), "in_use");
      assert.deepStrictEqual(yield* inquiry(TicketStatuses.uses(gone)), {
        tickets: 1,
        open: 1,
        rules: 1,
        plans: 1,
        hooks: 0,
        views: 0,
      });
      assert.deepStrictEqual(yield* inquiry(TicketStatuses.counts), [{ id: gone, tickets: 1 }]);
      yield* operation(TicketStatuses.remove(gone, { successor: kept }));
      assert.deepStrictEqual(yield* inquiry(TicketStatuses.counts), [{ id: kept, tickets: 1 }]);
      assert.strictEqual(yield* status(ticket), kept);
      const [rule] = yield* inquiry(Automation.ruleList);
      assert.deepStrictEqual(rule?.conditions, alone({ _tag: "Status", isNot, ticketStatuses: [kept, kept] }));
      assert.strictEqual(rule?.does.status, kept);
      assert.strictEqual((yield* staffView(admin, ticket)).plans[0]?.does.status, kept);
    }),
  );

  test.effect("are put in the order in which people choose among them", () =>
    Effect.gen(function* () {
      yield* addAdmin("Grace");
      const added = yield* addStatus("With the maker", "held");
      const order = Effect.map(inquiry(TicketStatuses.list), Array.map(Struct.get("id")));
      const before = yield* order;
      assert.strictEqual(Option.getOrNull(Array.last(before)), added);
      yield* operation(TicketStatuses.arrange(Array.reverse(before)));
      assert.deepStrictEqual(yield* order, Array.reverse(before));
    }),
  );

  test.effect("keeps what the usual statuses mean", () =>
    Effect.gen(function* () {
      const looks = { name: { en: "New" }, hue: "red" } as const;
      const edit = (id: "answered" | "closed" | "open", meaning: "done" | "held" | "waiting") =>
        answerOf(operation(TicketStatuses.edit(id, { ...looks, meaning })));
      assert.strictEqual(yield* edit("open", "waiting"), "done");
      assert.strictEqual(yield* edit("open", "done"), "ticket_statuses_meaning");
      assert.strictEqual(yield* edit("closed", "held"), "ticket_statuses_meaning");
      assert.strictEqual(yield* edit("answered", "held"), "done");
    }),
  );

  test.effect("is about whatever its conditions say, all of them or any", () =>
    Effect.gen(function* () {
      const { admin, desk, id } = yield* office;
      yield* TestClock.adjust("1 minute");
      const product = yield* World.addProduct({ prices: { monthly: 500 } });
      const group = yield* operation(
        Writer.use((writer) =>
          known(
            first(
              writer
                .insert(customerGroups)
                .values({ name: "Agencies", discount: Rate.make(0) })
                .returning(),
            ),
          ),
        ),
      );
      const { id: ticket, number } = yield* open(id, desk);
      yield* operation(Filing.edit(ticket, { tags: [Tag.make("dns")], priority: "high" })).pipe(asAdmin(admin));
      /** Whether the ticket is meant now. */
      const isMeant = (conditions: TicketConditions) =>
        operation(
          Effect.gen(function* () {
            const writer = yield* Writer;
            const found = yield* writer
              .select({ id: tickets.id })
              .from(tickets)
              .where((yield* ofOpenTickets(conditions))(tickets));
            return Array.contains(Array.map(found, Struct.get("id")), ticket);
          }),
        );
      const holds = (condition: TicketCondition) => isMeant({ needs: "all", of: [condition] });
      const right: ReadonlyArray<TicketCondition> = [
        { _tag: "Department", isNot, departments: [desk] },
        { _tag: "Status", isNot, ticketStatuses: ["open"] },
        { _tag: "Meaning", isNot, meanings: ["waiting", "done"] },
        { _tag: "Priority", isNot, priorities: ["high"] },
        { _tag: "Unassigned", isNot },
        { _tag: "Tag", isNot, tags: [Tag.make("ssl"), Tag.make("dns")] },
        { _tag: "Language", isNot, languages: ["en"] },
        { _tag: "Source", isNot, sources: ["web"] },
        { _tag: "Words", isNot, words: ["nothing", question.subject] },
      ];
      const wrong: ReadonlyArray<TicketCondition> = [
        { _tag: "Assignee", isNot, admins: [admin] },
        { _tag: "Group", isNot, groups: [group.id] },
        { _tag: "Product", isNot, products: [product] },
        { _tag: "Words", isNot, words: ["100%_"] },
        { _tag: "Answered", isNot },
        { _tag: "Late", isNot },
        { _tag: "Open", isNot, atLeast: 2 },
        { _tag: "Silence", isNot, minutes: 1, inWorkTime: false },
        { _tag: "Age", isNot, minutes: 1, inWorkTime: true },
      ];
      yield* Effect.forEach(right, (condition) =>
        Effect.gen(function* () {
          assert.isTrue(yield* holds(condition), condition._tag);
          assert.isFalse(yield* holds(inverse(condition)), condition._tag);
        }),
      );
      yield* Effect.forEach(wrong, (condition) =>
        Effect.gen(function* () {
          assert.isFalse(yield* holds(condition), condition._tag);
          assert.isTrue(yield* holds(inverse(condition)), condition._tag);
        }),
      );
      const [one] = right;
      const [other] = wrong;
      const both = Array.fromNullishOr(one).concat(Array.fromNullishOr(other));
      assert.isFalse(yield* isMeant({ needs: "all", of: both }));
      assert.isTrue(yield* isMeant({ needs: "any", of: both }));

      // Time passes, a colleague of the customer's group answers, and they ask for more.
      yield* operation(Writer.use((writer) => writer.update(customers).set({ groupId: group.id })));
      yield* open(id, desk);
      yield* TestClock.adjust("2 minutes");
      yield* operation(Filing.edit(ticket, { assigneeId: admin })).pipe(asAdmin(admin));
      yield* Effect.forEach(
        Array.filter(wrong, ({ _tag }) => Array.contains(["Assignee", "Group", "Open", "Silence", "Age"], _tag)),
        (condition) => Effect.map(holds(condition), (is) => assert.isTrue(is, condition._tag)),
      );
      yield* answer(admin, ticket);
      assert.isTrue(yield* holds({ _tag: "Answered", isNot }));
      // What staff say is not what somebody has asked.
      assert.isFalse(yield* holds({ _tag: "Words", isNot, words: ["works now"] }));
      yield* reply(id, number, "It fails again.");
      assert.isTrue(yield* holds({ _tag: "Words", isNot, words: ["FAILS"] }));
    }),
  );

  test.effect("gives tickets to the staff of a department in turn, or to whoever has the fewest", () =>
    Effect.gen(function* () {
      const { desk, id } = yield* office;
      const [ann, ben] = [yield* addAdmin("Ann", [desk]), yield* addAdmin("Ben", [desk])];
      yield* TestClock.adjust("1 minute");
      const turn = yield* addRule({ conditions: { needs: "all", of: [] }, does: { assignment: { _tag: "InTurn" } } });
      const next = Effect.gen(function* () {
        const { id: ticket } = yield* open(id, desk);
        yield* TestClock.adjust("1 minute");
        yield* Automation.run;
        const { assignee } = yield* staffView(ann, ticket);
        return { ticket, assignee: assignee?.name };
      });
      const given = yield* Effect.all([next, next, next]);
      // Grace belongs to no department, so that she only gets what nobody else is there for.
      assert.deepStrictEqual(Array.map(given, Struct.get("assignee")), ["Ann", "Ben", "Ann"]);
      yield* operation(
        Automation.editRule(
          turn,
          ruleWith({ conditions: { needs: "all", of: [] }, does: { assignment: { _tag: "FewestOpen" } } }),
        ),
      );
      const [one] = given;
      yield* answer(ben, one.ticket, { status: "closed" });
      yield* operation(Filing.edit(one.ticket, { assigneeId: ben })).pipe(asAdmin(ben));
      // Each has one that is open, and Ben has had none for longer. Then Ann has fewer.
      assert.strictEqual((yield* next).assignee, "Ben");
      assert.strictEqual((yield* next).assignee, "Ann");
      // Whoever takes care of a ticket keeps it.
      assert.strictEqual((yield* staffView(ann, one.ticket)).assignee?.name, "Ben");
    }),
  );

  test.effect("follows rules in their order, counts what they did, and leaves those that rest", () =>
    Effect.gen(function* () {
      const { admin, desk, id } = yield* office;
      yield* TestClock.adjust("1 minute");
      const second = yield* addRule({
        name: "Second",
        conditions: isPriority("low"),
        does: { tags: [Tag.make("calm")] },
      });
      const earlier = yield* addRule({ name: "First", conditions: isPriority("medium"), does: { priority: "low" } });
      const resting = ruleWith({
        name: "Rests",
        enabled: false,
        does: { pinned: true },
        conditions: isPriority("low"),
      });
      const third = yield* operation(Automation.addRule(resting));
      yield* operation(Automation.arrangeRules([earlier, second, third]));
      yield* TestClock.adjust("1 minute");
      const { id: ticket } = yield* open(id, desk);
      yield* TestClock.adjust("1 minute");
      yield* Automation.run;
      World.isWith(yield* staffView(admin, ticket), { priority: "low", pinned: false, tags: ["calm"] });
      const rules = yield* inquiry(Automation.ruleList);
      assert.deepStrictEqual(
        Array.map(rules, ({ hits, lastAt, name }) => [name, hits, lastAt]),
        [
          ["First", 1, yield* DateTime.now],
          ["Second", 1, yield* DateTime.now],
          ["Rests", 0, null],
        ],
      );
      // One that is switched on is not about what was opened while it rested.
      yield* operation(Automation.editRule(third, { ...resting, enabled: true }));
      yield* TestClock.adjust("1 minute");
      yield* Automation.run;
      assert.isFalse((yield* staffView(admin, ticket)).pinned);
    }),
  );

  test.effect("can be tried with the tickets of the past, and changes none of them", () =>
    Effect.gen(function* () {
      const { admin, desk, id } = yield* office;
      const quick = yield* open(id, desk);
      yield* TestClock.adjust("10 minutes");
      yield* answer(admin, quick.id, { status: "closed" });
      const slow = yield* open(id, desk);
      yield* TestClock.adjust("2 hours");
      yield* answer(admin, slow.id, { status: "closed" });
      const rule = yield* addRule({ does: { priority: "high" } });
      const before = yield* status(slow.id);
      const attempt = (conditions: TicketConditions, ruleId: typeof rule | null = rule, days = 7) =>
        Effect.map(
          inquiry(RuleTrial.trial({ ...idle, conditions, ruleId, days })).pipe(asAdmin(admin)),
          ({ tickets: hits, ...all }) => ({
            ...Struct.omit(all, ["mails"]),
            hits: Array.map(hits, ({ id: ticket, isHit, wasHit }) => [ticket, isHit, wasHit]),
          }),
        );
      const silent = (minutes: number): TicketCondition => ({ _tag: "Silence", isNot, minutes, inWorkTime: true });
      assert.deepStrictEqual(yield* attempt({ needs: "all", of: [silent(5), { _tag: "Unassigned", isNot }] }), {
        leftOut: ["Unassigned"],
        count: 2,
        countBefore: 1,
        hits: [
          [slow.id, true, true],
          [quick.id, true, false],
        ],
      });
      const words: TicketCondition = { _tag: "Words", isNot, words: ["nowhere"] };
      assert.strictEqual((yield* attempt({ needs: "all", of: [silent(5), words] })).count, 0);
      assert.strictEqual((yield* attempt({ needs: "any", of: [silent(60), words] }, null)).count, 1);
      yield* TestClock.adjust("2 days");
      assert.strictEqual((yield* attempt({ needs: "all", of: [] }, null, 1)).count, 0);
      assert.strictEqual(yield* status(slow.id), before);
      // Nobody reads of the tickets of a department that is not theirs.
      const outsider = yield* addAdmin("Olga", [yield* addDepartment("Sales")]);
      const seen = inquiry(RuleTrial.trial({ ...idle, conditions: { needs: "all", of: [] }, ruleId: null, days: 7 }));
      assert.strictEqual((yield* seen.pipe(asAdmin(outsider))).count, 0);
    }),
  );

  test.effect("says of a trial when each ticket would have been hit, and how many mails would have gone out", () =>
    Effect.gen(function* () {
      const { admin, desk, id } = yield* office;
      const sales = yield* addDepartment("Sales");
      const seller = yield* addAdmin("Sam", [sales]);
      const opened = yield* open(id, desk);
      const openedAt = yield* DateTime.now;
      yield* TestClock.adjust("2 hours");
      yield* answer(admin, opened.id, { status: "closed" });
      const answeredAt = yield* DateTime.now;
      const later = yield* open(id, desk);
      yield* TestClock.adjust("90 minutes");
      const attempt = (trial: Partial<TicketRuleTrial>) =>
        inquiry(RuleTrial.trial({ ...idle, conditions: alone(), ruleId: null, days: 7, ...trial })).pipe(
          asAdmin(admin),
        );

      const { mails, tickets: hits } = yield* attempt({});
      assert.strictEqual(mails, 0);
      const requester = { name: "Ada Lovelace", customerId: id };
      assert.deepStrictEqual(Array.map(hits, Struct.pick(["id", "requester", "departmentId", "hitAt", "answeredAt"])), [
        {
          id: later.id,
          requester,
          departmentId: desk,
          hitAt: DateTime.addDuration(answeredAt, "1 hour"),
          answeredAt: null,
        },
        { id: opened.id, requester, departmentId: desk, hitAt: DateTime.addDuration(openedAt, "1 hour"), answeredAt },
      ]);
      // One that was not silent for so long was right from the beginning.
      const quick: TicketCondition = { _tag: "Silence", isNot: true, minutes: 100, inWorkTime: false };
      assert.deepStrictEqual(
        Array.map((yield* attempt({ conditions: { needs: "any", of: [quick] } })).tickets, Struct.get("hitAt")),
        [answeredAt],
      );

      const answered = { ...noAction, answer: "We are at it." };
      const tells = { adminIds: [admin, seller], department: false };
      // Sam does not see the tickets of the other department, unless the rule brings them to his own.
      assert.strictEqual((yield* attempt({ does: answered, tells })).mails, 4);
      assert.strictEqual((yield* attempt({ does: { ...answered, departmentId: sales }, tells })).mails, 6);
      // Those who are told in any case are not counted twice, and nobody else wants such mails.
      assert.strictEqual((yield* attempt({ tells: { adminIds: [admin], department: true } })).mails, 2);
    }),
  );

  test.effect("moves the tickets of a department that goes to another one", () =>
    Effect.gen(function* () {
      const { admin, desk, id } = yield* office;
      const sales = yield* addDepartment("Sales");
      yield* addRule({
        conditions: alone({ _tag: "Department", isNot, departments: [desk] }),
        does: { departmentId: desk },
      });
      const { id: ticket } = yield* open(id, desk);
      yield* operation(Support.removeDepartment(desk, { successor: sales }));
      assert.strictEqual((yield* staffView(admin, ticket)).departmentId, sales);
      const [rule] = yield* inquiry(Automation.ruleList);
      assert.deepStrictEqual(rule?.conditions, alone({ _tag: "Department", isNot, departments: [sales] }));
    }),
  );
});
