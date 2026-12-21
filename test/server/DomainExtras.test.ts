import { assert, layer } from "@effect/vitest";
import { Array, Effect, Ref, String, Struct } from "effect";

import { Amount, NotZero } from "#domain/Amount";
import { Agreed } from "#domain/Discount";
import type { DomainExtra } from "#domain/Vocabulary";
import * as Billing from "#server/Billing";
import { Database } from "#server/database/Database";
import * as DomainExtras from "#server/DomainExtras";
import * as Domains from "#server/Domains";
import { inquiry, known, ofAccount } from "#server/Operation";
import * as Withdrawals from "#server/Withdrawals";

import * as World from "../support/world.ts";

const order = ({ customerId, id }: Domains.Domain, extra: DomainExtra) =>
  World.onAccount(customerId, DomainExtras.order(id, extra));

const end = ({ customerId, id }: Domains.Domain, extra: DomainExtra) =>
  World.onAccount(customerId, DomainExtras.end(id, extra));

const offers = ({ customerId, id }: Domains.Domain) => inquiry(ofAccount(customerId)(DomainExtras.offers(id)));

/** What a domain has, in the words of its records. */
const held = ({ id }: Domains.Domain) =>
  Effect.map(World.domainNow(id), ({ extras }) =>
    Array.map(extras, ({ endsOn, extra, status }) => `${extra} ${status}${endsOn === null ? "" : ` until ${endsOn}`}`),
  );

const isProtected = ({ name }: Domains.Domain) => Effect.map(World.knownAt(name), Struct.get("idProtection"));

/** The unpaid lines of the customer, as their kinds and amounts. What a credit note took back is not owed. */
const owed = ({ customerId }: Domains.Domain) =>
  Effect.map(World.unpaid(customerId), (invoices) =>
    Array.map(
      Array.filter(
        Array.flatMap(invoices, ({ items }) => items),
        ({ standing }) => standing === "billed",
      ),
      ({ amount, kind }) => `${kind} ${amount}`,
    ),
  );

const heard = World.Outside.use(({ calls }) => Ref.get(calls));

const ruleOf = <A, E extends { readonly _tag: string }, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.map(Effect.flip(effect), (error) => ("rule" in error ? error.rule : error._tag));

const yearly = Amount.make(365);

layer(World.layer, { buildPerTest: true })("An extra of a domain", (test) => {
  test.effect("is paid for with the domain, begins with it, and is billed with each renewal", () =>
    Effect.gen(function* () {
      yield* World.charge({ idProtection: yearly });
      const { domain } = yield* World.holding({ extras: ["idProtection"] });
      assert.deepStrictEqual(yield* held(domain), ["idProtection active"]);
      assert.isTrue(yield* isProtected(domain));
      yield* World.liveThrough("2026-01-02");
      assert.deepStrictEqual(yield* owed(domain), ["domain_renew 1200", "domain_extra 365"]);
    }),
  );

  test.effect("is paid for until the next renewal if it is ordered later, and begins once it is paid", () =>
    Effect.gen(function* () {
      yield* World.charge({ idProtection: yearly });
      const { domain } = yield* World.holding();
      yield* World.setDay("2025-12-16");
      const [offer] = yield* offers(domain);
      // Thirty days of the year are left.
      assert.strictEqual(offer?.yearly.amount, 365);
      assert.strictEqual(offer?.due.amount, 30);
      const invoice = yield* order(domain, "idProtection");
      assert(invoice !== undefined);
      assert.strictEqual(invoice.total, 30);
      assert.deepStrictEqual(yield* held(domain), ["idProtection pending"]);
      yield* World.work;
      assert.isFalse(yield* isProtected(domain));
      yield* World.pay(invoice, "extra");
      yield* World.work;
      assert.deepStrictEqual(yield* held(domain), ["idProtection active"]);
      assert.isTrue(yield* isProtected(domain));
      assert.deepStrictEqual(yield* offers(domain), []);
    }),
  );

  test.effect("is billed for the next years as well if the domain was renewed before it was paid", () =>
    Effect.gen(function* () {
      yield* World.charge({ idProtection: yearly });
      const { domain } = yield* World.holding();
      yield* World.setDay("2025-12-31");
      const invoice = yield* order(domain, "idProtection");
      assert(invoice !== undefined);
      yield* World.liveThrough("2026-01-02");
      assert.deepStrictEqual(yield* owed(domain), ["domain_extra 15", "domain_renew 1200"]);
      yield* World.pay(invoice, "extra");
      assert.deepStrictEqual(yield* owed(domain), ["domain_renew 1200", "domain_extra 365"]);
    }),
  );

  test.effect("that is free begins and ends at once", () =>
    Effect.gen(function* () {
      yield* World.charge({ idProtection: Amount.make(0) });
      const { domain } = yield* World.holding();
      assert.isUndefined(yield* order(domain, "idProtection"));
      yield* World.work;
      assert.isTrue(yield* isProtected(domain));
      yield* end(domain, "idProtection");
      yield* World.work;
      assert.isFalse(yield* isProtected(domain));
      assert.deepStrictEqual(yield* held(domain), []);
    }),
  );

  test.effect("that is cancelled runs until the end of its term, unless the customer wants it back before", () =>
    Effect.gen(function* () {
      yield* World.charge({ idProtection: yearly });
      const { domain } = yield* World.holding({ extras: ["idProtection"] });
      yield* World.liveThrough("2026-01-02");
      yield* end(domain, "idProtection");
      assert.deepStrictEqual(yield* held(domain), ["idProtection active until 2026-01-15"]);
      assert.deepStrictEqual(yield* owed(domain), ["domain_renew 1200"]);

      // The domain is invoiced for another year already.
      const [offer] = yield* offers(domain);
      assert.strictEqual(offer?.due.amount, 365);
      yield* order(domain, "idProtection");
      assert.deepStrictEqual(yield* held(domain), ["idProtection active"]);
      assert.deepStrictEqual(yield* owed(domain), ["domain_renew 1200", "domain_extra 365"]);

      yield* end(domain, "idProtection");
      assert.deepStrictEqual(yield* owed(domain), ["domain_renew 1200"]);
      const [renewal] = yield* World.unpaid(domain.customerId);
      assert(renewal !== undefined);
      yield* World.pay(renewal, "renewal");
      yield* World.liveThrough("2026-01-15");
      assert.isFalse(yield* isProtected(domain));
      assert.deepStrictEqual(yield* held(domain), []);
    }),
  );

  test.effect("is offered where it has a price and the registrar can do it, and to nobody else's domain", () =>
    Effect.gen(function* () {
      yield* World.charge({ forwards: yearly });
      const { domain } = yield* World.holding({}, { registrar: "resellerclub" });
      assert.deepStrictEqual(yield* offers(domain), []);
      assert.strictEqual(yield* ruleOf(order(domain, "forwards")), "domain_extra_not_offered");
      assert.strictEqual(yield* ruleOf(order(domain, "idProtection")), "domain_extra_not_offered");
      assert.strictEqual(yield* ruleOf(end(domain, "forwards")), "domain_extra_missing");
      const customer = yield* World.addCustomer("Grace Hopper");
      assert.strictEqual(yield* ruleOf(World.onAccount(customer.id, DomainExtras.offers(domain.id))), "NotFound");
      assert.strictEqual(
        yield* ruleOf(
          World.order(customer.id, { domains: [World.cartDomain("third.com", { extras: ["idProtection"] })] }),
        ),
        "domain_extra_not_offered",
      );
    }),
  );

  test.effect("ends where its line is taken off an invoice, and with its domain or its order", () =>
    Effect.gen(function* () {
      yield* World.charge({ forwards: yearly, idProtection: yearly });
      const { domain } = yield* World.holding({ extras: ["idProtection", "forwards"] });
      yield* World.liveThrough("2026-01-02");
      const [renewal] = yield* World.unpaid(domain.customerId);
      assert(renewal !== undefined);
      const forwards = Array.filter(renewal.items, ({ description }) => String.startsWith("E-mail")(description));
      yield* World.onAccount(
        domain.customerId,
        Billing.credit(renewal.id, {
          lines: Array.map(forwards, ({ amount, id }) => ({ id, amount: NotZero.make(amount) })),
          reason: "",
          time: "rebilled",
          notify: false,
        }),
      );
      assert.deepStrictEqual(yield* held(domain), ["idProtection active", "forwards active until 2026-01-15"]);
      yield* World.onAccount(domain.customerId, Billing.cancel(renewal.id, { time: "rebilled", reason: "" }));
      assert.deepStrictEqual(yield* held(domain), ["idProtection active", "forwards active until 2026-01-15"]);
      yield* World.liveThrough("2026-01-03");
      assert.deepStrictEqual(yield* owed(domain), ["domain_renew 1200", "domain_extra 365"]);

      yield* World.onAccount(
        domain.customerId,
        Effect.flatMap(Domains.domainOf(domain.id), (found) => Domains.ended(found, "cancelled")),
      );
      assert.deepStrictEqual(yield* held(domain), []);
      assert.deepStrictEqual(yield* owed(domain), []);

      const other = World.cartDomain("other.com", { extras: ["idProtection"] });
      const placed = yield* World.order(domain.customerId, { domains: [other] });
      const ordered = yield* owed(domain);
      yield* World.onAccount(
        domain.customerId,
        Withdrawals.withdraw(placed.order.id, { as: "cancelled", endsRunning: false }),
      );
      assert.deepStrictEqual(yield* owed(domain), []);

      // An order that comes back brings the extra with it.
      yield* World.onAccount(domain.customerId, Withdrawals.reopen(placed.order.id));
      assert.deepStrictEqual(yield* owed(domain), ordered);
      const again = yield* Database.use(({ read }) =>
        known(read.query.domains.findFirst({ where: { orderId: placed.order.id }, with: Domains.withExtras })),
      );
      assert.deepStrictEqual(yield* held(again), ["idProtection pending"]);
    }),
  );

  test.effect("is given and taken by staff at a price of their own, which is billed from the next term on", () =>
    Effect.gen(function* () {
      yield* World.charge({ forwards: yearly });
      const { domain } = yield* World.holding({ extras: ["forwards"] });
      const settle = (wanted: Parameters<typeof DomainExtras.settle>[1]) =>
        Effect.andThen(World.onAccount(domain.customerId, DomainExtras.settle(domain.id, wanted)), World.work);
      yield* settle([
        { extra: "idProtection", agreed: Agreed.make(100) },
        { extra: "forwards", agreed: Agreed.make(200) },
      ]);
      assert.isTrue(yield* isProtected(domain));
      assert.deepStrictEqual(yield* owed(domain), []);
      yield* World.liveThrough("2026-01-02");
      assert.sameMembers(yield* owed(domain), ["domain_renew 1200", "domain_extra 100", "domain_extra 200"]);
      yield* settle([{ extra: "idProtection", agreed: Agreed.make(100) }]);
      assert.deepStrictEqual(yield* held(domain), ["idProtection active"]);
      assert.deepStrictEqual(yield* owed(domain), ["domain_renew 1200", "domain_extra 100"]);
      // Forwards that nobody pays for are gone at the registrar.
      assert.include(yield* heard, "forwards example.com");
    }),
  );
});
