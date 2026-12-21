import { assert, layer } from "@effect/vitest";
import { Array, Context, Effect, Exit, Fiber, Layer, Option, Queue, Ref, Struct } from "effect";
import { TestClock } from "effect/testing";

import type { Activity as Entry } from "#domain/Activity";
import type * as Activity from "#plugin/Activity";
import * as Failure from "#plugin/Failure";
import * as Plugin from "#plugin/Plugin";
import { Database } from "#server/database/Database";
import * as Ledger from "#server/Ledger";
import * as Modules from "#server/Modules";
import { audit, operation } from "#server/Operation";
import * as Plugins from "#server/Plugins";
import * as Worker from "#server/Worker";

import * as World from "../support/world.ts";

/** What the plugin "attentive" hears of. */
class Heard extends Context.Service<Heard, Queue.Queue<Activity.Heard>>()("wsctl/test/Heard") {}

const texts = { en: { about: "Listens." } };

/** Hears of payments and does well with them, and hears of other things and does not. */
const attentive = (heard: Heard["Service"]) =>
  Plugin.make({
    name: "attentive",
    texts,
    provides: {},
    listens: {
      InvoicePaid: (entry) => Queue.offer(heard, entry),
      AccountCreated: () => Failure.refused("There is no room for more accounts."),
      DailyWorkOrdered: (entry) => Effect.andThen(Queue.offer(heard, entry), Effect.never),
      HostedLooksOrdered: () => Effect.interrupt,
    },
  });

/** Breaks as soon as an invoice is paid: its function throws. */
const broken = Plugin.make({
  name: "broken",
  texts,
  provides: {},
  listens: { InvoicePaid: () => Effect.logDebug(decodeURIComponent("%")) },
});

const world = World.layer.pipe(
  Layer.provide(
    Layer.effect(
      World.Others,
      Effect.map(Heard, (heard) => [broken, attentive(heard)]),
    ),
  ),
  Layer.provideMerge(Layer.effect(Heard, Queue.unbounded<Activity.Heard>())),
);

/** An invoice of twelve dollars. */
const billed = Effect.gen(function* () {
  const customer = yield* World.addCustomer();
  const plan = yield* World.addProduct({ prices: { monthly: 1200 } });
  const { invoice } = yield* World.order(customer.id, { products: [World.cartProduct(plan)] });
  return invoice;
});

const failures = Database.use(({ read }) => read.query.failures.findMany());
const statusOf = (invoice: Ledger.Invoice) => Effect.map(World.invoiceNow(invoice.id), ({ status }) => status);

/** The jobs that wait for a plugin. */
const waitingFor = (plugin: string) =>
  Effect.map(
    World.Outside.use(({ waiting }) => Ref.get(waiting)),
    (all) =>
      Array.filter(
        Array.map(all, ({ job }) => job),
        (job) => job._tag === "Hear" && job.plugin === plugin,
      ),
  );

const onlyFor = Effect.fnUntraced(function* (plugin: string) {
  const [job, ...more] = yield* waitingFor(plugin);
  assert(job !== undefined);
  assert.isEmpty(more);
  return job;
});

const happens = (activity: Entry) => operation(audit(activity));

layer(world, { buildPerTest: true })("Plugins that listen", (test) => {
  test.effect("cannot stop what happens: one that throws leaves the payment booked", () =>
    Effect.gen(function* () {
      const invoice = yield* billed;
      assert.isTrue(yield* World.pay(invoice, "payment-1"));
      assert.strictEqual(yield* statusOf(invoice), "paid");

      const job = yield* onlyFor("broken");
      assert.isTrue(Exit.isFailure(yield* Effect.exit(Worker.handle(job, 1))));
      assert.isEmpty(yield* failures);
      yield* Worker.handle(job, 8);
      const [failure, ...more] = yield* failures;
      assert(failure !== undefined);
      assert.isEmpty(more);
      assert.deepStrictEqual(failure.job, job);
      assert.strictEqual(failure.subject, "broken");
      assert.strictEqual(failure.trouble._tag, "Fault");
      assert.strictEqual(yield* statusOf(invoice), "paid");
    }),
  );

  test.effect("hear of it once it is done, with its entry of the log, whatever other plugins do", () =>
    Effect.gen(function* () {
      const invoice = yield* billed;
      yield* World.pay(invoice, "payment-1");
      const heard = yield* Heard;
      assert.strictEqual(yield* Queue.size(heard), 0);
      yield* World.work;

      assert.strictEqual(yield* Queue.size(heard), 1);
      const entry = yield* Queue.take(heard);
      World.isWith(entry, {
        activity: { _tag: "InvoicePaid", invoiceId: invoice.id, invoice: "INV-1" },
        customerId: invoice.customerId,
        userId: null,
        actor: "system",
        actorId: null,
      });
      const { read } = yield* Database;
      const logged = yield* read.query.activities.findFirst({ where: { id: entry.id } });
      assert.deepStrictEqual(logged?.createdAt, entry.at);
    }),
  );

  test.effect("hear nothing of what was undone", () =>
    Effect.gen(function* () {
      const invoice = yield* billed;
      yield* Effect.exit(
        operation(
          Effect.andThen(
            audit({ _tag: "InvoicePaid", invoiceId: invoice.id, invoice: "1" }),
            Ledger.refuse("invoice_not_unpaid"),
          ),
        ),
      );
      assert.isEmpty(yield* waitingFor("attentive"));
    }),
  );

  test.effect("are shown to staff with what they hear of", () =>
    Effect.gen(function* () {
      const { plugins } = yield* Plugins.list;
      const hears = (name: string) =>
        Array.findFirst(plugins, (plugin) => plugin.name === name).pipe(
          Option.map(Struct.get("hears")),
          Option.getOrUndefined,
        );
      assert.deepStrictEqual(hears("broken"), ["InvoicePaid"]);
      assert.sameMembers(
        [...(hears("attentive") ?? [])],
        ["InvoicePaid", "AccountCreated", "DailyWorkOrdered", "HostedLooksOrdered"],
      );
      assert.isEmpty(hears("stripe"));
    }),
  );

  test.effect("are given up at once if they refuse, and left alone if they are switched off", () =>
    Effect.gen(function* () {
      yield* happens({ _tag: "AccountCreated" });
      const job = yield* onlyFor("attentive");
      yield* operation(Modules.switchPlugin("attentive", false));
      yield* Worker.handle(job, 1);
      assert.isEmpty(yield* failures);

      yield* operation(Modules.switchPlugin("attentive", true));
      yield* Worker.handle(job, 1);
      const [failure] = yield* failures;
      assert.deepStrictEqual(failure?.trouble, {
        _tag: "Elsewhere",
        detail: "There is no room for more accounts.",
      });
    }),
  );

  test.effect("do not end the worker that tells them if they interrupt themselves", () =>
    Effect.gen(function* () {
      yield* happens({ _tag: "HostedLooksOrdered", services: 1 });
      yield* Worker.handle(yield* onlyFor("attentive"), 8);
      assert.lengthOf(yield* failures, 1);
    }),
  );

  test.effect("do not hold up the others for longer than two minutes", () =>
    Effect.gen(function* () {
      yield* happens({ _tag: "DailyWorkOrdered" });
      const job = yield* onlyFor("attentive");
      const told = yield* Effect.forkChild(Effect.exit(Worker.handle(job, 1)));
      yield* Queue.take(yield* Heard);
      yield* TestClock.adjust("119 seconds");
      assert.isUndefined(told.pollUnsafe());
      yield* TestClock.adjust("1 second");
      assert.isTrue(Exit.isFailure(yield* Fiber.join(told)));
    }),
  );
});
