import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, Ref, Struct } from "effect";
import { TestClock } from "effect/testing";

import { CalendarDate } from "#domain/CalendarDate";
import { type RoleId, TodoId } from "#domain/Ids";
import type { BoardNoteInput } from "#domain/Notes";
import type { Permission } from "#domain/Permission";
import type { TodoInput } from "#domain/Todos";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Domains from "#server/Domains";
import * as Notes from "#server/Notes";
import { inquiry, operation } from "#server/Operation";
import * as Staff from "#server/Staff";
import * as Todos from "#server/Todos";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const todo = (title: string, values: Partial<TodoInput> = {}): TodoInput => ({
  title,
  text: "",
  dueOn: null,
  assigneeId: null,
  status: "new",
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
const steps = (...done: ReadonlyArray<boolean>) =>
  Array.zipWith(["Copy", "Compare"], done, (title, isDone) => ({ title, isDone }));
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
        const mine = yield* inquiry(Todos.list({ whose: "mine" }));
        assert.deepStrictEqual(Array.map(mine.entries, Struct.get("title")), ["Later", "Some day"]);

        yield* operation(Todos.change(id, todo("Soon", { assigneeId: bo, status: "done" })));
        assert.deepStrictEqual(yield* titles, ["Later", "Some day"]);
        const done = yield* inquiry(Todos.list({ status: "done" }));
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
      World.isWith(entry, { title: "Register a domain: example.com", status: "new" });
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
    }),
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
      World.isWith(yield* Effect.flip(operation(Todos.change(call, { status: "done" })).pipe(Desk.asAdmin(clerk))), {
        _tag: "NotFound",
      });
      World.isWith(
        yield* Effect.flip(operation(Todos.add({ ...todo("Call them"), about })).pipe(Desk.asAdmin(clerk))),
        { _tag: "NotFound" },
      );
      yield* operation(Todos.change(call, { status: "done" })).pipe(Desk.asAdmin(ada));
      const left = yield* ofCustomer.pipe(Desk.asAdmin(ada));
      assert.deepStrictEqual(Array.map(left.entries, Struct.get("id")), [check]);
    }),
  );

  test.effect("is done with others at once, and what is gone meanwhile is not missed", () =>
    Effect.gen(function* () {
      const [one, two, gone] = yield* Effect.all([
        operation(Todos.add(todo("One", { status: "pending" }))),
        operation(Todos.add(todo("Two", { status: "pending" }))),
        operation(Todos.add(todo("Gone"))),
      ]);
      yield* operation(Todos.remove(gone));
      yield* operation(Todos.moveAll({ todos: [one, two, gone], status: "done" }));
      assert.isEmpty(yield* titles);
      yield* operation(Todos.moveAll({ todos: [two], status: "pending" }));
      assert.deepStrictEqual(yield* titles, ["Two"]);
    }).pipe((effect) => Effect.flatMap(Desk.addAdmin("Ada"), (ada) => Desk.asAdmin(ada)(effect))),
  );

  test.effect("consists of steps, and says since when each is done", () =>
    Effect.gen(function* () {
      const id = yield* operation(Todos.add({ ...todo("Move a website"), steps: steps(false, false) }));
      const kept = Effect.map(inquiry(Todos.view(id)), (view) => Array.map(view.steps, Struct.get("doneAt")));
      assert.deepStrictEqual(yield* kept, [null, null]);
      const first = yield* DateTime.now;
      yield* operation(Todos.setSteps(id, steps(true, false)));
      yield* TestClock.adjust("1 hour");
      yield* operation(Todos.setSteps(id, steps(true, true)));
      assert.deepStrictEqual(yield* kept, [first, DateTime.add(first, { hours: 1 })]);
      yield* operation(Todos.setSteps(id, steps(false, true)));
      assert.deepStrictEqual(yield* kept, [null, DateTime.add(first, { hours: 1 })]);
    }).pipe((effect) => Effect.flatMap(Desk.addAdmin("Ada"), (ada) => Desk.asAdmin(ada)(effect))),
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

  test.effect("can be ticked off and taken back, by whoever may see it", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const id = yield* operation(Todos.add(todo("Call", { text: "In the morning.", status: "pending" }))).pipe(
        Desk.asAdmin(ada),
      );
      yield* operation(Todos.change(id, { status: "done" })).pipe(Desk.asAdmin(ada));
      assert.isEmpty(yield* titles.pipe(Desk.asAdmin(ada)));
      yield* operation(Todos.change(id, { status: "pending" })).pipe(Desk.asAdmin(ada));
      const [entry] = (yield* inquiry(Todos.list({})).pipe(Desk.asAdmin(ada))).entries;
      assert(entry !== undefined);
      World.isWith(entry, { title: "Call", text: "In the morning.", status: "pending" });
      assert.strictEqual(
        yield* Desk.answerOf(operation(Todos.change(TodoId.make(ada), { status: "done" })).pipe(Desk.asAdmin(ada))),
        "NotFound",
      );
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
