import { assert, describe, it } from "@effect/vitest";
import { Array, Effect, Record, Redacted } from "effect";

import * as Imap from "../support/imap.ts";

const token = { _tag: "Token", secret: Redacted.make("token") } as const;
const password = { _tag: "Password", secret: Redacted.make("pass word") } as const;
const mailbox = { user: "help@example.com", secret: "pass word", mails: { 4: "From: a\r\n\r\nHello", 9: "Second" } };

const failure = <A, E, R>(effect: Effect.Effect<A, E, R>) => Effect.flip(Effect.scoped(effect));

describe("Imap", () => {
  it.live("reads mails, the oldest first, and deletes only the one it is told to", () =>
    Effect.gen(function* () {
      const { left, opened } = yield* Imap.open(mailbox, password);
      assert.deepStrictEqual(
        { validity: opened.validity, waiting: opened.waiting, isMore: opened.isMore },
        {
          validity: 77n,
          waiting: [
            { uid: 4, size: 16 },
            { uid: 9, size: 6 },
          ],
          isMore: false,
        },
      );
      const read = (uid: number, bytes: number) =>
        Effect.map(opened.read(uid, bytes), (text) => new TextDecoder().decode(text));
      assert.strictEqual(yield* read(4, 1000), "From: a\r\n\r\nHello");
      assert.strictEqual(yield* read(4, 7), "From: a");
      yield* opened.remove(4);
      assert.deepStrictEqual(yield* left, ["9"]);
    }).pipe(Effect.scoped),
  );

  it.live("is let in with a token", () =>
    Effect.gen(function* () {
      const { opened } = yield* Imap.open({ ...mailbox, secret: "token", mails: {} }, token);
      assert.deepStrictEqual(opened.waiting, []);
    }).pipe(Effect.scoped),
  );

  it.live("does not take everything out of a full mailbox at once", () =>
    Effect.gen(function* () {
      const mails = Record.fromEntries(Array.map(Array.range(1, 60), (uid) => [`${uid}`, "Hello"]));
      const { opened } = yield* Imap.open({ ...mailbox, mails }, password);
      assert.lengthOf(opened.waiting, 50);
      assert.isTrue(opened.isMore);
    }).pipe(Effect.scoped),
  );

  it.live("says whether it was refused or not answered", () =>
    Effect.gen(function* () {
      const wrong = yield* failure(Imap.open(mailbox, { ...password, secret: Redacted.make("wrong") }));
      assert.include(wrong, { reason: "Refused", detail: "Invalid credentials" });
      const fixed = yield* failure(Imap.open({ ...mailbox, isReadOnly: true }, password));
      assert.strictEqual(fixed.reason, "Refused");
    }),
  );
});
