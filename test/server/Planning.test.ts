import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, Ref, Struct } from "effect";
import { TestClock } from "effect/testing";

import { CalendarDate } from "#domain/CalendarDate";
import type { RoleId } from "#domain/Ids";
import type { BoardNoteInput } from "#domain/Notes";
import type { Permission } from "#domain/Permission";
import type { TodoFilter, TodoInput } from "#domain/Todos";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Domains from "#server/Domains";
import * as DomainWork from "#server/DomainWork";
import * as Filing from "#server/Filing";
import * as Notes from "#server/Notes";
import { inquiry, operation } from "#server/Operation";
import * as Staff from "#server/Staff";
import * as Timeline from "#server/Timeline";
import * as Todos from "#server/Todos";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const todo = (title: string, values: Partial<TodoInput> = {}): TodoInput => ({
  title,
  text: "",
  dueOn: null,
  assigneeId: null,
  about: null,
  steps: [],
  ...values,
});
const note = (title: string, values: Partial<BoardNoteInput> = {}): BoardNoteInput => ({
  title,
  text: "",
  hue: null,
  readers: [],
  editors: [],
  ...values,
});

const addRole = (name: string, permissions: ReadonlyArray<Permission>) =>
  operation(Staff.addRole({ name, permissions, leavesOut: [] }));
const addClerk = (name: string, roleId: RoleId) => Desk.addAdmin(name, [], { roleId });
const titles = Effect.map(inquiry(Todos.list({})), ({ entries }) => Array.map(entries, Struct.get("title")));

layer(World.layer, { buildPerTest: true })("What the staff plan", (test) => {
  test.effect("is ordered by day, and told to whom it is given", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const bo = yield* Desk.addAdmin("Bo");
      yield* Effect.gen(function* () {
        yield* operation(Todos.add(todo("Some day")));
        yield* operation(Todos.add(todo("Later", { dueOn: CalendarDate.make("2025-03-01"), assigneeId: ada })));
        const id = yield* operation(
          Todos.add(todo("Soon", { dueOn: CalendarDate.make("2025-02-01"), assigneeId: bo })),
        );
        yield* World.work;
        // Nobody is written to about what they gave to themselves.
        assert.strictEqual(yield* World.mailsOf("StaffTodo"), 1);
        assert.deepStrictEqual(yield* titles, ["Soon", "Later", "Some day"]);
        const mine = yield* inquiry(Todos.list({ assignee: "mine" }));
        assert.deepStrictEqual(Array.map(mine.entries, Struct.get("title")), ["Later", "Some day"]);

        yield* operation(Todos.settle({ isDone: true, todos: [id] }));
        assert.deepStrictEqual(yield* titles, ["Later", "Some day"]);
        const done = yield* inquiry(Todos.list({ state: "done" }));
        assert.deepStrictEqual(Array.map(done.entries, Struct.get("title")), ["Soon"]);
      }).pipe(Desk.asAdmin(ada));
    }),
  );

  test.effect("has what nobody does for a domain, until it is done", () =>
    Effect.gen(function* () {
      const { calls } = yield* World.Outside;
      const all = yield* Desk.addAdmin("Ada");
      const help = yield* addClerk("Help", yield* addRole("Support desk", ["support"]));
      yield* operation(Writer.use((writer) => writer.update(tables.tlds).set({ registrar: null })));
      const { id } = yield* World.addCustomer();
      const { invoice } = yield* World.order(id, { domains: [World.cartDomain("example.com")] });
      yield* World.pay(invoice, "paid");
      yield* World.work;

      const [entry] = (yield* inquiry(Todos.list({})).pipe(Desk.asAdmin(all))).entries;
      assert(entry !== undefined);
      World.isWith(entry, { title: "Register a domain: example.com", author: null, doneAt: null, isLeft: true });
      assert.strictEqual(yield* World.mailsOf("StaffTodo"), 1);
      assert.strictEqual(yield* World.mailsOf("StaffFailure"), 0);
      assert.isEmpty(yield* Ref.get(calls));
      // It is about a domain, and those are no matter of the support desk.
      assert.isEmpty((yield* inquiry(Todos.list({})).pipe(Desk.asAdmin(help))).entries);

      const domain = yield* World.onlyDomain;
      const { agreed, agreedExtras, gateway, notes, registrant, registrar, years, language } = yield* inquiry(
        Domains.staffView(domain.id),
      );
      yield* World.onAccount(
        id,
        Domains.edit(domain.id, {
          registrar,
          gateway,
          status: "active",
          years,
          agreed,
          agreedExtras,
          expiresOn: CalendarDate.make("2026-01-15"),
          registrant,
          language,
          notes,
        }),
      );
      assert.isEmpty((yield* inquiry(Todos.list({})).pipe(Desk.asAdmin(all))).entries);
      const { doneAt } = yield* inquiry(Todos.view(entry.id)).pipe(Desk.asAdmin(all));
      assert.isNotNull(doneAt);
    }),
  );

  test.effect("leaves what wsctl wrote down itself about its domain, and never twice while it is open", () =>
    Effect.gen(function* () {
      const { customer, domain } = yield* World.holding();
      const left = Effect.map(inquiry(Todos.list({ source: "system" })), ({ entries }) => entries);
      yield* operation(DomainWork.leave(domain, "renew"));
      yield* operation(DomainWork.leave(domain, "renew"));
      yield* operation(Todos.add(todo("Buy tea")));
      const [first, ...others] = yield* left;
      assert(first !== undefined);
      assert.isEmpty(others);
      yield* operation(Todos.change(first.id, todo("Renew it", { about: { _tag: "Customer", id: customer.id } })));
      World.isWith((yield* inquiry(Todos.view(first.id))).about ?? undefined, { _tag: "Domain", id: domain.id });

      yield* operation(Todos.settle({ isDone: true, todos: [first.id] }));
      yield* operation(DomainWork.leave(domain, "renew"));
      World.isWith(yield* Effect.flip(operation(Todos.settle({ isDone: false, todos: [first.id] }))), {
        _tag: "Refused",
        rule: "todos_one_open",
      });
    }).pipe((effect) => Effect.flatMap(Desk.addAdmin("Ada"), (ada) => Desk.asAdmin(ada)(effect))),
  );

  test.effect("can be about a record, and is there for those who may see that or have to do it", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const clerk = yield* addClerk("Clara", yield* addRole("Clerks", ["billing"]));
      const { id: customerId } = yield* World.addCustomer();
      const about = { _tag: "Customer", id: customerId } as const;
      const [call, check] = yield* Effect.all([
        operation(Todos.add({ ...todo("Call them"), about })),
        operation(Todos.add({ ...todo("Check the payment", { assigneeId: clerk }), about })),
      ]).pipe(Desk.asAdmin(ada));
      yield* operation(Todos.add(todo("Buy tea"))).pipe(Desk.asAdmin(ada));

      const ofCustomer = inquiry(Todos.list({ about: customerId }));
      const { entries } = yield* ofCustomer.pipe(Desk.asAdmin(ada));
      assert.deepStrictEqual(Array.map(entries, Struct.get("id")), [call, check]);
      World.isWith(entries[0]?.about ?? undefined, { _tag: "Customer", company: "" });
      // Whoever may not see customers has to do it all the same, and learns nothing else of them.
      const own = yield* ofCustomer.pipe(Desk.asAdmin(clerk));
      assert.deepStrictEqual(
        Array.map(own.entries, ({ about: record, id }) => ({ id, record })),
        [{ id: check, record: null }],
      );
      World.isWith(yield* Effect.flip(operation(Todos.change(call, todo("Call them"))).pipe(Desk.asAdmin(clerk))), {
        _tag: "NotFound",
      });
      World.isWith(
        yield* Effect.flip(operation(Todos.add({ ...todo("Call them"), about })).pipe(Desk.asAdmin(clerk))),
        { _tag: "NotFound" },
      );
      // What they do not see they cannot take away either.
      yield* operation(Todos.change(check, todo("Check it", { assigneeId: clerk }))).pipe(Desk.asAdmin(clerk));
      World.isWith((yield* inquiry(Todos.view(check)).pipe(Desk.asAdmin(ada))).about ?? undefined, {
        _tag: "Customer",
      });
      yield* operation(Todos.settle({ isDone: true, todos: [call] })).pipe(Desk.asAdmin(ada));
      const left = yield* ofCustomer.pipe(Desk.asAdmin(ada));
      assert.deepStrictEqual(Array.map(left.entries, Struct.get("id")), [check]);
      yield* operation(Todos.change(check, todo("Check it", { assigneeId: clerk }))).pipe(Desk.asAdmin(ada));
      assert.isEmpty((yield* ofCustomer.pipe(Desk.asAdmin(ada))).entries);
    }),
  );

  test.effect("is there about a ticket only for those of its department, also once the ticket is gone", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const desk = yield* Desk.addDepartment("Desk");
      const helper = yield* Desk.addAdmin("Bo", [desk]);
      const seller = yield* Desk.addAdmin("Cy", [yield* Desk.addDepartment("Sales")]);
      const { id: customerId } = yield* World.addCustomer();
      const { id } = yield* Desk.open(customerId, desk);
      yield* operation(Todos.add({ ...todo("Ask why they leave"), about: { _tag: "Ticket", id } })).pipe(
        Desk.asAdmin(ada),
      );
      const read = Effect.forEach([ada, helper, seller], (one) => titles.pipe(Desk.asAdmin(one)));
      assert.deepStrictEqual(yield* read, [["Ask why they leave"], ["Ask why they leave"], []]);
      yield* operation(Filing.remove(id)).pipe(Desk.asAdmin(ada));
      assert.deepStrictEqual((yield* read).slice(0, 2), [["Ask why they leave"], ["Ask why they leave"]]);
    }),
  );

  test.effect("is done with others at once, and what is gone meanwhile is not missed", () =>
    Effect.gen(function* () {
      const [one, two, gone] = yield* Effect.all([
        operation(Todos.add(todo("One"))),
        operation(Todos.add(todo("Two"))),
        operation(Todos.add(todo("Gone"))),
      ]);
      yield* operation(Todos.remove(gone));
      yield* operation(Todos.settle({ isDone: true, todos: [one, two, gone] }));
      assert.isEmpty(yield* titles);
      yield* operation(Todos.settle({ isDone: false, todos: [two] }));
      assert.deepStrictEqual(yield* titles, ["Two"]);
    }).pipe((effect) => Effect.flatMap(Desk.addAdmin("Ada"), (ada) => Desk.asAdmin(ada)(effect))),
  );

  test.effect("is found by its words, by whom it is for, by when and by who wrote it down", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const bo = yield* Desk.addAdmin("Bo");
      yield* World.setDay("2025-01-01");
      const find = (filter: TodoFilter) =>
        inquiry(Todos.list(filter)).pipe(
          Effect.map(({ entries }) => Array.map(entries, Struct.get("title"))),
          Desk.asAdmin(ada),
        );
      yield* Effect.all([
        operation(Todos.add(todo("Bestellung für Müller", { dueOn: CalendarDate.make("2024-12-31"), assigneeId: bo }))),
        operation(
          Todos.add(todo("Call", { dueOn: CalendarDate.make("2025-01-01"), text: "About the müller account" })),
        ),
        operation(Todos.add(todo("Meet", { dueOn: CalendarDate.make("2025-01-07"), assigneeId: ada }))),
        operation(Todos.add(todo("Tidy up", { dueOn: CalendarDate.make("2025-01-08") }))),
      ]).pipe(Desk.asAdmin(ada));
      assert.deepStrictEqual(yield* find({ search: "muller" }), ["Bestellung für Müller", "Call"]);
      assert.deepStrictEqual(yield* find({ assignee: bo }), ["Bestellung für Müller"]);
      assert.deepStrictEqual(yield* find({ assignee: "nobody" }), ["Call", "Tidy up"]);
      assert.deepStrictEqual(yield* find({ due: "late" }), ["Bestellung für Müller"]);
      assert.deepStrictEqual(yield* find({ due: "today" }), ["Bestellung für Müller", "Call"]);
      assert.deepStrictEqual(yield* find({ due: "week", assignee: "mine" }), ["Call", "Meet"]);
      assert.isEmpty(yield* find({ source: "system" }));
      assert.lengthOf(yield* find({ source: "staff" }), 4);
    }),
  );

  test.effect("consists of steps, and says since when each is done", () =>
    Effect.gen(function* () {
      const id = yield* operation(
        Todos.add(todo("Move a website", { steps: [{ title: "Copy" }, { title: "Compare" }] })),
      );
      const steps = Effect.map(inquiry(Todos.view(id)), Struct.get("steps"));
      const shown = Effect.map(
        steps,
        Array.map(({ doneAt, title }) => [title, doneAt] as const),
      );
      assert.deepStrictEqual(yield* shown, [
        ["Copy", null],
        ["Compare", null],
      ]);
      const [copy, compare] = yield* steps;
      assert(copy !== undefined && compare !== undefined);
      const first = yield* DateTime.now;
      yield* operation(Todos.settleStep(id, copy.id, true));
      yield* TestClock.adjust("1 hour");
      // It says since when, however often somebody presses.
      yield* operation(Todos.settleStep(id, copy.id, true));
      // The rest can change around it, and it stays as it is.
      yield* operation(
        Todos.change(
          id,
          todo("Move a website", {
            steps: [{ title: "Ask" }, { id: compare.id, title: "Compare all" }, { id: copy.id, title: "Copy" }],
          }),
        ),
      );
      assert.deepStrictEqual(yield* shown, [
        ["Ask", null],
        ["Compare all", null],
        ["Copy", first],
      ]);
      yield* operation(Todos.settleStep(id, copy.id, false));
      yield* operation(Todos.change(id, todo("Move a website", { steps: [{ id: copy.id, title: "Copy" }] })));
      assert.deepStrictEqual(yield* shown, [["Copy", null]]);

      // A step belongs to its to-do, and cannot be reached through another.
      const other = yield* operation(Todos.add(todo("Another")));
      World.isWith(yield* Effect.flip(operation(Todos.settleStep(other, copy.id, true))), { _tag: "NotFound" });
      yield* operation(Todos.change(other, todo("Another", { steps: [{ id: copy.id, title: "Taken" }] })));
      assert.deepStrictEqual(yield* shown, [["Copy", null]]);
    }).pipe((effect) => Effect.flatMap(Desk.addAdmin("Ada"), (ada) => Desk.asAdmin(ada)(effect))),
  );

  test.effect("tells what was done with it, on its page and with what it is about", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const bo = yield* Desk.addAdmin("Bo");
      const { id: customerId } = yield* World.addCustomer();
      yield* Effect.gen(function* () {
        const about = { _tag: "Customer", id: customerId } as const;
        const id = yield* operation(Todos.add(todo("Call them", { about, steps: [{ title: "Find the number" }] })));
        const [step] = (yield* inquiry(Todos.view(id))).steps;
        assert(step !== undefined);
        yield* operation(Todos.settleStep(id, step.id, true));
        yield* operation(Todos.give(id, bo));
        yield* operation(Todos.give(id, bo));
        yield* operation(Todos.settle({ isDone: true, todos: [id] }));
        const { entries } = yield* inquiry(Todos.log(id));
        assert.deepStrictEqual(
          Array.map(entries, ({ activity }) => activity._tag),
          ["TodoDone", "TodoHanded", "TodoStepDone", "TodoAdded"],
        );
        World.isWith(entries[1]?.activity, { from: null, to: "Bo", todo: "Call them" });
        World.isWith(entries[2]?.activity, { step: "Find the number" });
        const history = yield* inquiry(Timeline.of("Customer", customerId, {}));
        assert.isTrue(
          Array.some(history.entries, (entry) => entry._tag === "Activity" && entry.activity._tag === "TodoDone"),
        );
      }).pipe(Desk.asAdmin(ada));
    }),
  );

  test.effect("is on the board for the roles that a note names", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const readers = yield* addRole("Readers", ["support"]);
      const editors = yield* addRole("Editors", ["support"]);
      const outsiders = yield* addRole("Outsiders", ["support"]);
      const id = yield* operation(Notes.add(note("Keys", { readers: [readers], editors: [editors] }))).pipe(
        Desk.asAdmin(ada),
      );
      const seenBy = Effect.fnUntraced(function* (name: string, roleId: RoleId) {
        const admin = yield* addClerk(name, roleId);
        const [found] = yield* inquiry(Notes.board({})).pipe(Desk.asAdmin(admin));
        const change = operation(Notes.edit(id, note("Changed", { readers: [readers], editors: [editors] }))).pipe(
          Desk.asAdmin(admin),
        );
        return { mayChange: found?.mayChange, problem: yield* Desk.answerOf(change) };
      });
      assert.deepStrictEqual(yield* seenBy("Grace", readers), { mayChange: false, problem: "note_not_yours" });
      assert.deepStrictEqual(yield* seenBy("Mary", editors), { mayChange: true, problem: "done" });
      assert.deepStrictEqual(yield* seenBy("Kim", outsiders), { mayChange: undefined, problem: "NotFound" });
      // A note for a role must not become one for everyone because the role is gone.
      const unused = yield* addRole("Unused", ["support"]);
      yield* operation(Notes.add(note("Secret", { readers: [unused] }))).pipe(Desk.asAdmin(ada));
      assert.strictEqual(yield* Desk.answerOf(operation(Staff.removeRole(unused))), "in_use");
    }),
  );

  test.effect("is on the first page for one's own role, also of those who may read everything", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const support = yield* addRole("Support", ["support"]);
      const billing = yield* addRole("Billing", ["billing"]);
      const grace = yield* addClerk("Grace", support);
      const mary = yield* addClerk("Mary", billing);
      yield* Effect.gen(function* () {
        yield* operation(Notes.add(note("For support", { readers: [support] })));
        yield* operation(Notes.add(note("For billing", { readers: [billing], editors: [support] })));
        yield* operation(Notes.add(note("For everyone")));
      }).pipe(Desk.asAdmin(ada));
      const mine = Effect.map(inquiry(Notes.board({ whose: "mine" })), Array.map(Struct.get("title")));
      assert.sameMembers(yield* mine.pipe(Desk.asAdmin(grace)), ["For support", "For billing", "For everyone"]);
      assert.sameMembers(yield* mine.pipe(Desk.asAdmin(mary)), ["For billing", "For everyone"]);
      assert.deepStrictEqual(yield* mine.pipe(Desk.asAdmin(ada)), ["For everyone"]);
      assert.lengthOf(yield* inquiry(Notes.board({})).pipe(Desk.asAdmin(ada)), 3);
    }),
  );

  test.effect("is in a notebook that is one's own", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const bo = yield* Desk.addAdmin("Bo");
      yield* operation(Notes.write({ text: "Call the bank" })).pipe(Desk.asAdmin(ada));
      yield* operation(Notes.write({ text: "Call the bank again" })).pipe(Desk.asAdmin(ada));
      assert.strictEqual((yield* inquiry(Notes.notebook).pipe(Desk.asAdmin(ada))).text, "Call the bank again");
      assert.strictEqual((yield* inquiry(Notes.notebook).pipe(Desk.asAdmin(bo))).text, "");
      World.isWith(yield* inquiry(Notes.notebookOf(ada)), { name: "Ada", text: "Call the bank again" });
    }),
  );
});
