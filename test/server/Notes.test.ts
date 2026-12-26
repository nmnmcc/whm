/** What staff write down: who reads and changes it, what it said before, and the boxes in it. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Struct } from "effect";

import type { AdminId, CustomerId, RoleId, StaffNoteId, StaffNoteVersionId } from "#domain/Ids";
import type { StaffNoteFilter, StaffNoteInput } from "#domain/Notes";
import type { Permission } from "#domain/Permission";
import { Database } from "#server/database/Database";
import * as Erasure from "#server/Erasure";
import * as Notes from "#server/Notes";
import { inquiry, operation } from "#server/Operation";
import * as Staff from "#server/Staff";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const note = (title: string, values: Partial<StaffNoteInput> = {}): StaffNoteInput => ({
  title,
  text: "Text",
  reader: { _tag: "Everyone" },
  readersChange: false,
  pinned: false,
  about: null,
  ...values,
});

const addRole = (name: string, permissions: ReadonlyArray<Permission> = ["support"]) =>
  operation(Staff.addRole({ name, permissions, leavesOut: [] }));
const addClerk = (name: string, roleId: RoleId) => Desk.addAdmin(name, [], { roleId });

/** What somebody has in the list, by its title. */
const listed = (admin: AdminId, filter: StaffNoteFilter = {}) =>
  inquiry(Notes.list(filter)).pipe(
    Desk.asAdmin(admin),
    Effect.map(({ entries }) => Array.map(entries, Struct.get("title"))),
  );
const see = (admin: AdminId, id: StaffNoteId) => inquiry(Notes.view(id)).pipe(Desk.asAdmin(admin));

layer(World.layer, { buildPerTest: true })("Notes of staff", (test) => {
  test.effect("are read by those that they are for, and changed by them only if they say so", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const support = yield* addRole("Support");
      const sales = yield* addRole("Sales");
      const grace = yield* addClerk("Grace", support);
      const kim = yield* addClerk("Kim", sales);
      const reader = { _tag: "Role", roleId: support } as const;
      const id = yield* operation(Notes.add(note("Restart", { reader }))).pipe(Desk.asAdmin(ada));
      const change = (admin: AdminId, values: Partial<StaffNoteInput>) =>
        Desk.answerOf(operation(Notes.edit(id, note("Restart", { reader, ...values }))).pipe(Desk.asAdmin(admin)));

      World.isWith(yield* see(grace, id), { title: "Restart", right: "read", reader });
      const write = (admin: AdminId, text: string) =>
        Desk.answerOf(operation(Notes.write(id, { title: "Restart", text })).pipe(Desk.asAdmin(admin)));
      assert.strictEqual(yield* write(grace, "Mail first."), "note_not_yours");
      assert.strictEqual(yield* Desk.answerOf(see(kim, id)), "NotFound");
      assert.strictEqual(yield* write(kim, "Mail first."), "NotFound");
      assert.deepStrictEqual(yield* listed(kim), []);

      assert.strictEqual(yield* change(ada, { readersChange: true }), "done");
      assert.strictEqual(yield* write(grace, "Mail first."), "done");
      World.isWith(yield* see(grace, id), { text: "Mail first.", right: "write", reader, readersChange: true });
      // A role that a note is for stays, as nobody could read the note any more.
      assert.strictEqual(yield* Desk.answerOf(operation(Staff.removeRole(support))), "in_use");
    }),
  );

  test.effect("stay with their author, whoever else may write in them", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const support = yield* addRole("Support");
      const author = yield* addClerk("Grace", support);
      const kim = yield* addClerk("Kim", support);
      const shared = note("Duty", { text: "- [ ] Lock the door", readersChange: true });
      const box = { box: 0, title: "Lock the door", isTicked: true };
      const id = yield* operation(Notes.add(shared)).pipe(Desk.asAdmin(author));
      const answers = (admin: AdminId) => {
        const answer = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
          Desk.answerOf(operation(effect).pipe(Desk.asAdmin(admin)));
        return Effect.all([
          answer(Notes.edit(id, { ...shared, reader: { _tag: "Self" } })),
          answer(Notes.edit(id, { ...shared, readersChange: false })),
          answer(Notes.pin(id, true)),
          answer(Notes.remove(id)),
        ]);
      };
      assert.deepStrictEqual(yield* answers(kim), Array.replicate("note_not_yours", 4));
      yield* operation(Notes.tick(id, box)).pipe(Desk.asAdmin(kim));
      World.isWith(yield* see(kim, id), {
        text: "- [x] Lock the door",
        right: "write",
        reader: shared.reader,
        readersChange: true,
        pinned: false,
      });
      World.isWith(yield* see(ada, id), { right: "all" });
      assert.deepStrictEqual(yield* answers(author), Array.replicate("done", 4));
      const other = yield* operation(Notes.add(shared)).pipe(Desk.asAdmin(author));
      assert.strictEqual(yield* Desk.answerOf(operation(Notes.remove(other)).pipe(Desk.asAdmin(ada))), "done");
    }),
  );

  test.effect("are a matter of whoever writes them for themselves", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const clerks = yield* addRole("Clerks");
      const grace = yield* addClerk("Grace", clerks);
      const kim = yield* addClerk("Kim", clerks);
      const reader = { _tag: "Self" } as const;
      const id = yield* operation(Notes.add(note("Ask for more pay", { reader }))).pipe(Desk.asAdmin(grace));
      yield* operation(Notes.add(note("Holidays"))).pipe(Desk.asAdmin(ada));

      assert.deepStrictEqual(yield* listed(grace), ["Holidays", "Ask for more pay"]);
      assert.deepStrictEqual(yield* listed(kim), ["Holidays"]);
      assert.deepStrictEqual(yield* listed(kim, { author: grace }), []);
      // Whoever may do everything reads it, and gets it only by asking for it.
      assert.deepStrictEqual(yield* listed(ada), ["Holidays"]);
      assert.deepStrictEqual(yield* listed(ada, { author: grace }), ["Ask for more pay"]);
      World.isWith(yield* inquiry(Notes.list({})).pipe(Desk.asAdmin(grace)), { counts: { others: 1, author: 1 } });
      assert.deepStrictEqual(yield* listed(grace, { readers: "author" }), ["Ask for more pay"]);
      assert.deepStrictEqual(yield* listed(grace, { readers: "others" }), ["Holidays"]);

      // The log is read by others, so it says nothing of it, and nothing of what it says once nobody else reads it.
      const told = Effect.gen(function* () {
        const { read } = yield* Database;
        const found = yield* read.query.activities.findMany({ orderBy: { id: "asc" } });
        return Array.flatMap(found, ({ activity }) =>
          "record" in activity && "name" in activity && activity.record === "staffNote" ? [activity.name] : [],
        );
      });
      assert.deepStrictEqual(yield* told, ["Holidays"]);
      yield* operation(Notes.edit(id, note("Shared"))).pipe(Desk.asAdmin(grace));
      yield* operation(Notes.edit(id, note("Hidden", { reader }))).pipe(Desk.asAdmin(grace));
      yield* operation(Notes.remove(id)).pipe(Desk.asAdmin(grace));
      assert.deepStrictEqual(yield* told, ["Holidays", "Shared", "Shared"]);
    }),
  );

  test.effect("keep what they said before", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const bo = yield* Desk.addAdmin("Bo");
      const id = yield* operation(Notes.add(note("Duty", { text: "Ada" }))).pipe(Desk.asAdmin(ada));
      yield* operation(Notes.edit(id, note("Duty", { text: "Bo" }))).pipe(Desk.asAdmin(bo));
      // It says the same, so this is no version.
      yield* operation(Notes.edit(id, note("Duty", { text: "Bo", pinned: true }))).pipe(Desk.asAdmin(ada));
      const { text, versions } = yield* see(ada, id);
      assert.strictEqual(text, "Bo");
      assert.deepStrictEqual(
        Array.map(versions, ({ editor }) => editor.name),
        ["Bo", "Ada"],
      );
      const [latest, former] = versions;
      assert(latest !== undefined && former !== undefined);
      World.isWith(yield* inquiry(Notes.version(id, latest.id)).pipe(Desk.asAdmin(ada)), {
        text: "Bo",
        before: { title: "Duty", text: "Ada" },
      });
      World.isWith(yield* inquiry(Notes.version(id, former.id)).pipe(Desk.asAdmin(ada)), { text: "Ada", before: null });
      // One of another note is not there.
      const other = yield* operation(Notes.add(note("Keys"))).pipe(Desk.asAdmin(ada));
      assert.strictEqual(
        yield* Desk.answerOf(inquiry(Notes.version(other, latest.id)).pipe(Desk.asAdmin(ada))),
        "NotFound",
      );
    }),
  );

  test.effect("do not tell those who only read them what they said before", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const support = yield* addRole("Support");
      const grace = yield* addClerk("Grace", support);
      const kim = yield* addClerk("Kim", support);
      const alone = note("Shifts", { text: "Kim comes late.", reader: { _tag: "Self" } });
      const shared = note("Shifts", { text: "Kim begins at ten." });
      const id = yield* operation(Notes.add(alone)).pipe(Desk.asAdmin(grace));
      yield* operation(Notes.edit(id, shared)).pipe(Desk.asAdmin(grace));
      const [latest, former] = (yield* see(grace, id)).versions;
      assert(latest !== undefined && former !== undefined);
      const versionFor = (admin: AdminId, version: StaffNoteVersionId) =>
        Desk.answerOf(inquiry(Notes.version(id, version)).pipe(Desk.asAdmin(admin)));

      World.isWith(yield* see(kim, id), { text: "Kim begins at ten.", versions: [] });
      // The latest one has beside it what was there before.
      assert.strictEqual(yield* versionFor(kim, latest.id), "NotFound");
      assert.strictEqual(yield* versionFor(kim, former.id), "NotFound");
      assert.strictEqual(yield* versionFor(ada, former.id), "done");

      yield* operation(Notes.edit(id, { ...shared, readersChange: true })).pipe(Desk.asAdmin(grace));
      assert.lengthOf((yield* see(kim, id)).versions, 2);
      assert.strictEqual(yield* versionFor(kim, former.id), "done");
    }),
  );

  test.effect("have boxes, which are ticked in the text that is there by then", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const text = "For the holidays:\n\n- [x] Automatic reply\n- [ ] Access for **Grace**\n";
      const id = yield* operation(Notes.add(note("Duty", { text }))).pipe(Desk.asAdmin(ada));
      const tick = (box: number, title: string, isTicked = true) =>
        Desk.answerOf(operation(Notes.tick(id, { box, title, isTicked })).pipe(Desk.asAdmin(ada)));
      assert.strictEqual(yield* tick(1, "Access for Grace"), "done");
      assert.strictEqual(yield* tick(0, "Automatic reply", false), "done");
      assert.strictEqual(yield* tick(0, "Access for Grace"), "NotFound");
      const seen = yield* see(ada, id);
      assert.strictEqual(seen.text, "For the holidays:\n\n- [ ] Automatic reply\n- [x] Access for **Grace**\n");
      assert.deepStrictEqual(seen.boxes, { ticked: 1, all: 2 });
      assert.lengthOf(seen.versions, 1);
    }),
  );

  test.effect("come with the pinned ones first, then those saved last, and in parts", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      yield* Effect.gen(function* () {
        const [first] = yield* Effect.forEach(Array.range(1, 52), (number) =>
          operation(Notes.add(note(`Note ${number}`))),
        );
        const last = yield* operation(Notes.add(note("Last")));
        yield* operation(Notes.edit(first, note("Changed")));
        const { entries } = yield* inquiry(Notes.list({ search: "note 30" }));
        assert.lengthOf(entries, 1);
        yield* Effect.forEach(entries, ({ id }) => operation(Notes.pin(id, true)));
        const begin = yield* inquiry(Notes.list({}));
        assert.deepStrictEqual(Array.map(Array.take(begin.entries, 4), Struct.get("title")), [
          "Note 30",
          "Changed",
          "Last",
          "Note 52",
        ]);
        assert.isFalse(begin.isLast);
        const rest = yield* inquiry(
          Notes.list({
            before: Array.lastNonEmpty(Array.appendAll([last], Array.map(begin.entries, Struct.get("id")))),
          }),
        );
        assert.isTrue(rest.isLast);
        assert.deepStrictEqual(Array.map(rest.entries, Struct.get("title")), ["Note 4", "Note 3", "Note 2"]);
        // What a note said before is not found any more.
        assert.strictEqual((yield* inquiry(Notes.list({ search: "note" }))).counts.others, 51);
      }).pipe(Desk.asAdmin(ada));
    }),
  );

  test.effect("are found at the record that they are about, and go with it", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const billing = yield* addRole("Billing", ["billing"]);
      const clerk = yield* addClerk("Kim", billing);
      const { id: customerId } = yield* World.addCustomer();
      const about = { _tag: "Customer", id: customerId } as const;
      const id = yield* operation(Notes.add(note("Pays in cash", { about }))).pipe(Desk.asAdmin(ada));
      yield* operation(Notes.add(note("Holidays"))).pipe(Desk.asAdmin(ada));
      const of = (customer: CustomerId) => listed(ada, { about: customer });
      assert.deepStrictEqual(yield* of(customerId), ["Pays in cash"]);
      assert.deepStrictEqual(yield* listed(ada, { kind: "Customer" }), ["Pays in cash"]);
      assert.deepStrictEqual(yield* listed(ada, { kind: "Server" }), []);
      assert.strictEqual((yield* see(ada, id)).about?._tag, "Customer");
      // Whoever may not see customers reads the note, but not whom it is about.
      assert.isNull((yield* see(clerk, id)).about);
      yield* World.onAccount(customerId, Erasure.erase(true));
      assert.deepStrictEqual(yield* listed(ada), ["Holidays"]);
    }),
  );
});
