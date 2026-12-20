/** What wsctl takes out of the mailboxes of the departments, and what it leaves there. */
import { assert, layer } from "@effect/vitest";
import { Array, Duration, Effect, Option, Redacted, Ref } from "effect";
import { TestClock } from "effect/testing";

import type { MailAccountId } from "#domain/Ids";
import { Email, HostName } from "#domain/Text";
import * as Collecting from "#server/Collecting";
import { Database } from "#server/database/Database";
import * as Inbound from "#server/Inbound";
import * as Incoming from "#server/Incoming";
import * as MailAccounts from "#server/MailAccounts";
import { inquiry, known, operation } from "#server/Operation";
import * as Support from "#server/Support";

import { addAdmin, addDepartment, telling } from "../support/desk.ts";
import { letters } from "../support/mail.ts";
import * as World from "../support/world.ts";

const desk = Email.make("desk@host.example");
const bo = Email.make("bo@example.net");
const encoder = new TextEncoder();

const mail = (subject: string, body = "Nothing arrives.", from: string = bo) =>
  encoder.encode(`From: ${from}\r\nTo: somebody@example.com\r\nSubject: ${subject}\r\n\r\n${body}`);

/** Puts mails into the mailbox, with numbers that follow each other. */
const arrive = (...mails: ReadonlyArray<Uint8Array>) =>
  World.Outside.use(({ mailbox }) =>
    Ref.update(mailbox, (content) => {
      const last = Option.match(Array.last(content.mails), { onNone: () => 0, onSome: ({ uid }) => uid });
      return {
        ...content,
        mails: [...content.mails, ...Array.map(mails, (bytes, index) => ({ uid: last + index + 1, bytes }))],
      };
    }),
  );
const keep = (keeps: boolean) =>
  World.Outside.use(({ mailbox }) => Ref.update(mailbox, (content) => ({ ...content, keeps })));
const left = World.Outside.use(({ mailbox }) =>
  Effect.map(Ref.get(mailbox), ({ mails }) => Array.map(mails, ({ uid }) => uid)),
);
const fail = (isSo: boolean) =>
  World.Outside.use(({ trouble }) => Ref.set(trouble, isSo ? World.unreachable : undefined));

/** An account whose mailbox is read for a department. */
const account = Effect.gen(function* () {
  const departmentId = yield* addDepartment("Desk");
  const id = yield* MailAccounts.add({
    address: desk,
    service: {
      _tag: "Password",
      username: "",
      imap: { hostname: HostName.make("imap.host.example"), port: null, encryption: "implicit" },
      smtp: null,
    },
    departmentId,
    sends: false,
    secret: Redacted.make("password"),
  });
  yield* World.work;
  return { id, departmentId };
});

const view = (id: MailAccountId) => inquiry(MailAccounts.view(id));
const subjects = Database.use(({ read }) => read.query.tickets.findMany({ orderBy: { id: "asc" } })).pipe(
  Effect.map(Array.map(({ subject }) => subject)),
);
const outcomes = Effect.map(Incoming.list({}), ({ entries }) =>
  Array.map(entries, ({ outcome, reason }) => reason ?? outcome),
);

/** What a minute brings. */
const tick = Effect.andThen(Collecting.order, World.work);

layer(World.layer, { buildPerTest: true })("A mailbox", (test) => {
  test.effect("is emptied into its department, whoever the mails were written to", () =>
    Effect.gen(function* () {
      const { departmentId, id } = yield* account;
      yield* arrive(mail("One"), mail("Two"), mail("Three"));
      yield* tick;
      assert.deepStrictEqual(yield* subjects, [], "it was looked at just now");
      yield* TestClock.adjust(Duration.minutes(2));
      yield* tick;
      assert.deepStrictEqual(yield* subjects, ["One", "Two"]);
      // There was more, so nobody waits for it.
      yield* tick;
      assert.deepStrictEqual(yield* subjects, ["One", "Two", "Three"]);
      assert.deepStrictEqual(yield* left, []);
      const { read } = yield* Database;
      const ticket = yield* known(read.query.tickets.findFirst());
      assert.strictEqual(ticket.departmentId, departmentId);
      assert.isNotNull((yield* view(id)).readAt);
    }),
  );

  test.effect("gives each mail once, even if it could not be deleted", () =>
    Effect.gen(function* () {
      const { id } = yield* account;
      yield* arrive(mail("One"));
      yield* keep(true);
      yield* Collecting.collect(id);
      assert.deepStrictEqual([yield* subjects, yield* left], [["One"], [1]]);
      World.isWith(yield* view(id), { trouble: "Nothing is deleted here." });
      yield* keep(false);
      yield* Collecting.collect(id);
      assert.deepStrictEqual([yield* subjects, yield* left], [["One"], []]);
      World.isWith(yield* view(id), { trouble: null });

      // Numbers begin anew if a mailbox is made again.
      yield* World.Outside.use(({ mailbox }) => Ref.set(mailbox, { validity: 2n, mails: [], keeps: false }));
      yield* arrive(mail("Two"));
      yield* Collecting.collect(id);
      assert.deepStrictEqual(yield* subjects, ["One", "Two"]);
    }),
  );

  test.effect("is asked less and less often if it does not answer, and the staff are told", () =>
    Effect.gen(function* () {
      const { id } = yield* account;
      yield* fail(true);
      const ends = yield* Effect.forEach(Array.range(1, 6), () =>
        Effect.map(Effect.exit(Collecting.collect(id)), ({ _tag }) => _tag),
      );
      assert.deepStrictEqual(ends, ["Success", "Success", "Success", "Success", "Failure", "Success"]);
      World.isWith(yield* view(id), { trouble: World.unreachable.detail });
      yield* fail(false);
      yield* arrive(mail("One"));
      yield* TestClock.adjust(Duration.minutes(59));
      yield* tick;
      assert.deepStrictEqual(yield* subjects, []);
      yield* TestClock.adjust(Duration.minutes(1));
      yield* tick;
      assert.deepStrictEqual(yield* subjects, ["One"]);
      World.isWith(yield* view(id), { trouble: null });
    }),
  );

  test.effect("gives back what is of no use, but never again and again", () =>
    Effect.gen(function* () {
      const { id } = yield* account;
      const huge = new Uint8Array(Inbound.largestMessage + 1).fill(97);
      huge.set(mail("Huge"));
      yield* arrive(huge);
      const collect = telling(Collecting.collect(id));
      assert.deepStrictEqual(yield* collect, [`MailRefused to ${bo}`]);
      assert.deepStrictEqual([yield* subjects, yield* outcomes, yield* left], [[], ["too_large"], []]);

      const more = Effect.andThen(arrive(mail("", "")), collect);
      assert.lengthOf(yield* more, 1);
      assert.lengthOf(yield* more, 1);
      assert.lengthOf(yield* more, 0);
      yield* arrive(mail("", "", "eve@example.net\r\nReturn-Path: <>"));
      assert.lengthOf(yield* collect, 0);
    }),
  );

  test.effect("is never written to by wsctl itself", () =>
    Effect.gen(function* () {
      const { id } = yield* account;
      yield* addAdmin("Ada", [], { notices: [] });
      yield* arrive(mail("One"));
      yield* Collecting.collect(id);
      yield* arrive(mail("My own", "Hello.", desk));
      yield* Collecting.collect(id);
      assert.deepStrictEqual(yield* subjects, ["One"]);
      assert.deepStrictEqual(yield* left, []);
      assert.deepStrictEqual(yield* letters, []);
    }),
  );

  test.effect("is not read without a department", () =>
    Effect.gen(function* () {
      const { departmentId } = yield* account;
      yield* arrive(mail("One"));
      yield* operation(Support.removeDepartment(departmentId, {}));
      yield* TestClock.adjust(Duration.minutes(5));
      yield* tick;
      assert.deepStrictEqual(yield* left, [1]);
    }),
  );
});
