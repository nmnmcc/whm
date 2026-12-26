import { assert, layer } from "@effect/vitest";
import { Array, DateTime, type Duration, Effect, Fiber, Predicate, Redacted, Ref, Schema } from "effect";
import { Headers } from "effect/http";
import { TestClock } from "effect/testing";

import { AccountConnection, daysShown } from "#domain/Connections";
import { type FormerFor, GatewayName, type ModuleName, notificationsPath } from "#domain/Modules";
import * as Connections from "#server/Connections";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Modules from "#server/Modules";
import { ModuleError } from "#server/modules/ModuleError";
import { inquiry, operation } from "#server/Operation";
import * as Payments from "#server/Payments";
import { Registry } from "#server/plugins/Registry";

import { addAdmin, asAdmin } from "../support/desk.ts";
import * as World from "../support/world.ts";

const stripe = GatewayName.make("stripe");
const accountOf = (name: ModuleName) => inquiry(Connections.account("gateway", name));
const standingOf = (name: ModuleName) =>
  Effect.flatMap(accountOf(name), ({ standing }) => Effect.fromNullishOr(standing));

const replace = (secret: string, former: FormerFor = "now", setting = "webhookSecret") =>
  Modules.replaceSecret("gateway", stripe, setting, { value: Redacted.make(secret), former, endsOn: null });

const refusal = new ModuleError({ reason: "Refused", detail: "The signature is wrong." });

const isSignedWith = (stored: Schema.Json, signature: string | undefined) =>
  Predicate.hasProperty(stored, "webhookSecret") && stored.webhookSecret === signature;

/** Stripe of the world takes a notice only if it was signed with the secret that is set. */
const signing = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.flatMap(Registry, (modules) =>
    Effect.flatMap(Effect.orDie(Effect.fromNullishOr(modules.gateway.get(stripe))), (module) =>
      Effect.provideService(effect, Registry, {
        ...modules,
        gateway: new Map(modules.gateway).set(stripe, {
          ...module,
          open: (stored) =>
            Effect.map(module.open(stored), (opened) => ({
              ...opened,
              notified: ({ headers }) =>
                isSignedWith(stored, headers["signature"]) ? Effect.succeed([]) : Effect.fail(refusal),
            })),
        }),
      }),
    ),
  );
const tell = (secret: string) =>
  Payments.notified(
    stripe,
    {
      url: new URL(notificationsPath(stripe), "https://my.example"),
      headers: Headers.fromInput({ signature: secret }),
      body: "",
    },
    "192.0.2.1",
  );
const taken = (secret: string) => Effect.isSuccess(tell(secret)).pipe(signing);

const formerSettings = Database.use(({ read }) => read.query.formerSettings.findMany());

layer(World.layer, { buildPerTest: true })("A secret of a connection", (test) => {
  test.effect("is replaced by itself, and the page says when and by whom", () =>
    Effect.gen(function* () {
      const before = yield* accountOf(stripe);
      yield* World.setDay("2025-01-16");
      yield* replace("whsec 2").pipe(asAdmin(yield* addAdmin("Ada")));
      const after = yield* accountOf(stripe);
      yield* Schema.decodeEffect(Schema.toType(AccountConnection), { onExcessProperty: "error" })(after);
      assert.deepStrictEqual(after.account, before.account, "nothing else of the account is different");
      assert.deepStrictEqual(after.standing?.secrets, [
        {
          name: "secretKey",
          changedAt: before.standing?.secrets[0]?.changedAt ?? null,
          changedBy: null,
          endsOn: null,
        },
        { name: "webhookSecret", changedAt: yield* DateTime.now, changedBy: "Ada", endsOn: null },
      ]);
      assert.isTrue(yield* taken("whsec 2"));
      assert.isFalse(yield* taken("whsec"));
      const logged = yield* Database.use(({ read }) =>
        read.query.activities.findFirst({ orderBy: { id: "desc" }, columns: { activity: true } }),
      );
      assert.deepStrictEqual(logged?.activity, {
        _tag: "SecretReplaced",
        name: "Stripe",
        secret: "Webhook signing secret",
      });
    }),
  );

  test.effect("is only replaced if the new one works, while the account is in use", () =>
    Effect.gen(function* () {
      const { trouble } = yield* World.Outside;
      yield* Ref.set(trouble, new ModuleError({ reason: "Refused", detail: "Wrong key." }));
      World.isWith(yield* Effect.flip(replace("sk 2", "day", "secretKey")), { detail: "Wrong key." });
      assert.isEmpty(yield* formerSettings);
      yield* Payments.saveGateway({
        name: stripe,
        enabled: false,
        settings: { keepMethods: true, publishableKey: "" },
      });
      yield* replace("sk 2", "now", "secretKey");
    }),
  );

  test.effect("is there already, and is nothing else that the account has", () =>
    Effect.gen(function* () {
      World.isWith(yield* Effect.flip(replace("pk", "now", "publishableKey")), { _tag: "NotFound" });
      World.isWith(yield* Effect.flip(replace("pk", "now", "nothing")), { _tag: "NotFound" });
      const mollie = Modules.replaceSecret("gateway", GatewayName.make("mollie"), "apiKey", {
        value: Redacted.make("key"),
        former: "now",
        endsOn: null,
      });
      World.isWith(yield* Effect.flip(mollie), { _tag: "NotFound" });
      assert.isNull((yield* accountOf(GatewayName.make("mollie"))).standing);
    }),
  );

  test.effect("counts for a while longer if it is wished, for notices that are under way", () =>
    Effect.gen(function* () {
      yield* replace("whsec 2", "hour");
      const until = DateTime.addDuration(yield* DateTime.now, "1 hour");
      assert.deepStrictEqual((yield* standingOf(stripe)).formerUntil, until);
      assert.isTrue(yield* taken("whsec"));
      assert.isTrue(yield* taken("whsec 2"));
      assert.isFalse(yield* taken("whsec 3"));

      yield* TestClock.adjust("1 hour");
      assert.isFalse(yield* taken("whsec"));
      assert.isTrue(yield* taken("whsec 2"));
      assert.isNull((yield* standingOf(stripe)).formerUntil);
      yield* World.setDay("2025-01-17");
      yield* World.dailyWork;
      assert.isEmpty(yield* formerSettings, "what no longer counts is not kept");
    }),
  );

  test.effect("ends at once when it is replaced again", () =>
    Effect.gen(function* () {
      yield* replace("whsec 2", "day");
      yield* replace("whsec 3");
      assert.isEmpty(yield* formerSettings);
      assert.isFalse(yield* taken("whsec"));
      assert.isFalse(yield* taken("whsec 2"));
      assert.isTrue(yield* taken("whsec 3"));
    }),
  );
});

/** Asks Stripe for something, which takes a while. */
const call = (took: Duration.Input, trouble: string | null) =>
  Effect.gen(function* () {
    const asked = yield* Effect.sleep(took).pipe(
      Effect.andThen(
        trouble === null ? Effect.void : Effect.fail(new ModuleError({ reason: "Unreachable", detail: trouble })),
      ),
      Modules.logged("stripe", "charge", "", { customerId: null, matters: [] }),
      Effect.ignore,
      Effect.forkChild,
    );
    yield* TestClock.adjust(took);
    yield* Fiber.join(asked);
  });

layer(World.layer, { buildPerTest: true })("The page of an account", (test) => {
  test.effect("counts what was asked today, and tells how long that took", () =>
    Effect.gen(function* () {
      yield* World.setDay("2025-01-16");
      yield* call("100 millis", null);
      yield* call("300 millis", "No answer.");
      // The log has the time of the database, which knows nothing of the days of a test.
      const createdAt = yield* DateTime.now;
      yield* operation(Writer.use((writer) => writer.update(tables.moduleLogs).set({ createdAt })));
      const { days, test: last, today, took } = yield* standingOf(stripe);
      assert.lengthOf(days, daysShown.onPage);
      assert.strictEqual(took, 200);
      assert.deepStrictEqual(today, { calls: 2, unanswered: 1 });
      assert.isNull(last?.trouble);
      const kept = yield* Database.use(({ read }) =>
        read.query.moduleLogs.findMany({ orderBy: { id: "asc" }, columns: { took: true } }),
      );
      assert.deepStrictEqual(
        Array.map(kept, (one) => one.took),
        [100, 300],
      );
    }),
  );
});
