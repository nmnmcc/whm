import { assert, describe, it } from "@effect/vitest";
import { Array, Effect, Option, Record, Redacted } from "effect";

import * as Imap from "../support/imap.ts";

const token = { _tag: "Token", secret: Redacted.make("token") } as const;
const password = { _tag: "Password", secret: Redacted.make("pass word") } as const;
const mailbox = { user: "help@example.com", secret: "pass word", mails: { 4: "From: a\r\n\r\nHello", 9: "Second" } };

const failure = <A, E, R>(effect: Effect.Effect<A, E, R>) => Effect.flip(Effect.scoped(effect));

describe("Imap", () => {
  it.live("reads mails, the oldest first, and deletes only the one it is told to", () =>
    Effect.gen(function* () {
      const { left, opened } = yield* Imap.open(mailbox, password);
      assert.strictEqual(opened.validity, 77n);
      const both = [
        { uid: 4, size: 16 },
        { uid: 9, size: 6 },
      ];
      assert.deepStrictEqual(yield* opened.besides([]), { mails: both, isMore: false, gone: [] });
      assert.deepStrictEqual(yield* opened.besides([4]), { mails: Array.drop(both, 1), isMore: false, gone: [] });
      assert.deepStrictEqual(yield* opened.besides([2, 4, 9]), { mails: [], isMore: false, gone: [2] });
      const read = (uid: number, bytes: number) =>
        Effect.map(
          opened.read(uid, bytes),
          Option.map((text) => new TextDecoder().decode(text)),
        );
      assert.deepStrictEqual(yield* read(4, 1000), Option.some("From: a\r\n\r\nHello"));
      assert.deepStrictEqual(yield* read(4, 7), Option.some("From: a"));
      yield* opened.remove(4);
      assert.deepStrictEqual(yield* left, ["9"]);
    }).pipe(Effect.scoped),
  );

  it.live("is let in with a token", () =>
    Effect.gen(function* () {
      const { opened } = yield* Imap.open({ ...mailbox, secret: "token", mails: {} }, token);
      assert.deepStrictEqual(yield* opened.besides([]), { mails: [], isMore: false, gone: [] });
    }).pipe(Effect.scoped),
  );

  it.live("does not take everything out of a full mailbox at once", () =>
    Effect.gen(function* () {
      const mails = Record.fromEntries(Array.map(Array.range(1, 60), (uid) => [`${uid}`, "Hello"]));
      const { opened } = yield* Imap.open({ ...mailbox, mails }, password);
      const first = yield* opened.besides([]);
      assert.lengthOf(first.mails, 50);
      assert.isTrue(first.isMore);
      // What is known takes no place from the others.
      const others = yield* opened.besides(Array.map(first.mails, ({ uid }) => uid));
      assert.deepStrictEqual([others.mails.length, others.isMore], [10, false]);
    }).pipe(Effect.scoped),
  );

  it.live("says of a mail that it is gone, or that the server does not give it out while it still answers", () =>
    Effect.gen(function* () {
      const { opened } = yield* Imap.open({ ...mailbox, broken: [9] }, password);
      assert.deepStrictEqual(yield* opened.read(5, 1000), Option.none());
      assert.include(yield* Effect.flip(opened.read(9, 1000)), { reason: "Unreachable", detail: "Cannot read it" });
      assert.isTrue(yield* opened.isOpen);
      assert.isTrue(Option.isSome(yield* opened.read(4, 1000)));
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
