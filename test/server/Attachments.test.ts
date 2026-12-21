import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Deferred, Effect, Fiber, Stream, String } from "effect";

import { Email } from "#domain/Text";
import * as Attachments from "#server/Attachments";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { refuse } from "#server/Ledger";
import { operation } from "#server/Operation";
import * as Stores from "#server/stores/Stores";
import * as Support from "#server/Support";

import { addDepartment, answerOf, stored, upload } from "../support/desk.ts";
import * as World from "../support/world.ts";

const nothing = () => Effect.void;

const sent = (...uploads: ReadonlyArray<Attachments.Upload>) =>
  answerOf(Attachments.withFiles(uploads, nothing, "attachments"));

layer(World.layer, { buildPerTest: true })("Attachments", (test) => {
  test.effect("gives back what was written, under the name that its sender gave it", () =>
    Effect.gen(function* () {
      const files = yield* Attachments.withFiles([upload("grüße (1).txt", "hello")], Effect.succeed, "attachments");
      const [file] = yield* Effect.forEach(files, Attachments.sending);
      assert.isDefined(file);
      assert.strictEqual(yield* Stream.mkString(Stream.decodeText(file.content)), "hello");
      World.isWith(file, {
        name: "grüße (1).txt",
        size: 5,
        mediaType: "text/plain",
        disposition: "attachment; filename*=UTF-8''gr%C3%BC%C3%9Fe%20%281%29.txt",
      });
    }),
  );

  test("takes no path, control character or change of direction from a name", () => {
    assert.strictEqual(Attachments.cleanName("../../etc/cron.d/job.txt"), "job.txt");
    assert.strictEqual(Attachments.cleanName("C:\\Users\\ada\\shot.png"), "shot.png");
    assert.strictEqual(Attachments.cleanName("a\r\nSet-Cookie: b\0.png"), "aSet-Cookie: b.png");
    assert.strictEqual(Attachments.cleanName("invoice\u202Egnp.exe"), "invoicegnp.exe");
    assert.isTrue(String.endsWith(".png")(Attachments.cleanName(`${String.repeat(5000)("é")}.png`)));
  });

  test.effect("keeps nothing of a message that is refused", () =>
    Effect.gen(function* () {
      yield* World.setRules({ attachmentMegabytes: 1, attachmentTypes: [".png"] });
      const large = { name: "b.png", content: Stream.take(Stream.forever(Stream.make(new Uint8Array(65_536))), 17) };
      const small = upload("a.png");
      assert.strictEqual(yield* sent(small, large), "attachment_refused");
      assert.strictEqual(yield* sent(small, upload("b.png.exe")), "attachment_refused");
      assert.strictEqual(yield* sent(small, upload("png")), "attachment_refused");
      assert.strictEqual(yield* sent(...Array.replicate(small, 11)), "attachments_too_many");
      assert.deepStrictEqual(yield* stored, []);
      assert.strictEqual(yield* sent(...Array.replicate(small, 10)), "done");
      assert.lengthOf(yield* stored, 10);
    }),
  );

  test.effect("removes the files if the operation fails, dies or never begins", () =>
    Effect.gen(function* () {
      const files = [upload("a.png"), upload("b.png")];
      yield* answerOf(Attachments.withFiles(files, () => operation(refuse("department_closed")), "attachments"));
      yield* Effect.exit(Attachments.withFiles(files, () => Effect.die("broken"), "attachments"));
      assert.deepStrictEqual(yield* stored, []);

      const begun = yield* Deferred.make<void>();
      const stuck = {
        name: "c.png",
        content: Stream.fromEffect(Deferred.succeed(begun, undefined)).pipe(Stream.flatMap(() => Stream.never)),
      };
      const visitor = yield* Effect.forkChild(Attachments.withFiles([upload("a.png"), stuck], nothing, "attachments"));
      yield* Deferred.await(begun);
      yield* Fiber.interrupt(visitor);
      assert.deepStrictEqual(yield* stored, []);
    }),
  );

  test.effect("keeps the files of an operation that succeeded although the visitor left", () =>
    Effect.gen(function* () {
      const begun = yield* Deferred.make<void>();
      const ended = yield* Deferred.make<void>();
      const visitor = yield* Effect.forkChild(
        Attachments.withFiles(
          [upload("a.png")],
          () => Effect.andThen(Deferred.succeed(begun, undefined), Deferred.await(ended)),
          "attachments",
        ),
      );
      yield* Deferred.await(begun);
      const leaving = yield* Effect.forkChild(Fiber.interrupt(visitor));
      yield* Effect.yieldNow;
      yield* Deferred.succeed(ended, undefined);
      yield* Fiber.join(leaving);
      assert.lengthOf(yield* stored, 1);
    }),
  );

  test.effect("sweeps out files without a record, but not those that were just written", () =>
    Effect.gen(function* () {
      const departmentId = yield* addDepartment("Support");
      const guest = { name: "Ada", email: Email.make("ada@example.com"), language: "en" } as const;
      const question = {
        ...guest,
        departmentId,
        subject: "Help",
        message: "Please",
        priority: "low",
        answers: {},
      } as const;
      const open = Support.openAsGuest(question, [upload("a.png")]);
      const { id } = yield* open;
      yield* open;
      assert.lengthOf(yield* stored, 2);
      yield* operation(Writer.use((writer) => writer.delete(tables.tickets).where(eq(tables.tickets.id, id))));
      yield* Stores.sweep;
      assert.lengthOf(yield* stored, 2);

      yield* World.setDay("2090-01-01");
      yield* Stores.sweep;
      assert.lengthOf(yield* stored, 1);
    }),
  );
});
