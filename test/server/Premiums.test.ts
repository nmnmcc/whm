import { assert, layer } from "@effect/vitest";
import { Array, Effect, Option, Ref, Schema, Struct } from "effect";

import type { Markup, PremiumPricing } from "#domain/Costs";
import { OwnAmount } from "#domain/OwnAmount";
import { Rate } from "#domain/Rate";
import { FoundDomains } from "#domain/Store";
import { CurrencyCode, Extension, HostName } from "#domain/Text";
import * as Currencies from "#server/Currencies";
import { Database } from "#server/database/Database";
import * as Domains from "#server/Domains";
import * as Extensions from "#server/Extensions";
import { inquiry, Office, ofAccount, operation } from "#server/Operation";
import * as Renewals from "#server/Renewals";
import * as Store from "#server/Store";

import * as World from "../support/world.ts";

const guest: Store.Visitor = { language: "en", customerId: null };
const jpy = CurrencyCode.make("JPY");
const name = HostName.make("premium.com");

const share = (rate: number): Markup => ({ _tag: "Share", rate: Rate.make(rate) });
/** Half as much again for the cheapest, twenty dollars for others, and a tenth for the dearest. */
const pricing: PremiumPricing = {
  ranges: [
    { below: OwnAmount.make(20_000), markup: { _tag: "Fixed", amount: OwnAmount.make(2000) } },
    { below: OwnAmount.make(10_000), markup: share(50_000) },
  ],
  beyond: share(10_000),
};
const sell = World.setRules({ premiumDomains: pricing });

const search = (wanted: string, visitor = guest) =>
  Effect.tap(Store.findDomains({ wanted: World.wish(wanted) }, visitor), (found) =>
    Schema.decodeEffect(Schema.toType(FoundDomains), { onExcessProperty: "error" })(found),
  );
const priceOf = (visitor = guest) =>
  Effect.map(search("premium.com", visitor), ({ domains: [first] }) => first?.premium);

const refusalOf = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.map(Effect.flip(effect), (error) =>
    Schema.is(Schema.Struct({ rule: Schema.String, part: Schema.optional(Schema.String) }))(error)
      ? [error.rule, error.part]
      : error,
  );
const moved = (one: string) => ({ domains: [World.cartDomain(one, { kind: "transfer", authCode: "secret" })] });
const wanted = (...names: ReadonlyArray<string>) => ({ domains: Array.map(names, (one) => World.cartDomain(one)) });
/** What the registrar was told, beside what it was asked. */
const told = World.Outside.use(({ calls }) => Ref.get(calls));
/** The names of the suggestions for one. */
const suggested = (text: string) =>
  Effect.map(Store.suggestDomains({ wanted: World.wish(text) }, guest), ({ domains }) =>
    Array.map(domains, Struct.get("name")),
  );
const alsoSell = (extension: string, registrar: "namesilo" | "resellerclub" | null) =>
  operation(World.addExtension(extension, { registrar }));

layer(World.layer, { buildPerTest: true })("Names for which the registry wants more", (test) => {
  test.effect("are nothing that can be ordered unless the operator sells them", () =>
    Effect.gen(function* () {
      const { domains } = yield* search("premium");
      World.isWith(domains[0], { name, state: "premium", premium: null });
      assert.deepStrictEqual(yield* refusalOf(Store.confirm(wanted("premium.com"))), [
        "domain_not_offered",
        "domains.0",
      ]);
    }),
  );

  test.effect("cost what the registrar asks, with the margin for that price", () =>
    Effect.gen(function* () {
      yield* sell;
      assert.deepStrictEqual<unknown>(yield* priceOf(), { register: 26_400, renew: 20_000 });
      assert.deepStrictEqual<unknown>(yield* priceOf({ ...guest, currency: jpy }), { register: 39_600, renew: 30_000 });

      const group = yield* World.addGroup("Friends", { discount: Rate.make(10_000) });
      const { id } = yield* World.addCustomer("Grace", { groupId: group.id });
      assert.deepStrictEqual<unknown>(yield* priceOf({ ...guest, customerId: id }), {
        register: 23_760,
        renew: 18_000,
      });
    }),
  );

  test.effect("are ordered for the price that was found, and registered for what the registrar asked", () =>
    Effect.gen(function* () {
      yield* sell;
      yield* search("premium.com");
      const cart = {
        products: [],
        renewals: [],
        renewedServices: [],
        promotion: null,
        domains: [World.cartDomain("premium.com")],
      };
      const quoted = yield* inquiry(Store.quote(cart, guest));
      World.isWith(quoted, { total: 26_400 });
      World.isWith(quoted.domains[0], { premium: true });
      World.isWith(quoted.later[0], { months: 12, amount: 20_000 });
      const forLong = { ...cart, domains: [World.cartDomain("premium.com", { years: 2 })] };
      const [refused] = (yield* inquiry(Store.quote(forLong, guest))).domains;
      assert.deepStrictEqual(refused?.refusal, { rule: "domain_not_offered" });

      yield* Store.confirm(cart);
      const { customer, domain } = yield* World.holding({ name: "premium.com" });
      World.isWith(domain, { status: "active", firstAmount: 26_400, recurringAmount: 20_000 });
      assert.deepStrictEqual(yield* told, ["register premium.com for 240"]);
      World.isWith(yield* inquiry(Domains.staffView(domain.id)), {
        isPremium: true,
        premium: { renewal: 180, currency: World.usd },
      });

      // The price list of the extension says nothing about it, and nor do other numbers of years.
      const [renewable] = (yield* inquiry(ofAccount(customer.id)(Renewals.renewable({})))).entries;
      assert.deepStrictEqual<unknown>(
        Array.map(renewable?.offers ?? [], ({ price, years }) => [years, price.amount]),
        [[1, 20_000]],
      );
    }),
  );

  test.effect("are offered for one year only, also where others can be had for longer", () =>
    Effect.gen(function* () {
      yield* sell;
      yield* operation(Extensions.change({ extensions: [Extension.make(".com")], years: 3 }));
      yield* search("premium.com");
      const domains = [World.cartDomain("example.com", { years: 2 }), World.cartDomain("premium.com", { years: 2 })];
      const cart = { products: [], renewals: [], renewedServices: [], promotion: null, domains };
      const quoted = yield* inquiry(Store.quote(cart, guest));
      assert.deepStrictEqual(Array.map(quoted.domains, Struct.get("refusal")), [null, { rule: "premium_yearly" }]);
      assert.strictEqual(quoted.total, 2400);
    }),
  );

  test.effect("are renewed for what they cost then", () =>
    Effect.gen(function* () {
      yield* sell;
      yield* search("premium.com");
      const { customer, domain } = yield* World.holding({ name: "premium.com" });
      yield* World.setRules({
        premiumDomains: { ranges: [], beyond: { _tag: "Share", rate: 50_000 } },
        invoiceDaysBefore: { months: 14, years: 14, domains: 14 },
      });
      yield* World.liveThrough("2026-01-02");
      const [invoice] = yield* World.unpaid(customer.id);
      assert.isDefined(invoice);
      World.isWith(invoice, { total: 27_000 });
      yield* World.pay(invoice, "again");
      yield* World.work;
      assert.deepStrictEqual(Array.last(yield* told), Option.some("renew 1 premium.com for 180"));
      World.isWith(yield* World.domainNow(domain.id), { status: "active", expiresOn: "2027-01-15" });

      // What was agreed last holds once they are not sold any more.
      yield* World.setRules({ premiumDomains: null });
      yield* World.liveThrough("2027-01-02");
      World.isWith((yield* World.unpaid(customer.id))[0], { total: 27_000 });
    }),
  );

  test.effect("cost what was agreed, and their renewals as much as before, once another currency is the default", () =>
    Effect.gen(function* () {
      yield* World.setRules({ premiumDomains: pricing, invoiceDaysBefore: { months: 14, years: 14, domains: 14 } });
      yield* search("premium.com");
      const { customer, domain } = yield* World.holding({ name: "premium.com" });
      yield* operation(Currencies.makeStandard(jpy));
      World.isWith(yield* World.domainNow(domain.id), { firstAmount: 26_400, recurringAmount: 20_000 });
      yield* World.liveThrough("2026-01-02");
      World.isWith((yield* World.unpaid(customer.id))[0], { total: 20_000 });
    }),
  );

  test.effect("are followed by staff when the registrar asks another price", () =>
    Effect.gen(function* () {
      yield* sell;
      yield* search("premium.com");
      const { customer, domain } = yield* World.holding({ name: "premium.com" });
      const { agreed, agreedExtras, expiresOn, gateway, language, notes, registrant, registrar, status } =
        yield* inquiry(Domains.staffView(domain.id));
      const values = { agreed, agreedExtras, expiresOn, gateway, language, notes, registrant, registrar, status };
      const edit = (changes: { readonly years: number; readonly premiumRenewal?: number }) =>
        World.onAccount(customer.id, Domains.edit(domain.id, { ...values, ...changes }));
      assert.deepStrictEqual(yield* refusalOf(edit({ years: 2 })), ["premium_yearly", undefined]);
      yield* edit({ years: 1, premiumRenewal: 90.5 });
      yield* World.liveThrough("2025-01-16");
      World.isWith(yield* World.domainNow(domain.id), { recurringAmount: 13_575 });
      World.isWith(yield* inquiry(Domains.staffView(domain.id)), { premium: { renewal: 90.5, currency: World.usd } });
    }),
  );

  test.effect("keep their margins when another currency becomes the standard one", () =>
    Effect.gen(function* () {
      yield* sell;
      yield* operation(Currencies.makeStandard(jpy));
      const { settings } = yield* inquiry(Office);
      assert.deepStrictEqual<unknown>(settings.premiumDomains, {
        ranges: [
          { below: 30_000, markup: { _tag: "Fixed", amount: 3000 } },
          { below: 15_000, markup: share(50_000) },
        ],
        beyond: share(10_000),
      });
      assert.deepStrictEqual<unknown>(yield* priceOf({ ...guest, currency: World.usd }), {
        register: 26_400,
        renew: 20_000,
      });
    }),
  );
});

layer(World.layer, { buildPerTest: true })("The last look before an order", (test) => {
  test.effect("refuses what somebody else has by now", () =>
    Effect.gen(function* () {
      yield* World.holding();
      yield* Store.confirm(wanted("free.com"));
      const refused = yield* Effect.flip(Store.confirm(wanted("free.com", "example.com")));
      // It says which one it is, as whoever ordered goes on with another name.
      World.isWith(refused, { rule: "domain_not_available", part: "domains.1", detail: "example.com" });
    }),
  );

  test.effect("refuses a price that nobody has seen, and accepts it the next time", () =>
    Effect.gen(function* () {
      yield* sell;
      assert.deepStrictEqual(yield* refusalOf(Store.confirm(wanted("premium.com"))), ["price_changed", "domains.0"]);
      yield* Store.confirm(wanted("premium.com"));
      const { read } = yield* Database;
      assert.deepStrictEqual(Array.map(yield* read.query.premiumNames.findMany({}), Struct.get("name")), [name]);
    }),
  );

  test.effect("leaves it to staff to bring such a name from another registrar", () =>
    Effect.gen(function* () {
      yield* sell;
      yield* Store.confirm(moved("example.com"));
      assert.deepStrictEqual(yield* refusalOf(Store.confirm(moved("premium.com"))), [
        "domain_not_offered",
        "domains.0",
      ]);
    }),
  );

  test.effect("takes the order if the registrar does not answer", () =>
    Effect.gen(function* () {
      yield* operation(Extensions.change({ extensions: [Extension.make(".com")], registrar: "namecheap" }));
      yield* Store.confirm(wanted("free.com"));
    }),
  );
});

layer(World.layer, { buildPerTest: true })("Other names for whoever looks for one", (test) => {
  test.effect("are made from words of the language, with the first extensions on sale", () =>
    Effect.gen(function* () {
      yield* World.setRules({ suggestions: 4 });
      yield* alsoSell(".org", "namesilo");
      yield* World.holding({ name: "cafeonline.com" });
      assert.deepStrictEqual<unknown>(yield* suggested("cafe.net"), [
        "cafeonline.org",
        "mycafe.com",
        "mycafe.org",
        "cafeshop.com",
      ]);
      assert.deepStrictEqual<unknown>(Array.take(yield* suggested("blue-cafe"), 2), ["bluecafe.com", "bluecafe.org"]);
      yield* World.setRules({ suggestions: 0 });
      assert.deepStrictEqual(yield* suggested("cafe"), []);
    }),
  );

  test.effect("come from the registrar if it proposes some, and take turns with those of other extensions", () =>
    Effect.gen(function* () {
      yield* alsoSell(".org", "resellerclub");
      yield* alsoSell(".jp", null);
      yield* World.setRules({ suggestedExtensions: [".org", ".jp"], suggestions: 5 });
      assert.deepStrictEqual<unknown>(yield* suggested("Blue Cafe"), [
        "getbluecafe.org",
        "blue-cafe.jp",
        "mybluecafe.org",
        "bluecafeonline.jp",
        "thebluecafe.org",
      ]);
    }),
  );

  test.effect("come after the extensions that the operator puts first", () =>
    Effect.gen(function* () {
      yield* alsoSell(".net", "namesilo");
      yield* alsoSell(".org", "namesilo");
      yield* World.setRules({ spotlight: [".org", ".net"] });
      const { domains } = yield* search("cafe");
      assert.deepStrictEqual<unknown>(Array.map(domains, Struct.get("name")), ["cafe.org", "cafe.net", "cafe.com"]);
    }),
  );
});
