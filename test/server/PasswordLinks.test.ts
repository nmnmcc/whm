import { assert, layer } from "@effect/vitest";
import { Duration, Effect, Redacted } from "effect";
import { TestClock } from "effect/testing";

import { Email } from "#domain/Text";
import { Database } from "#server/database/Database";
import * as Holdings from "#server/Holdings";
import { inquiry, operation } from "#server/Operation";
import * as PasswordLinks from "#server/PasswordLinks";
import * as Provisioning from "#server/Provisioning";
import * as Services from "#server/Services";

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
      World.isWith(seen ?? undefined, { hostname: "pve.example.net", username });
      // To look at the page uses nothing up, as programs that check the links in mails do that too.
      assert.isNotNull(yield* view(link));
      assert.strictEqual(Redacted.value(yield* PasswordLinks.follow(link)), chosen);
      yield* isOver(link);
      const { read } = yield* Database;
      const last = yield* read.query.activities.findFirst({ orderBy: { id: "desc" } });
      assert.deepInclude(last?.activity, { _tag: "ServicePasswordShown", serviceId: machine.id });
    }),
  );

  test.effect("is only sent if staff want that", () =>
    Effect.gen(function* () {
      const machine = yield* World.runningMachine;
      yield* Provisioning.setPassword(machine, World.password(chosen));
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("ServicePassword"), 0);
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
      yield* operation(Holdings.giveService(machine.id, id));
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
      assert.match(subject, /^New password: /u);
      assert.match(text, /https:\/\/my\.example\/service-password\/\S{40}/u);
      assert.notInclude(text, chosen);
    }),
  );
});
