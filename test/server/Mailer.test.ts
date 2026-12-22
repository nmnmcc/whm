import { assert, describe, it } from "@effect/vitest";
import { Array, Effect, Option, Redacted } from "effect";
import { Base64 } from "effect/encoding";
import PostalMime from "postal-mime";

import { Email } from "#domain/Text";
import type { Letter, Route } from "#server/mail/Mailer";

import * as Smtp from "../support/smtp.ts";
import * as World from "../support/world.ts";

const letter: Letter = {
  id: "one",
  references: [],
  from: { name: "Müller & Söhne", address: null },
  to: { address: Email.make("ada@example.net"), name: "Ada, Countess <x@example.org>" },
  copies: [],
  recipient: Email.make("ada@example.net"),
  replyTo: null,
  language: "zh-Hant",
  subject: "您好",
  preview: "第一行",
  text: "第一行\n第二行\n.\n",
  html: "<p>第一行</p>",
  unsubscribe: null,
  enclosures: [],
};

/** What a program makes of the only letter that has arrived. */
const read = Effect.fnUntraced(function* (taken: Effect.Effect<ReadonlyArray<string>>) {
  const letters = yield* taken;
  assert.lengthOf(letters, 1);
  const mail = yield* Effect.promise(() => PostalMime.parse(Option.getOrThrow(Array.head(letters))));
  const header = (name: string) =>
    Option.getOrUndefined(
      Option.map(
        Array.findFirst(mail.headers, ({ key }) => key === name),
        ({ value }) => value,
      ),
    );
  return { mail, header };
});

/** How sending ends if the server answers like this. */
const outcome = (answers: Smtp.Answers) =>
  Effect.scoped(
    Effect.gen(function* () {
      const { mailer } = yield* Smtp.start(answers);
      const error = yield* Effect.flip(mailer.send(null, letter));
      return `${error.reason} ${error.detail}`;
    }),
  );

describe("Mailer", () => {
  it.live("sends letters that say that a machine wrote them, and to whom", () =>
    Effect.gen(function* () {
      const { mailer, taken } = yield* Smtp.start();
      yield* mailer.send(null, letter);
      const { header, mail } = yield* read(taken);
      World.isWith(mail, {
        messageId: "<one@example.com>",
        subject: "您好",
        from: { name: "Müller & Söhne", address: "wsctl@example.com" },
        to: [{ name: "Ada, Countess <x@example.org>", address: "ada@example.net" }],
      });
      assert.include(mail.text, "第一行\n第二行\n.");
      assert.include(mail.html, "<p>第一行</p>");
      assert.strictEqual(header("auto-submitted"), "auto-generated");
      assert.strictEqual(header("content-language"), "zh-Hant");
      for (const name of ["reply-to", "in-reply-to", "references", "list-unsubscribe", "list-unsubscribe-post"])
        assert.isUndefined(header(name), name);
    }),
  );

  it.live("sends what belongs to a conversation, how to end news, and files", () =>
    Effect.gen(function* () {
      const { mailer, taken } = yield* Smtp.start();
      yield* mailer.send(null, {
        ...letter,
        references: ["ticket.7", "answer.8"],
        replyTo: Email.make("help@example.com"),
        unsubscribe: new URL("https://my.example/api/unsubscribe/token"),
        enclosures: [{ name: "Rechnung 1.pdf", type: "application/pdf", content: new TextEncoder().encode("%PDF") }],
      });
      const { header, mail } = yield* read(taken);
      assert.strictEqual(header("in-reply-to"), "<ticket.7@example.com>");
      assert.strictEqual(header("references"), "<ticket.7@example.com> <answer.8@example.com>");
      assert.strictEqual(header("reply-to"), "help@example.com");
      assert.strictEqual(header("list-unsubscribe"), "<https://my.example/api/unsubscribe/token>");
      assert.strictEqual(header("list-unsubscribe-post"), "List-Unsubscribe=One-Click");
      World.isWith(mail.attachments[0], { filename: "Rechnung 1.pdf", mimeType: "application/pdf" });
    }),
  );

  it.live("names another sender and the copies, and sends a copy only to whom it is for", () =>
    Effect.gen(function* () {
      const { commands, mailer, taken } = yield* Smtp.start();
      yield* mailer.send(null, {
        ...letter,
        from: { name: "Sales", address: Email.make("sales@example.org") },
        copies: [Email.make("books@example.org")],
        recipient: Email.make("archive@example.org"),
      });
      const { header, mail } = yield* read(taken);
      assert.strictEqual(mail.from?.address, "sales@example.org");
      assert.strictEqual(mail.messageId, "<one@example.com>");
      assert.strictEqual(header("cc"), "books@example.org");
      assert.notInclude(header("to"), "archive");
      assert.isUndefined(header("bcc"));
      const said = Array.filter(yield* commands, (line) => /^(MAIL|RCPT)/.test(line));
      assert.deepStrictEqual(said, ["MAIL FROM:<wsctl@example.com>", "RCPT TO:<archive@example.org>"]);
    }),
  );

  it.live("does not let a line break into the header", () =>
    Effect.gen(function* () {
      const { mailer, taken } = yield* Smtp.start();
      yield* mailer.send(null, {
        ...letter,
        from: { name: "Ada\r\nBcc: one@example.org", address: null },
        to: { ...letter.to, name: "Ada\nBcc: two@example.org" },
        subject: "Hello\r\nBcc: three@example.org\r\n\r\nHello",
      });
      const { header, mail } = yield* read(taken);
      assert.isUndefined(header("bcc"));
      assert.lengthOf(mail.to ?? [], 1);
      assert.include(mail.text, "第一行");
    }),
  );

  it.live("sends from an account, and signs in there with its password or token", () =>
    Effect.gen(function* () {
      const { mailer, port, proofs, taken } = yield* Smtp.start();
      const route = (_tag: "Password" | "Token"): Route => ({
        from: Email.make("desk@example.org"),
        login: {
          hostname: "127.0.0.1",
          port,
          encryption: "none",
          as: { user: "desk", proof: { _tag, secret: Redacted.make("secret") } },
        },
      });
      yield* mailer.check(route("Password"));
      assert.isEmpty(yield* taken);
      yield* mailer.send(route("Token"), letter);
      const { mail } = yield* read(taken);
      assert.strictEqual(mail.messageId, "<one@example.org>");
      assert.strictEqual(mail.from?.address, "desk@example.org");
      assert.deepStrictEqual(yield* proofs, [
        `AUTH PLAIN ${Base64.encode("\0desk\0secret")}`,
        `AUTH XOAUTH2 ${Base64.encode("user=desk\u0001auth=Bearer secret\u0001\u0001")}`,
      ]);

      const { mailer: strict, port: other } = yield* Smtp.start({ AUTH: "535 5.7.8 Wrong password" });
      const { login, ...rest } = route("Password");
      World.isWith(yield* Effect.flip(strict.check({ ...rest, login: { ...login, port: other } })), {
        reason: "Refused",
        detail: "535 5.7.8 Wrong password",
      });
    }),
  );

  it.live("knows what may pass and what is for good", () =>
    Effect.gen(function* () {
      const outcomes = yield* Effect.all({
        nobody: outcome({ RCPT: "550 5.1.1 Nobody here" }),
        greylisted: outcome({ RCPT: "451 4.7.1 Come again later" }),
        spam: outcome({ letter: "554 5.7.1 This is spam" }),
        full: outcome({ letter: "452 4.3.1 No room" }),
        // These are about wsctl and not about the letter.
        sender: outcome({ MAIL: "550 5.7.1 Who are you?" }),
        place: outcome({ start: "554 Not from there" }),
      });
      assert.deepStrictEqual(outcomes, {
        nobody: "Refused 550 5.1.1 Nobody here",
        greylisted: "Unreachable 451 4.7.1 Come again later",
        spam: "Refused 554 5.7.1 This is spam",
        full: "Unreachable 452 4.3.1 No room",
        sender: "Unreachable 550 5.7.1 Who are you?",
        place: "Unreachable 554 Not from there",
      });
    }),
  );
});
