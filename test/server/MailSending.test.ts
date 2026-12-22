import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, Option, Redacted, Ref, Struct } from "effect";
import { TestClock } from "effect/testing";

import { MailId } from "#domain/Ids";
import { type MailAccountInput, MailWay } from "#domain/MailAccounts";
import { Email, HostName } from "#domain/Text";
import { Actor } from "#server/Actor";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Health from "#server/Health";
import { Mailer } from "#server/mail/Mailer";
import * as MailAccounts from "#server/MailAccounts";
import * as MailSending from "#server/MailSending";
import { inquiry, operation } from "#server/Operation";
import * as Settings from "#server/Settings";

import * as Post from "../support/mail.ts";
import * as World from "../support/world.ts";

const billing = Email.make("billing@example.com");
const own: MailAccountInput = {
  address: Email.make("hello@example.com"),
  service: {
    _tag: "Password",
    username: "",
    imap: null,
    smtp: { hostname: HostName.make("smtp.example.com"), port: null, encryption: "starttls" },
  },
  departmentId: null,
  sends: true,
  secret: Redacted.make("secret"),
};

const state = inquiry(MailSending.state);

/** As where nobody has named a mail server. */
const alone = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.flatMap(Mailer, (mailer) => Effect.provideService(effect, Mailer, { ...mailer, usual: null }));

const isMailDone = Effect.map(
  inquiry(Health.firstSteps),
  Array.some(({ isDone, step }) => step === "mail" && isDone),
);

/** What the log says of the switch. */
const switched = Database.use(({ read }) => read.query.activities.findMany({ orderBy: { id: "asc" } })).pipe(
  Effect.map(Array.map(Struct.get("activity"))),
  Effect.map(Array.filter(({ _tag }) => _tag === "MailsSwitched")),
);

const removeAll = Effect.gen(function* () {
  const accounts = yield* inquiry(MailAccounts.list);
  yield* Effect.forEach(accounts, ({ id }) => operation(MailAccounts.remove(id)));
});

/** Runs something as an administrator who has an address. */
const asGrace = Effect.map(Post.addAdmin({ email: Email.make("grace@example.com") }), ({ id }) =>
  Effect.provideService(Actor, { _tag: "Admin", id, ip: "", program: null }),
);

layer(Post.layer, { buildPerTest: true })("The sending of mails", (test) => {
  test.effect("takes the way of a mail account before that of the environment, and says where there is none", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(yield* alone(state), { way: { _tag: "Nowhere" }, on: true, sentAt: null, failed: 0 });
      assert.isFalse(yield* alone(isMailDone));
      const server = MailWay.make({ _tag: "Server", address: "mail.example.com:587", from: billing });
      assert.deepStrictEqual((yield* state).way, server);
      assert.isTrue(yield* isMailDone);

      const id = yield* MailAccounts.add(own);
      const way = { _tag: "Account", id, address: own.address, service: "Password", isOpen: true } as const;
      assert.deepStrictEqual((yield* state).way, way);
      assert.isTrue(yield* alone(isMailDone));

      // As long as nobody has consented, no mail gets away, even though the environment names a server.
      const { secret, ...edit } = own;
      yield* MailAccounts.edit(id, { ...edit, secret, service: { _tag: "Google", clientId: "wsctl" } });
      assert.deepStrictEqual((yield* state).way, { ...way, service: "Google", isOpen: false });
      assert.isFalse(yield* isMailDone);
    }),
  );

  test.effect("tells when the last mail left, and how many of the last week did not", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const welcome = (mail: MailId) => Post.deliver({ _tag: "Customer", id }, { _tag: "Welcome" }, mail);
      const sentAt = yield* DateTime.now;
      yield* welcome(Post.someMail);
      const { recipient } = yield* Post.onlyLetter;
      yield* TestClock.adjust("1 hour");
      yield* Post.answer(recipient, "Refused");
      yield* Effect.exit(welcome(MailId.make("6f0c1d2e-3b4a-7c5d-8e6f-7a8b9c0d1e30")));
      // The database has a clock of its own.
      const createdAt = yield* DateTime.now;
      yield* operation(Writer.use((writer) => writer.update(tables.emailLogs).set({ createdAt })));
      World.isWith(yield* state, { sentAt, failed: 1 });
      yield* TestClock.adjust("8 days");
      World.isWith(yield* state, { sentAt, failed: 0 });
    }),
  );

  test.effect("is stopped and goes on by a switch of its own, which the log names once", () =>
    Effect.gen(function* () {
      yield* operation(MailSending.switchTo(true));
      yield* operation(MailSending.switchTo(false));
      yield* operation(MailSending.switchTo(false));
      assert.isFalse((yield* state).on);
      // A form that was open before saves only what it has.
      yield* operation(Settings.save({ staffSender: "Support" }));
      assert.isFalse((yield* state).on);
      yield* operation(MailSending.switchTo(true));
      assert.isTrue((yield* state).on);
      assert.deepStrictEqual(yield* switched, [
        { _tag: "MailsSwitched", on: false },
        { _tag: "MailsSwitched", on: true },
      ]);
    }),
  );

  test.effect("is tried by a mail to whoever asks, even while it is stopped, which hears what the server says", () =>
    Effect.gen(function* () {
      const as = yield* asGrace;
      const trial = as(inquiry(MailSending.test));
      yield* operation(MailSending.switchTo(false));
      yield* trial;
      const letter = yield* Post.onlyLetter;
      assert.strictEqual(letter.to.address, "grace@example.com");
      assert.include(letter.text, "mail.example.com:587");

      yield* MailAccounts.add(own);
      yield* Post.clear;
      yield* trial;
      assert.include((yield* Post.onlyLetter).text, "hello@example.com");
      const routes = yield* World.Outside.use((outside) => Ref.get(outside.routes));
      assert.strictEqual(Option.getOrNull(Array.last(routes))?.login.hostname, "smtp.example.com");

      yield* Post.answer("grace@example.com", "Refused");
      World.isWith(yield* Effect.flip(trial), { _tag: "ModuleError", reason: "Refused" });
      World.isWith(yield* Effect.flip(alone(Effect.andThen(removeAll, trial))), { reason: "Unsupported" });
    }),
  );
});
