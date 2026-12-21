import { assert, layer } from "@effect/vitest";
import { Array, Effect, Struct } from "effect";

import type { NoteInput } from "#domain/CustomerNotes";
import type { AdminId, CustomerId } from "#domain/Ids";
import * as CustomerNotes from "#server/CustomerNotes";
import { inquiry } from "#server/Operation";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const write = (admin: AdminId, customerId: CustomerId, input: NoteInput) =>
  World.onAccount(customerId, CustomerNotes.add(input)).pipe(Desk.asAdmin(admin));

const textsOf = (notes: ReadonlyArray<{ readonly text: string }>) => Array.map(notes, Struct.get("text"));

layer(World.layer, { buildPerTest: true })("Notes about a customer", (test) => {
  test.effect("are kept with who wrote them, and those that stick come first", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const { id } = yield* World.addCustomer();
      yield* write(ada, id, { text: "Called about the invoice.", sticky: false });
      yield* write(ada, id, { text: "Pays only by bank transfer.", sticky: true });
      yield* write(ada, id, { text: "Wants a call back.", sticky: false });
      const notes = yield* inquiry(CustomerNotes.list(id));
      assert.deepStrictEqual(textsOf(notes), [
        "Pays only by bank transfer.",
        "Wants a call back.",
        "Called about the invoice.",
      ]);
      assert.deepStrictEqual(
        Array.map(notes, ({ author }) => author?.name),
        ["Ada", "Ada", "Ada"],
      );
      assert.deepStrictEqual(textsOf(yield* inquiry(CustomerNotes.sticky(id))), ["Pays only by bank transfer."]);
    }),
  );

  test.effect("mail whom they name, once, and never their author", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      yield* Desk.addAdmin("Grace");
      yield* Desk.addAdmin("Alan");
      const { id } = yield* World.addCustomer();
      const first = yield* Desk.telling(
        write(ada, id, { text: "@Grace, @Ada: please check the domain.", sticky: false }),
      );
      assert.deepStrictEqual(first, ["StaffNoteMention to Person"]);
      const [note] = yield* inquiry(CustomerNotes.list(id));
      assert.isDefined(note);
      const changed = yield* Desk.telling(
        World.onAccount(
          id,
          CustomerNotes.edit(note.id, { text: "@Grace, @Alan: please check the domain.", sticky: true }),
        ).pipe(Desk.asAdmin(ada)),
      );
      // Grace knows already.
      assert.deepStrictEqual(changed, ["StaffNoteMention to Person"]);
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("StaffNoteMention"), 2);
    }),
  );

  test.effect("belong to their customer", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const { id } = yield* World.addCustomer();
      const { id: other } = yield* World.addCustomer("Grace Hopper");
      const noteId = yield* write(ada, id, { text: "Prefers mails.", sticky: true });
      assert.strictEqual(yield* Desk.answerOf(World.onAccount(other, CustomerNotes.remove(noteId))), "NotFound");
      assert.strictEqual(
        yield* Desk.answerOf(World.onAccount(other, CustomerNotes.edit(noteId, { text: "Mine", sticky: false }))),
        "NotFound",
      );
      yield* World.onAccount(id, CustomerNotes.remove(noteId));
      assert.deepStrictEqual(yield* inquiry(CustomerNotes.list(id)), []);
    }),
  );
});
