/** How staff end an account: the days on which it closes and is erased, and what comes to its end before. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Schema, Struct } from "effect";

import { Amount } from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import { type Closure as Wanted, ClosureView, ErasureView } from "#domain/Closing";
import type { CustomerId } from "#domain/Ids";
import * as Accounts from "#server/Accounts";
import * as Closure from "#server/Closure";
import { foreseen } from "#server/Consequences";
import * as CustomerNotes from "#server/CustomerNotes";
import { Database } from "#server/database/Database";
import * as Endings from "#server/Endings";
import * as Ledger from "#server/Ledger";
import { inquiry, known, ofAccount, withAccount } from "#server/Operation";
import * as Standing from "#server/Standing";

import { addAdmin, addClerk, addMember, answerOf, asAdmin } from "../support/desk.ts";
import { charles } from "../support/joining.ts";
import * as World from "../support/world.ts";

/** Refuses what has more in it than its schema tells. */
const exact = { onExcessProperty: "error" } as const;

const viewOf = (id: CustomerId) =>
  inquiry(ofAccount(id)(Closure.view)).pipe(Effect.tap(Schema.decodeEffect(Schema.toType(ClosureView), exact)));
const erasureOf = (id: CustomerId) =>
  inquiry(ofAccount(id)(Closure.erasure)).pipe(Effect.tap(Schema.decodeEffect(Schema.toType(ErasureView), exact)));
const recordOf = (id: CustomerId) =>
  Database.use(({ read }) => known(read.query.customers.findFirst({ where: { id } })));
const statusOf = (id: CustomerId) => Effect.map(recordOf(id), Struct.get("status"));

const closing = (closesOn: string, values: Partial<Wanted> = {}): Wanted => ({
  closesOn: CalendarDate.make(closesOn),
  erasesOn: null,
  cause: "wish",
  isMailed: true,
  ...values,
});
const plan = (id: CustomerId, wanted: Wanted) => answerOf(World.onAccount(id, Closure.plan(wanted)));

layer(World.layer, { buildPerTest: true })("An account that staff close", (test) => {
  /** A customer with a service that is paid for a month. */
  const hosted = Effect.gen(function* () {
    const { id } = yield* World.addCustomer();
    const product = yield* World.addProduct({ prices: { monthly: 1000 } });
    const service = yield* World.running(id, product);
    return { id, service };
  });

  test.effect("closes at once if nothing runs in it", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      assert.strictEqual((yield* viewOf(id)).firstDay, World.begin);
      assert.strictEqual(yield* plan(id, closing(World.begin)), "done");
      assert.strictEqual(yield* statusOf(id), "closed");
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("AccountClosed"), 1);
      assert.strictEqual(yield* World.mailsOf("AccountCloses"), 0);
      assert.strictEqual(yield* plan(id, closing(World.begin)), "account_closed");
      assert.strictEqual(yield* answerOf(World.onAccount(id, Closure.withdraw)), "account_closed");
    }),
  );

  test.effect("gets nobody a mail if staff do not want one", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* plan(id, closing(World.begin, { isMailed: false }));
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("AccountClosed"), 0);
    }),
  );

  test.effect("closes on its day, once what ran in it has ended, and is erased on another one", () =>
    Effect.gen(function* () {
      const { id, service } = yield* hosted;
      yield* addMember(id, { email: charles });
      const { firstDay, members, services } = yield* viewOf(id);
      assert.strictEqual(firstDay, "2025-02-15");
      assert.strictEqual(members, 2);
      assert.deepStrictEqual(Array.map(services, Struct.pick(["id", "isEnding", "status", "until"])), [
        { id: service.id, isEnding: false, status: "active", until: firstDay },
      ]);
      assert.strictEqual(yield* plan(id, closing("2025-02-14")), "closing_too_early");
      assert.deepStrictEqual(yield* recordOf(id).pipe(Effect.map(Struct.get("closing"))), null);

      const wanted = closing("2025-02-15", { erasesOn: CalendarDate.make("2025-03-15") });
      assert.strictEqual(yield* plan(id, wanted), "done");
      assert.deepStrictEqual((yield* recordOf(id)).closing, wanted);
      assert.deepStrictEqual(Array.map((yield* viewOf(id)).services, Struct.pick(["isEnding", "until"])), [
        { isEnding: true, until: firstDay },
      ]);
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("AccountCloses"), 1);
      // The mail about the account tells of everything in it.
      assert.strictEqual(yield* World.mailsOf("CancellationReceived"), 0);

      yield* World.liveThrough("2025-02-14");
      assert.strictEqual(yield* statusOf(id), "active");
      // The server ends the service in the first night, and the account closes as soon as that is done.
      yield* World.liveThrough("2025-02-15");
      assert.strictEqual((yield* World.serviceNow(service.id)).status, "cancelled");
      yield* World.liveThrough("2025-02-16");
      assert.strictEqual(yield* statusOf(id), "closed");
      assert.strictEqual((yield* recordOf(id)).closing?.closesOn, "2025-02-16");
      assert.strictEqual(yield* World.mailsOf("AccountClosed"), 1);

      yield* World.liveThrough("2025-03-14");
      assert.strictEqual(yield* statusOf(id), "closed");
      yield* World.liveThrough("2025-03-15");
      assert.strictEqual(yield* statusOf(id), "erased");
    }),
  );

  test.effect("renews no domain any more, and stays open for as long as one is used", () =>
    Effect.gen(function* () {
      const { customer, domain } = yield* World.holding();
      const { id } = customer;
      const view = yield* viewOf(id);
      assert.deepStrictEqual(view.domains, [
        { ...Struct.pick(domain, ["id", "name", "status"]), isEnding: false, until: domain.expiresOn },
      ]);
      assert.strictEqual(view.firstDay, domain.expiresOn);
      assert.strictEqual(yield* plan(id, closing(World.begin)), "closing_too_early");
      assert.strictEqual(yield* plan(id, closing(view.firstDay)), "done");
      assert.isFalse((yield* World.domainNow(domain.id)).autoRenew);
    }),
  );

  test.effect("keeps the end that a service has already, and what its customer said of it", () =>
    Effect.gen(function* () {
      const { id, service } = yield* hosted;
      const asked = { kind: "end_of_period", reason: "The choir is no more.", stopDomain: false } as const;
      yield* World.onAccount(id, Endings.request(service.id, asked));
      const { requests, services } = yield* viewOf(id);
      assert.deepStrictEqual(Array.map(requests, Struct.get("reason")), [asked.reason]);
      assert.deepStrictEqual(Array.map(services, Struct.get("isEnding")), [true]);
      assert.strictEqual(yield* plan(id, closing("2025-03-01")), "done");
      assert.deepStrictEqual(Array.map((yield* viewOf(id)).services, Struct.get("until")), [service.nextDue]);
    }),
  );

  test.effect("goes on if staff think better of it, and what they ordered to end still ends", () =>
    Effect.gen(function* () {
      const { id } = yield* hosted;
      assert.strictEqual(yield* answerOf(World.onAccount(id, Closure.withdraw)), "NotFound");
      yield* plan(id, closing("2025-02-15"));
      assert.strictEqual(yield* answerOf(World.onAccount(id, Closure.withdraw)), "done");
      assert.isNull((yield* recordOf(id)).closing);
      assert.deepStrictEqual(Array.map((yield* viewOf(id)).services, Struct.get("isEnding")), [true]);
      yield* World.liveThrough("2025-02-15");
      yield* World.liveThrough("2025-02-16");
      assert.strictEqual(yield* statusOf(id), "active");
    }),
  );

  test.effect("does not close while something new runs in it", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* plan(id, closing("2025-01-20"));
      yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 } }));
      yield* World.liveThrough("2025-01-20");
      assert.strictEqual(yield* statusOf(id), "active");
    }),
  );

  test.effect("loses the day of erasing when it opens again", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const eraseOn = (day: string | null) =>
        answerOf(World.onAccount(id, Closure.eraseOn({ day: day === null ? null : CalendarDate.make(day) })));
      assert.strictEqual(yield* eraseOn("2025-02-01"), "account_open");
      yield* plan(id, closing(World.begin));
      assert.strictEqual(yield* eraseOn(World.begin), "erasing_too_early");
      assert.strictEqual(yield* eraseOn("2025-02-01"), "done");
      yield* World.onAccount(id, Standing.mark("active"));
      assert.isNull((yield* recordOf(id)).closing);
      yield* World.liveThrough("2025-02-01");
      assert.strictEqual(yield* statusOf(id), "active");
    }),
  );

  test.effect("is not erased by itself over credit of its customer", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* World.onAccount(id, Ledger.grant(Amount.make(500), { _tag: "Adjusted", note: "Sorry" }));
      yield* plan(id, closing(World.begin, { erasesOn: CalendarDate.make("2025-01-20") }));
      yield* World.liveThrough("2025-01-20");
      assert.strictEqual(yield* statusOf(id), "closed");
    }),
  );

  test.effect("is erased by hand only once it has closed, and by its name", () =>
    Effect.gen(function* () {
      const { id, name } = yield* World.addCustomer();
      yield* World.onAccount(id, CustomerNotes.add({ sticky: false, text: "Calls on Mondays" })).pipe(
        asAdmin(yield* addAdmin("Grace")),
      );
      const erase = (typed: string) => answerOf(World.onAccount(id, Closure.erase({ name: typed, withUsers: true })));
      assert.strictEqual(yield* erase(name), "account_open");
      yield* plan(id, closing(World.begin));
      const { gone, people } = yield* erasureOf(id);
      assert.strictEqual(gone.papers, 1);
      assert.lengthOf(people, 1);
      assert.strictEqual(yield* erase(`${name} & Sons`), "name_differs");
      assert.strictEqual(yield* erase(name), "done");
      assert.strictEqual(yield* statusOf(id), "erased");
    }),
  );

  test.effect("takes no more from its customer than whoever closes it may", () =>
    Effect.gen(function* () {
      const { id } = yield* hosted;
      yield* addAdmin("Grace");
      const erasing = { erasesOn: CalendarDate.make("2025-03-15") };
      const porter = yield* addClerk("Porter", ["customers", "customers.close"]);
      assert.strictEqual(yield* plan(id, closing("2025-02-15")).pipe(asAdmin(porter)), "permission_not_yours");
      const other = yield* World.addCustomer("Bob");
      assert.strictEqual(
        yield* plan(other.id, closing(World.begin, erasing)).pipe(asAdmin(porter)),
        "permission_not_yours",
      );
      assert.strictEqual(yield* plan(other.id, closing(World.begin)).pipe(asAdmin(porter)), "done");
      // Without the permission for billing nothing is told of money.
      const seen = yield* viewOf(id).pipe(asAdmin(porter));
      assert.isUndefined(seen.money);
      assert.isUndefined(seen.tickets);
    }),
  );

  test.effect("tells before what comes of closing it, and changes nothing by that", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      yield* World.order(id, { products: [World.cartProduct(product)] });
      const { money, orders } = yield* viewOf(id);
      assert.lengthOf(orders, 1);
      assert.deepStrictEqual(Array.map(money?.invoices ?? [], Struct.get("balance")), [World.dollars(1000)]);
      const found = yield* foreseen([id], withAccount(id)(Closure.plan(closing(World.begin))));
      assert.deepStrictEqual(Array.map(found, Struct.get("_tag")), ["Relief", "Mails"]);
      assert.strictEqual(yield* statusOf(id), "active");
      assert.strictEqual((yield* inquiry(ofAccount(id)(Accounts.staffView))).closing, null);
    }),
  );
});
