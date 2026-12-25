import { assert, layer } from "@effect/vitest";
import { Effect, Option, Redacted, Stream } from "effect";

import type { AdminId } from "#domain/Ids";
import { Email } from "#domain/Text";
import * as Attachments from "#server/Attachments";
import type { Upload } from "#server/Attachments";
import { operation } from "#server/Operation";
import * as Portraits from "#server/Portraits";
import * as Sessions from "#server/Sessions";

import { answerOf, upload } from "../support/desk.ts";
import * as World from "../support/world.ts";

const png = (name: string): Upload => ({
  name,
  content: Stream.make(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
});

const put = (adminId: AdminId, uploads: ReadonlyArray<Upload>) =>
  Attachments.withFiles(uploads, (files) => operation(Portraits.save(adminId, files)), "portraits");

layer(World.layer, { buildPerTest: true })("Pictures of staff", (test) => {
  test.effect("stand for an administrator, one at a time, and are seen by colleagues", () =>
    Effect.gen(function* () {
      const { id } = yield* World.installed({
        name: "Root",
        email: Email.make("root@example.com"),
        password: Redacted.make("correct horse battery staple"),
      });
      const token = yield* operation(Sessions.begin({ _tag: "Admin", id }, ["password"]));
      const pictureOf = Effect.map(
        Sessions.staffOf(token, ""),
        Option.flatMap(({ picture }) => Option.fromNullOr(picture)),
      );
      assert.isTrue(Option.isNone(yield* pictureOf));

      yield* put(id, [png("me.png")]);
      const first = Option.getOrThrow(yield* pictureOf);
      assert.strictEqual((yield* Portraits.sending(first)).type, "image/png");

      yield* put(id, [png("better.png")]);
      const second = Option.getOrThrow(yield* pictureOf);
      assert.notStrictEqual(second, first);
      assert.strictEqual(yield* answerOf(Portraits.sending(first)), "NotFound");

      assert.strictEqual(yield* answerOf(put(id, [upload("me.png", "<script>")])), "attachment_refused");
      assert.strictEqual(yield* answerOf(put(id, [])), "file_missing");
      assert.strictEqual(yield* answerOf(put(id, [png("a.png"), png("b.png")])), "attachments_too_many");
      assert.strictEqual(Option.getOrThrow(yield* pictureOf), second);

      yield* operation(Portraits.remove(id));
      assert.isTrue(Option.isNone(yield* pictureOf));
    }),
  );
});
