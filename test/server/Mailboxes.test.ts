import { assert, layer } from "@effect/vitest";
import { Array, Effect, Redacted, Ref } from "effect";

import type { CustomerId } from "#domain/Ids";
import { Actor } from "#server/Actor";
import { Database } from "#server/database/Database";
import * as Provisioning from "#server/Provisioning";

import * as World from "../support/world.ts";

/** Acts as the person who owns the account. */
const asCustomer =
  (customerId: CustomerId) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.flatMap(World.ownerOf(customerId), ({ id }) =>
      Effect.provideService(effect, Actor, { _tag: "User", id, contactId: null, ip: "" }),
    );

const lastActivity = Database.use(({ read }) => read.query.activities.findFirst({ orderBy: { id: "desc" } }));

const calls = Effect.flatMap(World.Outside, (outside) => Ref.get(outside.calls));

const mailbox = { name: "info", password: Redacted.make("a long secret phrase"), quotaMegabytes: 500 };

layer(World.layer, { buildPerTest: true })("A mailbox", (test) => {
  test.effect("is made by the customer at the panel, and the log keeps its address", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const service = yield* World.running(customerId, yield* World.addProduct({ prices: { monthly: 1000 } }));
      const subject = { customerId, id: service.id };
      assert.isTrue((yield* Provisioning.abilities(subject)).mailboxes);
      yield* Provisioning.addMailbox(subject, mailbox).pipe(asCustomer(customerId));
      assert.deepStrictEqual(Array.takeRight(yield* calls, 1), ["mailbox info@example.com"]);
      const last = yield* lastActivity;
      assert.deepInclude(last?.activity, { _tag: "MailboxMade", address: "info@example.com" });
      assert.strictEqual(last?.actor, "customer");
    }),
  );

  test.effect("are listed as the panel tells, for the customer of the service alone", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const service = yield* World.running(customerId, yield* World.addProduct({ prices: { monthly: 1000 } }));
      const subject = { customerId, id: service.id };
      assert.isTrue((yield* Provisioning.abilities(subject)).listsMailboxes);
      assert.deepStrictEqual(yield* Provisioning.mailboxes(subject).pipe(asCustomer(customerId)), [
        { address: "info@example.com", usedMegabytes: 12.5, quotaMegabytes: 500, suspended: false },
      ]);
      const { id: other } = yield* World.addCustomer();
      const failure = yield* Effect.flip(
        Provisioning.mailboxes({ customerId: other, id: service.id }).pipe(asCustomer(other)),
      );
      assert.strictEqual(failure._tag, "NotFound");
    }),
  );

  test.effect("are listed for all running services at once, without those whose panel does not answer", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const productId = yield* World.addProduct({ prices: { monthly: 1000 } });
      const service = yield* World.running(customerId, productId);
      yield* World.order(customerId, { products: [World.cartProduct(productId)] });
      const all = Provisioning.allMailboxes(customerId).pipe(asCustomer(customerId));
      assert.deepStrictEqual(yield* all, [{ address: `info@${service.domain}`, hostname: "one.example.net" }]);
      const { id: other } = yield* World.addCustomer();
      assert.deepStrictEqual(yield* Provisioning.allMailboxes(other).pipe(asCustomer(other)), []);
      const { trouble } = yield* World.Outside;
      yield* Ref.set(trouble, World.unreachable);
      assert.deepStrictEqual(yield* all, []);
    }),
  );

  test.effect("is not made for the service of another customer, which is not there for them", () =>
    Effect.gen(function* () {
      const { id: owner } = yield* World.addCustomer();
      const service = yield* World.running(owner, yield* World.addProduct({ prices: { monthly: 1000 } }));
      const { id: other } = yield* World.addCustomer();
      const failure = yield* Effect.flip(
        Provisioning.addMailbox({ customerId: other, id: service.id }, mailbox).pipe(asCustomer(other)),
      );
      assert.strictEqual(failure._tag, "NotFound");
    }),
  );
});
