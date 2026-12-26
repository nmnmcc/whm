import { assert, layer } from "@effect/vitest";
import { Duration, Effect, Redacted } from "effect";
import { TestClock } from "effect/testing";

import { Email } from "#domain/Text";
import { Database } from "#server/database/Database";
import { inquiry, operation } from "#server/Operation";
import * as PasswordLinks from "#server/PasswordLinks";
import * as Provisioning from "#server/Provisioning";
import * as Services from "#server/Services";
import * as Templates from "#server/Templates";

import { addContact, answerOf } from "../support/desk.ts";
import * as Post from "../support/mail.ts";
import * as World from "../support/world.ts";

const chosen = "Another-Password-1";
const isMailed = { ...World.password(chosen), isMailed: true };

/** A machine whose password staff have changed, and the link that its customer got. */
const told = Effect.gen(function* () {
  const machine = yield* World.runningMachine;
  yield* Provisioning.setPassword(machine, isMailed);
  return { machine, link: yield* World.lastLink };
});

const welcome = (body: string) => ({ subject: "Welcome", body });

const view = (link: Redacted.Redacted) => inquiry(PasswordLinks.view(link));
const isOver = Effect.fnUntraced(function* (link: Redacted.Redacted) {
  assert.isNull(yield* view(link));
  assert.strictEqual(yield* answerOf(PasswordLinks.follow(link)), "link_expired");
});

layer(World.layer, { buildPerTest: true })("A link to the password of a service", (test) => {
  test.effect("shows it once, and says before that what it is of", () =>
    Effect.gen(function* () {
      const { link, machine } = yield* told;
      const { username } = yield* World.serviceNow(machine.id);
      const seen = yield* view(link);
      assert.strictEqual(seen?.service.id, machine.id);
      // What a machine runs on leads nobody to it, and is nothing that its customer learns.
      World.isWith(seen ?? undefined, { hostname: null, username });
      // To look at the page uses nothing up, as programs that check the links in mails do that too.
      assert.isNotNull(yield* view(link));
      assert.strictEqual(Redacted.value(yield* PasswordLinks.follow(link)), chosen);
      yield* isOver(link);
      const { read } = yield* Database;
      const last = yield* read.query.activities.findFirst({ orderBy: { id: "desc" } });
      assert.deepInclude(last?.activity, { _tag: "ServicePasswordShown", serviceId: machine.id });
    }),
  );

  test.effect("comes with a new service, and works for a week then", () =>
    Effect.gen(function* () {
      const machine = yield* World.runningMachine;
      const link = yield* World.lastLink;
      assert.strictEqual(yield* World.mailsOf("ServicePassword"), 1);
      yield* TestClock.adjust(Duration.days(6));
      const password = Redacted.value(yield* World.onAccount(machine.customerId, Services.password(machine.id)));
      assert.strictEqual(Redacted.value(yield* PasswordLinks.follow(link)), password);
    }),
  );

  test.effect("does not come with a new service whose mail says the password itself, or that has none", () =>
    Effect.gen(function* () {
      yield* operation(
        Templates.save("ServiceWelcome", "en", welcome("{{#password}}It is {{password}}.{{/password}}")),
      );
      yield* World.runningMachine;
      assert.strictEqual(yield* World.mailsOf("ServicePassword"), 0);
      // To say that there is one does not tell it.
      yield* operation(Templates.save("ServiceWelcome", "en", welcome("{{#password}}There is one.{{/password}}")));
      yield* World.runningMachine;
      assert.strictEqual(yield* World.mailsOf("ServicePassword"), 1);
      yield* operation(Templates.change({ messages: ["ServiceWelcome"], change: "off" }));
      yield* World.runningMachine;
      assert.strictEqual(yield* World.mailsOf("ServicePassword"), 1);
    }),
  );

  test.effect("is only sent again if staff want that", () =>
    Effect.gen(function* () {
      const machine = yield* World.runningMachine;
      yield* Provisioning.setPassword(machine, World.password(chosen));
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("ServicePassword"), 1);
    }),
  );

  test.effect("works for a day", () =>
    Effect.gen(function* () {
      const { link } = yield* told;
      yield* TestClock.adjust(Duration.hours(23));
      assert.isNotNull(yield* view(link));
      yield* TestClock.adjust(Duration.hours(1));
      yield* isOver(link);
    }),
  );

  test.effect("shows no later password", () =>
    Effect.gen(function* () {
      const { link, machine } = yield* told;
      yield* Provisioning.setPassword(machine, isMailed);
      yield* isOver(link);
      const later = yield* World.lastLink;
      yield* operation(Services.withOwnerOf(machine.id)(Services.update(machine.id, { password: null })));
      yield* isOver(later);
    }),
  );

  test.effect("shows nothing to who does not have the service any more", () =>
    Effect.gen(function* () {
      const { link, machine } = yield* told;
      const { id } = yield* World.addCustomer("Bob");
      yield* World.handOver(id, { services: [machine.id] });
      yield* isOver(link);
    }),
  );
});

layer(Post.layer, { buildPerTest: true })("The mail with such a link", (test) => {
  test.effect("goes to the customer alone, and has the link in place of the password", () =>
    Effect.gen(function* () {
      const machine = yield* World.runningMachine;
      yield* addContact(machine.customerId, { email: Email.make("technik@example.com"), copies: ["product"] });
      yield* Post.clear;
      yield* Provisioning.setPassword(machine, isMailed);
      yield* World.work;
      const { read } = yield* Database;
      const customer = yield* read.query.customers.findFirst({ where: { id: machine.customerId } });
      const { subject, text, to } = yield* Post.onlyLetter;
      assert.strictEqual(to.address, customer?.email);
      assert.match(subject, /^Password: /u);
      assert.match(text, /https:\/\/my\.example\/service-password\/\S{40}/u);
      assert.notInclude(text, chosen);
    }),
  );
});
