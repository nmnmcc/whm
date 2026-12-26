import { assert, layer } from "@effect/vitest";
import { Array, Effect, Redacted, Ref } from "effect";

import type { DomainId } from "#domain/Ids";
import { HostName } from "#domain/Text";
import * as Domains from "#server/Domains";
import * as DomainTransfers from "#server/DomainTransfers";
import { inquiry, ofAccount } from "#server/Operation";
import * as Orders from "#server/Orders";
import * as Registration from "#server/Registration";
import { Vault } from "#server/security/Vault";

import * as World from "../support/world.ts";

const name = HostName.make("example.com");
const codeless = { domains: [World.cartDomain(name, { kind: "transfer" })] };

/** A customer who has ordered a transfer without its code. */
const ordered = Effect.gen(function* () {
  const { id } = yield* World.addCustomer();
  const { invoice, order } = yield* World.order(id, codeless);
  const domain = yield* World.onlyDomain;
  return { customerId: id, domain, invoice, order };
});

const begin = (id: DomainId, code: string | null = "secret") =>
  DomainTransfers.begin(id, code === null ? null : Redacted.make(code));

const say = ({ customerId, id }: Domains.Domain, code: string | null) =>
  Effect.andThen(World.onAccount(customerId, begin(id, code)), World.work);

/** How often the registrar was asked for the domain. */
const asked = World.Outside.use(({ calls }) =>
  Effect.map(
    Ref.get(calls),
    Array.countBy((call) => call === `transfer ${name}`),
  ),
);

/** The code that is kept for the registrar. */
const kept = Effect.gen(function* () {
  const { authCode } = yield* World.onlyDomain;
  const vault = yield* Vault;
  return authCode === null ? null : Redacted.value(yield* vault.open("authCode", authCode));
});

const told = (domain: Domains.Domain) =>
  Effect.map(inquiry(ofAccount(domain.customerId)(Domains.view(domain.id))), ({ transfer }) => transfer);

layer(World.layer, { buildPerTest: true })("The transfer of a domain that was ordered without its code", (test) => {
  test.effect("begins once the customer, who is asked for it, has said the code", () =>
    Effect.gen(function* () {
      const { customerId, domain, invoice, order } = yield* ordered;
      yield* World.pay(invoice, "domain");
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("TransferCodeMissing"), 1);
      assert.strictEqual(yield* asked, 0);
      assert.deepStrictEqual(yield* World.failures, []);
      assert.deepStrictEqual(yield* told(domain), { needsCode: true, lacksCode: true, isDue: true, failure: null });
      const seen = inquiry(ofAccount(customerId)(Orders.view(order.id)));
      assert.deepStrictEqual(
        Array.map((yield* seen).domains, ({ lacksCode }) => lacksCode),
        [true],
      );

      yield* say(domain, "secret");
      assert.deepStrictEqual([yield* asked, yield* kept], [1, "secret"]);
      World.isWith(yield* World.domainNow(domain.id), { status: "pending_transfer" });
      assert.isNull(yield* told(domain));
      assert.deepStrictEqual(
        Array.map((yield* seen).domains, ({ lacksCode }) => lacksCode),
        [false],
      );
    }),
  );

  test.effect("does not begin before the order is paid, whenever the code is said", () =>
    Effect.gen(function* () {
      const { domain, invoice } = yield* ordered;
      World.isWith((yield* told(domain)) ?? undefined, { lacksCode: true, isDue: false });
      yield* say(domain, "secret");
      assert.deepStrictEqual([yield* asked, yield* kept], [0, "secret"]);
      World.isWith(yield* World.domainNow(domain.id), { status: "pending" });
      yield* World.pay(invoice, "domain");
      yield* World.work;
      assert.strictEqual(yield* asked, 1);
      assert.strictEqual(yield* World.mailsOf("TransferCodeMissing"), 0);
    }),
  );

  test.effect("begins again with another code after it came to nothing, and says why it did", () =>
    Effect.gen(function* () {
      const { domain } = yield* World.holding({ kind: "transfer", authCode: "old" });
      assert.strictEqual((yield* Effect.flip(say(domain, "new")))._tag, "Refused", "it is on its way");
      const reason = "The code was rejected.";
      yield* World.atRegistrar(name, { status: "cancelled", reason });
      yield* Registration.sync(domain);
      yield* World.work;
      assert.deepStrictEqual(yield* told(domain), { needsCode: true, lacksCode: false, isDue: true, failure: reason });
      World.isWith(yield* Effect.flip(say(domain, null)), { rule: "auth_code_required" });

      yield* say(domain, "new");
      assert.deepStrictEqual([yield* asked, yield* kept], [2, "new"]);
      assert.deepStrictEqual(yield* World.failures, []);
      World.isWith(yield* World.domainNow(domain.id), { status: "pending_transfer", transferFailure: null });
    }),
  );

  test.effect("needs none where its registry wants none", () =>
    Effect.gen(function* () {
      const { domain } = yield* World.holding({ kind: "transfer", authCode: null }, { authCodeRequired: false });
      World.isWith(yield* World.domainNow(domain.id), { status: "pending_transfer" });
      yield* World.atRegistrar(name, { status: "cancelled" });
      yield* Registration.sync(domain);
      yield* World.work;
      assert.deepStrictEqual(yield* told(domain), { needsCode: false, lacksCode: false, isDue: true, failure: "" });
      yield* say(domain, null);
      World.isWith(yield* World.domainNow(domain.id), { status: "pending_transfer" });
      assert.deepStrictEqual([yield* asked, yield* kept], [2, null]);
    }),
  );

  test.effect("is no matter of anybody else, nor of a domain that is here or new", () =>
    Effect.gen(function* () {
      const { domain } = yield* ordered;
      const { id: other } = yield* World.addCustomer();
      assert.strictEqual((yield* Effect.flip(World.onAccount(other, begin(domain.id))))._tag, "NotFound");
      const { order } = yield* World.order(other, { domains: [World.cartDomain("other.com")] });
      const { domains } = yield* inquiry(ofAccount(other)(Orders.view(order.id)));
      const refusals = yield* Effect.forEach(domains, ({ id }) => Effect.flip(World.onAccount(other, begin(id))));
      World.isWith(refusals[0], { rule: "domain_not_in_state" });
    }),
  );

  test.effect("is not tried again and again", () =>
    Effect.gen(function* () {
      const { domain } = yield* ordered;
      yield* Effect.repeat(say(domain, "guess"), { times: 19 });
      assert.strictEqual((yield* Effect.flip(say(domain, "guess")))._tag, "TooMany");
    }),
  );
});
