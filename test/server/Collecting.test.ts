/** What wsctl takes out of the mailboxes of the departments, and what it leaves there. */
import { assert, layer } from "@effect/vitest";
import { Array, Duration, Effect, Option, Redacted, Ref } from "effect";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";

import type { MailAccountId } from "#domain/Ids";
import { Email, HostName } from "#domain/Text";
import * as Collecting from "#server/Collecting";
import * as Connections from "#server/Connections";
import { Database } from "#server/database/Database";
import * as Failures from "#server/Failures";
import * as Inbound from "#server/Inbound";
import * as Incoming from "#server/Incoming";
import { maxAttempts } from "#server/Jobs";
import * as MailAccounts from "#server/MailAccounts";
import { inquiry, known, operation } from "#server/Operation";
import * as Support from "#server/Support";
import * as Timeline from "#server/Timeline";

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
const hold = (held: ReadonlyArray<number>, hangsUp: boolean) =>
  World.Outside.use(({ mailbox }) => Ref.update(mailbox, (content) => ({ ...content, held, hangsUp })));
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
    secretEndsOn: null,
    secret: Redacted.make("password"),
  });
  yield* World.work;
  return { id, departmentId };
});

const view = (id: MailAccountId) => Effect.map(inquiry(MailAccounts.view(id)), (found) => found.account);
const subjects = Database.use(({ read }) => read.query.tickets.findMany({ orderBy: { id: "asc" } })).pipe(
  Effect.map(Array.map(({ subject }) => subject)),
);
const outcomes = Effect.map(inquiry(Incoming.list({})), ({ entries }) =>
  Array.map(entries, ({ outcome, reason }) => reason ?? outcome),
);

const page = (id: MailAccountId) => inquiry(Connections.mail(id));
/** How many of the logged mails came in through an account. */
const listed = (mailAccountId: MailAccountId) =>
  Effect.map(inquiry(Timeline.list({ kind: "Incoming", mailAccountId })), ({ entries }) => entries.length);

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

  test.effect("has a page that says what came today and how the reading goes", () =>
    Effect.gen(function* () {
      const { id } = yield* account;
      const other = yield* MailAccounts.add({
        address: Email.make("hello@host.example"),
        service: { _tag: "SendGrid" },
        departmentId: null,
        sends: false,
        secretEndsOn: null,
        secret: Redacted.make("key"),
      });
      const before = yield* page(id);
      const today = { received: 0, unread: 0, sent: 0 };
      World.isWith(before, { today, records: null, returned: 0 });
      assert.isNotNull(before.dueAt);
      assert.isNull((yield* page(other)).dueAt, "nobody reads it");

      yield* arrive(mail("One"), mail("", ""));
      yield* Collecting.collect(id);
      yield* fail(true);
      yield* Effect.exit(Collecting.collect(id));
      const { standing, today: seen } = yield* page(id);
      // Before it was saved the account was tried, and then its mailbox was read for the first time.
      World.isWith(yield* Effect.fromOption(Array.last(standing.days)), { worked: 3, failed: 1 });
      assert.strictEqual(standing.state, "failing");
      assert.deepStrictEqual(seen, { received: 2, unread: 1, sent: 0 });
      assert.deepStrictEqual((yield* page(other)).today, today);

      assert.deepStrictEqual([yield* listed(id), yield* listed(other)], [2, 0]);
    }),
  );

  test.effect("gives each mail once, even if it could not be deleted", () =>
    Effect.gen(function* () {
      const { id } = yield* account;
      yield* arrive(mail("One"));
      yield* keep(true);
      assert.include(yield* Effect.flip(Collecting.collect(id)), { reason: "Refused" }, "the staff are told");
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

  test.effect("goes on with the others if a mail cannot be filed, and tries that one again by itself", () =>
    Effect.gen(function* () {
      const { id: accountId } = yield* account;
      const sql = yield* SqlClient.SqlClient;
      yield* sql`alter table tickets add constraint whole check (subject <> 'Broken')`;
      yield* arrive(mail("Broken"), mail("Broken"), mail("One"));
      const rounds = Effect.forEach(Array.range(1, 6), () => Effect.andThen(TestClock.adjust("2 minutes"), tick));
      yield* rounds;
      yield* arrive(mail("Two"));
      yield* TestClock.adjust("2 minutes");
      yield* tick;
      assert.deepStrictEqual(yield* subjects, ["One", "Two"]);
      assert.deepStrictEqual(yield* left, [1, 2]);
      World.isWith(yield* view(accountId), { trouble: null });

      const broken = { _tag: "File", accountId, validity: 1n, uid: 1, size: mail("Broken").length } as const;
      yield* World.handle(broken, maxAttempts);
      const [failure] = (yield* inquiry(Failures.list({}))).entries;
      World.isWith(failure ?? {}, { task: "file", subject: desk, matter: { _tag: "MailAccount", id: accountId } });
      yield* sql`alter table tickets drop constraint whole`;
      yield* operation(Failures.retryAll({}));
      yield* World.work;
      yield* rounds;
      assert.deepStrictEqual(yield* subjects, ["One", "Two", "Broken"]);
      assert.deepStrictEqual(yield* left, [2]);
      // Somebody has deleted the other one there, so that nothing is left to do.
      yield* World.Outside.use(({ mailbox }) => Ref.update(mailbox, (content) => ({ ...content, mails: [] })));
      yield* World.handle({ ...broken, uid: 2 }, 1);
      yield* World.handle({ ...broken, uid: 2 }, 1);
      assert.deepStrictEqual((yield* inquiry(Failures.list({}))).entries, []);
    }),
  );

  for (const hangsUp of [false, true]) {
    const how = hangsUp ? "and hangs up instead" : "and still answers";
    test.effect(`goes on with the others if the server does not give one out, ${how}`, () =>
      Effect.gen(function* () {
        const { id } = yield* account;
        yield* arrive(mail("One"), mail("Two"));
        yield* hold([1], hangsUp);
        yield* Collecting.collect(id);
        yield* Collecting.collect(id);
        assert.deepStrictEqual([yield* subjects, yield* left], [["Two"], [1]]);
        World.isWith(yield* view(id), { trouble: null });
        yield* hold([], hangsUp);
        yield* World.work;
        yield* Collecting.collect(id);
        assert.deepStrictEqual([yield* subjects, yield* left], [["Two", "One"], []]);
      }),
    );
  }

  test.effect("is read as often as ever even if nothing can be deleted there", () =>
    Effect.gen(function* () {
      const { id } = yield* account;
      const round = Effect.andThen(TestClock.adjust("2 minutes"), tick);
      yield* keep(true);
      yield* arrive(mail("One"));
      yield* round;
      yield* round;
      yield* arrive(mail("Two"));
      yield* round;
      assert.deepStrictEqual(
        [yield* subjects, yield* left],
        [
          ["One", "Two"],
          [1, 2],
        ],
      );
      World.isWith(yield* view(id), { trouble: "Nothing is deleted here." });
      assert.lengthOf((yield* inquiry(Failures.list({}))).entries, 1, "the staff are told once");
      // One that stays keeps no other from being deleted.
      yield* keep(false);
      yield* hold([1], false);
      yield* round;
      assert.deepStrictEqual(yield* left, [1]);
      World.isWith(yield* view(id), { trouble: World.unreachable.detail });
    }),
  );

  test.effect("is read from the beginning if the account leads to another", () =>
    Effect.gen(function* () {
      const { departmentId, id } = yield* account;
      const { service } = yield* view(id);
      yield* keep(true);
      yield* arrive(mail("One"));
      yield* Effect.flip(Collecting.collect(id));
      const edit = (address: Email) =>
        MailAccounts.edit(id, { address, service, departmentId, sends: false, secretEndsOn: null });
      yield* edit(desk);
      yield* Effect.flip(Collecting.collect(id));
      assert.deepStrictEqual(yield* subjects, ["One"], "it is the same mailbox");
      yield* World.Outside.use(({ mailbox }) => Ref.update(mailbox, (content) => ({ ...content, mails: [] })));
      yield* arrive(mail("Two"));
      yield* keep(false);
      yield* edit(Email.make("other@host.example"));
      yield* Collecting.collect(id);
      assert.deepStrictEqual([yield* subjects, yield* left], [["One", "Two"], []]);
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
      yield* addAdmin("Ada", [], { notices: {} });
      yield* arrive(mail("One"));
      yield* Collecting.collect(id);
      yield* arrive(mail("My own", "Hello.", desk));
      yield* Collecting.collect(id);
      assert.deepStrictEqual(yield* subjects, ["One"]);
      assert.deepStrictEqual(yield* left, []);
      assert.deepStrictEqual(yield* letters, []);
    }),
  );

  test.effect("is read for the department that takes the place of its own", () =>
    Effect.gen(function* () {
      const { departmentId } = yield* account;
      yield* arrive(mail("One"));
      const successor = yield* addDepartment("Sales");
      World.isWith(yield* inquiry(Support.departmentUses(departmentId)), { addresses: [desk] });
      yield* operation(Support.removeDepartment(departmentId, { successor }));
      yield* TestClock.adjust(Duration.minutes(5));
      yield* tick;
      assert.deepStrictEqual(yield* left, []);
      const { read } = yield* Database;
      assert.strictEqual((yield* known(read.query.tickets.findFirst())).departmentId, successor);
    }),
  );
});
