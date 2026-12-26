/**
 * What a driver or a plugin gives may interrupt itself. That is a failure as any other, and does not pass for wsctl
 * being stopped: whatever goes on after a failure goes on after this as well.
 */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Exit, Fiber, Layer, Logger, Redacted, Ref, References, Schema, Stream, Struct } from "effect";
import { HttpServer } from "effect/http";
import { TestClock } from "effect/testing";

import * as Ending from "#cli/Ending";
import { noAction } from "#domain/Automation";
import { Email, HostName } from "#domain/Text";
import * as Automation from "#server/Automation";
import * as Collecting from "#server/Collecting";
import { Database } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { Backend } from "#server/http/Backend";
import * as Inbound from "#server/Inbound";
import { Jobs } from "#server/Jobs";
import * as MailAccounts from "#server/MailAccounts";
import { ExchangeRates } from "#server/modules/ExchangeRates";
import { inquiry, onItsOwn, operation } from "#server/Operation";
import * as Sessions from "#server/Sessions";

import { cookieOf, jsonOf, send } from "../support/calls.ts";
import { addAdmin, addDepartment, asAdmin, open, staffView } from "../support/desk.ts";
import * as World from "../support/world.ts";

/** Has the ordering of every mail interrupt itself. */
const withoutMails = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.updateService(effect, Jobs, (jobs) => ({ ...jobs, mail: () => Effect.interrupt }));

layer(World.layer, { buildPerTest: true })("What interrupts itself", (test) => {
  test.effect("does no harm to what is done beside it", () => onItsOwn(Effect.interrupt, "It did not work"));

  test.effect("does not hide that wsctl is being stopped", () =>
    Effect.gen(function* () {
      const isTold = yield* Ref.make(false);
      const going = onItsOwn(Effect.never, "It did not work").pipe(Effect.andThen(Ref.set(isTold, true)));
      const stopped = yield* Effect.forkChild(going, { startImmediately: true });
      yield* Fiber.interrupt(stopped);
      assert.isTrue(Exit.isFailure(yield* Fiber.await(stopped)));
      assert.isFalse(yield* Ref.get(isTold));
    }),
  );

  test.effect("is written down by the daily work, which goes on", () =>
    Effect.gen(function* () {
      yield* World.setRules({ ratesDaily: true });
      const failures = yield* Effect.provideService(World.dailyWork, ExchangeRates, { latest: Effect.interrupt });
      assert.strictEqual(failures, 1);
      const entries = yield* Database.use(({ read }) => read.query.dailyEntries.findMany());
      World.isWith(entries[0], { task: "exchange_rates", trouble: { _tag: "Fault" } });
    }),
  );

  test.effect("leaves a mail where it is, and takes in the next", () =>
    Effect.gen(function* () {
      const id = yield* MailAccounts.add({
        address: Email.make("desk@host.example"),
        service: {
          _tag: "Password",
          username: "",
          imap: { hostname: HostName.make("imap.host.example"), port: null, encryption: "implicit" },
          smtp: null,
        },
        departmentId: yield* addDepartment("Desk"),
        sends: false,
        secretEndsOn: null,
        secret: Redacted.make("password"),
      });
      const bytes = new TextEncoder().encode("From: bo@example.net\r\nSubject: Help\r\n\r\nNothing arrives.");
      yield* World.Outside.use(({ mailbox }) =>
        Ref.update(mailbox, Struct.assign({ mails: Array.map([1, 2], (uid) => ({ uid, bytes })) })),
      );
      const known = Database.use(({ read }) => read.query.takenMails.findMany({ orderBy: { uid: "asc" } })).pipe(
        Effect.map(Array.map(Struct.pick(["uid", "isFiled"]))),
      );
      const tickets = Database.use(({ read }) => read.$count(tables.tickets));
      yield* withoutMails(Collecting.collect(id));
      assert.deepStrictEqual(yield* known, [
        { uid: 1, isFiled: false },
        { uid: 2, isFiled: false },
      ]);
      assert.lengthOf((yield* World.Outside.use(({ mailbox }) => Ref.get(mailbox))).mails, 2);
      assert.strictEqual(yield* tickets, 0);
      World.isWith((yield* inquiry(MailAccounts.view(id))).account, { trouble: null });
      yield* World.work;
      assert.strictEqual(yield* tickets, 2, "each has a job of its own that goes on with it");
    }),
  );

  test.effect("is why something planned for a ticket is tried again", () =>
    Effect.gen(function* () {
      const customer = yield* World.addCustomer();
      const admin = yield* addAdmin("Grace");
      const { id } = yield* open(customer.id, yield* addDepartment("Desk"));
      yield* operation(
        Automation.plan(id, {
          due: { _tag: "After", hours: 2 },
          limit: "always",
          does: { ...noAction, answer: "Is it well?" },
        }),
      ).pipe(asAdmin(admin));
      yield* TestClock.adjust("2 hours");
      yield* withoutMails(Automation.run);
      const [plan] = (yield* staffView(admin, id)).plans;
      World.isWith(plan, { state: "planned", trouble: { _tag: "Fault" } });
    }),
  );

  test.effect("has a mail server come again with its message", () =>
    Effect.gen(function* () {
      const receiving = Inbound.forMailServers(Inbound.receive(Stream.fromEffect(Effect.interrupt)));
      assert.isTrue(Schema.is(Inbound.Postponed)(yield* Effect.flip(receiving)));
    }),
  );

  test.effect("is a mistake of wsctl if a command does so", () =>
    Effect.gen(function* () {
      const end = yield* Effect.flip(Ending.plainly(Effect.interrupt));
      assert.strictEqual(end.code, Ending.codes.mistake);
    }),
  );
});

/** The API with a source of exchange rates that interrupts itself. */
const api = Backend.layer.pipe(
  Layer.provide(Layer.succeed(ExchangeRates, { latest: Effect.interrupt })),
  Layer.provide(HttpServer.layerServices),
  Layer.provideMerge(World.layer),
);

layer(api, { buildPerTest: true })("A request in which something interrupts itself", (test) => {
  test.effect("is answered with a code under which the log has the reason", () =>
    Effect.gen(function* () {
      const token = yield* operation(Sessions.begin({ _tag: "Admin", id: yield* addAdmin("Ada") }, ["password"]));
      const logged = Array.empty<unknown>();
      const logger = Logger.make(({ fiber, logLevel }) => {
        if (logLevel === "Error") logged.push(fiber.getRef(References.CurrentLogAnnotations)["code"]);
      });
      const answer = yield* send("/api/staff/currencies/rates/latest", {
        method: "POST",
        headers: { cookie: cookieOf("staff", token) },
      }).pipe(Effect.provideService(Logger.CurrentLoggers, new Set([logger])));
      assert.strictEqual(answer.status, 500);
      assert.deepStrictEqual(logged, [(yield* jsonOf(answer))["instance"]]);
    }),
  );
});
