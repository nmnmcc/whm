/** Who reads one entry of a log finds what led to it, and all that came of it. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Ref, Struct } from "effect";
import { HttpEffect, HttpServerResponse } from "effect/http";

import { FailureId, type OccasionId } from "#domain/Ids";
import type { TimelineFilter, TimelineKind } from "#domain/Logs";
import * as Failures from "#server/Failures";
import { traced } from "#server/http/Protocol";
import { mailCustomer } from "#server/Jobs";
import { begun, Occasion } from "#server/Occasion";
import { auditAccount, inquiry, operation } from "#server/Operation";
import * as Timeline from "#server/Timeline";

import * as Post from "../support/mail.ts";
import * as World from "../support/world.ts";

/** An entry of a log, read as staff open it. */
const opened = Effect.fnUntraced(function* (kind: TimelineKind, filter: TimelineFilter) {
  const { entries } = yield* inquiry(Timeline.list({ ...filter, kind }));
  const [latest] = entries;
  assert.isDefined(latest);
  return yield* inquiry(Timeline.view(latest.id));
});

layer(World.layer, { buildPerTest: true })("What began something", (test) => {
  test.effect("leads to all that came of it, also to what a job has done later", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const productId = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { invoice } = yield* begun(World.order(id, { products: [World.cartProduct(productId)] }));
      yield* begun(World.pay(invoice, "once"));
      yield* World.work;

      const call = yield* opened("Call", { about: id });
      const paid = yield* opened("Activity", { about: id, event: "PaymentReceived" });
      const ordered = yield* opened("Activity", { about: id, event: "OrderPlaced" });
      assert.isNotNull(call.occasion);
      assert.strictEqual(paid.occasion, call.occasion);
      assert.notStrictEqual(ordered.occasion, call.occasion);
      const kinds = (all: typeof call.related) => Array.dedupe(Array.map(all, Struct.get("_tag")));
      assert.sameMembers(kinds(paid.related), ["Activity", "Call"]);
      assert.include(Array.map(paid.related, Struct.get("id")), call.entry.id);
      // What came first stands first.
      assert.strictEqual(call.related[0]?.id, paid.entry.id);
    }),
  );

  test.effect("goes on when a job that wsctl has given up is tried again", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const ordering = operation(
        Failures.record({ _tag: "TaxId", customerId: id, number: "DE1" }, "DE1", {
          _tag: "Elsewhere",
          detail: "Away.",
        }),
      );
      yield* begun(Effect.andThen(World.onAccount(id, auditAccount({ _tag: "ProfileChanged" })), ordering));
      const { entry, occasion, related } = yield* opened("Failure", { about: id });
      assert.lengthOf(related, 1);
      yield* begun(operation(Failures.retry(FailureId.make(entry.id))));
      const again = yield* opened("Activity", { event: "JobRetried" });
      assert.strictEqual(again.occasion, occasion);
    }),
  );

  test.effect("is another one for each record that the daily work has to do with", () =>
    Effect.gen(function* () {
      const productId = yield* World.addProduct({ prices: { monthly: 1000 } });
      const ids = [(yield* World.addCustomer("Ada")).id, (yield* World.addCustomer("Bob")).id];
      yield* Effect.forEach(ids, (id) => World.running(id, productId));
      yield* World.liveThrough("2025-02-01");
      // Neither has paid, so both services are suspended on the same day.
      yield* begun(World.liveThrough("2025-03-01"));
      const suspended = yield* Effect.forEach(ids, (id) => opened("Activity", { about: id, event: "ServiceActed" }));
      const occasions = Array.map(suspended, Struct.get("occasion"));
      assert.notInclude(occasions, null);
      assert.lengthOf(Array.dedupe(occasions), ids.length);
    }),
  );

  test.effect("is not what whoever asks says of it", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<OccasionId | null>>([]);
      const answer = Effect.gen(function* () {
        const occasion = yield* Occasion;
        yield* Ref.update(seen, Array.append(occasion));
        return HttpServerResponse.empty();
      });
      const handler = HttpEffect.toWebHandler(answer, traced);
      const headers = { traceparent: "00-4f2a1b3c5d6e7f8091a2b3c4d5e6f708-00f067aa0ba902b7-01" };
      const ask = Effect.promise(() => handler(new Request("https://my.example.com/", { headers })));
      yield* Effect.andThen(ask, ask);
      const occasions = yield* Ref.get(seen);
      assert.notInclude(occasions, null);
      assert.lengthOf(Array.dedupe(occasions), 2);
    }),
  );
});

layer(Post.layer, { buildPerTest: true })("A mail", (test) => {
  test.effect("belongs to what it was ordered for, however much later it goes out", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* begun(
        World.onAccount(
          id,
          Effect.andThen(auditAccount({ _tag: "ProfileChanged" }), mailCustomer(id, { _tag: "Welcome" })),
        ),
      );
      yield* World.work;
      const { related } = yield* opened("Mail", { about: id });
      World.isWith(related[0], { _tag: "Activity", activity: { _tag: "ProfileChanged" } });
      assert.lengthOf(related, 1);
    }),
  );
});
