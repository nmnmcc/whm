import { assert, layer } from "@effect/vitest";
import { Array, Effect, Option, Ref, Struct } from "effect";

import { dollars, priceList } from "#demo/Registry";
import { Amount } from "#domain/Amount";
import { Markup, type PriceRule } from "#domain/Costs";
import type { CostChangeFilter, ExtensionPricing } from "#domain/ExtensionPrices";
import type { ExtensionStart } from "#domain/Extensions";
import { OwnAmount } from "#domain/OwnAmount";
import { Rate } from "#domain/Rate";
import { CurrencyCode, Extension } from "#domain/Text";
import * as Currencies from "#server/Currencies";
import * as ExtensionPrices from "#server/ExtensionPrices";
import * as Extensions from "#server/Extensions";
import { inquiry, operation } from "#server/Operation";
import * as Pricing from "#server/Pricing";
import * as TaxRules from "#server/TaxRules";

import * as World from "../support/world.ts";

const com = Extension.make(".com");
const org = Extension.make(".org");
const jpy = CurrencyCode.make("JPY");

const rule = (values: Partial<PriceRule> = {}): PriceRule => ({
  markup: Markup.cases.Share.make({ rate: Rate.make(20_000) }),
  ending: 95,
  years: 2,
  redemption: true,
  onlyRaises: false,
  isAutomatic: false,
  ...values,
});
const pricing = (
  values: Partial<PriceRule> = {},
  extensions: ExtensionPricing["extensions"] = [com, org],
): ExtensionPricing => ({ extensions, registrar: "namesilo", rule: rule(values) });

const read = ExtensionPrices.follow("namesilo");
const start = (...extensions: ReadonlyArray<ExtensionStart>) => operation(ExtensionPrices.start({ extensions }));
const setPrices = (input: ExtensionPricing) => operation(ExtensionPrices.price(input));

/** Has the registrar ask something else for a domain with .com. */
const ask = (amount: string) =>
  Effect.flatMap(World.Outside, ({ costs }) =>
    Ref.set(
      costs,
      Array.map(priceList, (one) =>
        one.extension === com
          ? { ...one, register: dollars(amount), transfer: dollars(amount), renew: dollars(amount) }
          : one,
      ),
    ),
  );

const entryOf = (extension: Extension) =>
  Effect.map(inquiry(ExtensionPrices.list({})), (all) =>
    Option.getOrUndefined(Array.findFirst(all, (one) => one.extension === extension)),
  );
const registrar = Effect.map(inquiry(ExtensionPrices.state), ({ registrars: [first] }) => first);

/** The same for each year, and nothing for a redemption unless it is said. */
const yearly = (year: number | null, redemption: number | null = null) => ({
  register: year,
  transfer: year,
  renew: year,
  redemption,
});

const changes = (filter: CostChangeFilter = {}) =>
  Effect.map(inquiry(ExtensionPrices.changes(filter)), Struct.get("entries"));

const pricesOf = (extension: Extension) =>
  Effect.map(inquiry(Extensions.view(extension)), ({ prices }) =>
    Array.map(
      prices,
      ({ currency, groupId, register, renew, transfer, years }) =>
        [groupId === null ? currency : "group", years, register, transfer, renew] as const,
    ),
  );

const ruleOf = <A, E extends { readonly _tag: string }, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.map(Effect.flip(effect), (error) => ("rule" in error ? error.rule : error._tag));

layer(World.layer, { buildPerTest: true })("What a registrar asks", (test) => {
  test.effect("stands beside what customers pay, with what is left", () =>
    Effect.gen(function* () {
      World.isWith(yield* entryOf(com), { costs: yearly(null), margins: yearly(null), changedAt: null });
      World.isWith(yield* registrar, { registrar: "namesilo", readAt: null, unsold: 0 });

      yield* read;
      World.isWith(yield* entryOf(com), {
        registrar: "namesilo",
        costs: yearly(1044, 7000),
        prices: yearly(1200),
        margins: yearly(156),
        // What it tells for the first time is no change.
        changedAt: null,
      });
      World.isWith(yield* registrar, { withoutRate: [], unsold: priceList.length - 1 });
      const [dev] = yield* inquiry(ExtensionPrices.unsold("namesilo"));
      World.isWith(dev, { extension: ".dev", costs: yearly(1120, 8000) });
      assert.lengthOf(yield* changes(), 0);
    }),
  );

  test.effect("is less than a price by the taxes that it contains as well", () =>
    Effect.gen(function* () {
      yield* World.setRules({ taxes: true, taxInclusive: true, taxDomains: true });
      const vat = {
        level: 1,
        country: null,
        area: null,
        name: { en: "VAT" },
        rate: Rate.make(20_000),
        follows: false,
      } as const;
      yield* operation(TaxRules.add(vat));
      yield* read;
      World.isWith(yield* entryOf(com), { prices: yearly(1200), margins: yearly(1000 - 1044) });
      const [proposal] = yield* inquiry(ExtensionPrices.propose(pricing({}, [com])));
      World.isWith(proposal?.steps.register ?? undefined, {
        cost: 1044,
        markup: 209,
        taxes: 251,
        raise: 91,
        price: 1595,
      });
    }),
  );

  test.effect("is written down once it changes, and leads to no other price by itself", () =>
    Effect.gen(function* () {
      yield* read;
      yield* setPrices(pricing({}, [com]));
      yield* ask("12.00");
      yield* World.setDay("2025-02-01");
      yield* read;
      yield* read;
      const found = yield* changes();
      assert.sameMembers(Array.map(found, Struct.get("kind")), ["register", "renew", "transfer"]);
      World.isWith(found[0], { extension: ".com", before: 1044, after: 1200, price: 1295, margin: 95, byRule: 1495 });
      World.isWith(yield* entryOf(com), { prices: yearly(1295, 8495), changedAt: found[0]?.changedAt });
      assert.lengthOf(yield* changes({ search: ".org" }), 0);
      assert.lengthOf(yield* changes({ registrar: "namecheap" }), 0);
    }),
  );

  test.effect("is told of extensions that are not sold here only if somebody asks for them", () =>
    Effect.gen(function* () {
      const { costs } = yield* World.Outside;
      yield* read;
      yield* Ref.update(
        costs,
        Array.filter(({ extension }) => extension !== org),
      );
      yield* read;
      assert.lengthOf(yield* changes(), 0);
      const found = yield* changes({ show: "all", search: "org" });
      assert.lengthOf(found, 4);
      World.isWith(found[0], { extension: ".org", isSold: false, after: null, price: null, byRule: null });
    }),
  );

  test.effect("has the prices follow whose rules say so", () =>
    Effect.gen(function* () {
      yield* read;
      yield* setPrices(pricing({ isAutomatic: true }, [com]));
      yield* setPrices(pricing({}, [org]));
      yield* ask("12.00");
      yield* World.liveThrough("2025-02-01");
      World.isWith(yield* entryOf(com), { prices: yearly(1495, 8495), margins: yearly(295, 1495) });
      World.isWith(yield* entryOf(org), { prices: { ...yearly(1495, 8495), register: 1095 } });
    }),
  );

  test.effect("is asked for again if the registrar does not answer that day", () =>
    Effect.gen(function* () {
      const { trouble } = yield* World.Outside;
      yield* World.setDay("2025-02-01");
      yield* Ref.set(trouble, World.unreachable);
      yield* World.dailyWork;
      yield* Ref.set(trouble, undefined);
      yield* World.work;
      World.isWith(yield* entryOf(com), { costs: yearly(1044, 7000) });
    }),
  );
});

layer(World.layer, { buildPerTest: true })("A rule for prices", (test) => {
  test.effect("makes them in every currency and for several years", () =>
    Effect.gen(function* () {
      yield* read;
      const { id: groupId } = yield* World.addGroup("Resellers", { discount: Rate.make(0) });
      const before = yield* inquiry(Extensions.view(com));
      const own = { currency: World.usd, groupId, years: 1, register: Amount.make(900), transfer: null, renew: null };
      const { extension: _, ...edited } = before;
      yield* operation(Extensions.edit(com, { ...edited, prices: [...edited.prices, own] }));
      yield* World.charge({ idProtection: Amount.make(250) });

      yield* setPrices(pricing());
      assert.deepStrictEqual<unknown>(yield* pricesOf(com), [
        ["JPY", 1, 1879, 1879, 1879],
        ["JPY", 2, 3758, null, 3758],
        ["group", 1, 900, null, null],
        ["USD", 1, 1295, 1295, 1295],
        ["USD", 2, 2590, null, 2590],
      ]);
      const view = yield* inquiry(Extensions.view(org));
      World.isWith(view, { registrar: "namesilo", authCodeRequired: true, categories: [] });
      assert.deepStrictEqual<unknown>(Array.map(view.fees, Struct.pick(["currency", "idProtection", "redemption"])), [
        { currency: "JPY", idProtection: null, redemption: 12_600 },
        { currency: "USD", idProtection: null, redemption: 8495 },
      ]);
      const kept = (yield* inquiry(Extensions.view(com))).fees;
      World.isWith(Array.findFirst(kept, ({ currency }) => currency === World.usd).pipe(Option.getOrUndefined), {
        idProtection: 250,
        redemption: 8495,
      });
      // One that was not on sale is the last of the store.
      const listed = yield* inquiry(ExtensionPrices.list({ years: 2 }));
      World.isWith(Array.last(listed).pipe(Option.getOrUndefined), {
        extension: ".org",
        costs: { register: 850 + 1180, transfer: null, renew: 2 * 1180, redemption: 7000 },
        prices: { register: 1095 + 1495, transfer: null, renew: 2 * 1495, redemption: 8495 },
      });
    }),
  );

  test.effect("tells beforehand what it would make, and changes nothing by that", () =>
    Effect.gen(function* () {
      yield* read;
      const before = yield* pricesOf(com);
      const [first, second] = yield* inquiry(ExtensionPrices.propose(pricing({ ending: null })));
      World.isWith(first, {
        extension: ".com",
        before: yearly(1200),
        after: yearly(1253, 8400),
        marginsBefore: yearly(156),
        marginsAfter: yearly(209, 1400),
        others: [{ currency: "JPY", prices: yearly(1879, 12_600) }],
      });
      World.isWith(first?.steps.register ?? undefined, { cost: 1044, markup: 209, taxes: 0, raise: 0, price: 1253 });
      World.isWith(second, {
        extension: ".org",
        before: yearly(null),
        after: { ...yearly(1416, 8400), register: 1020 },
      });
      assert.deepStrictEqual(yield* pricesOf(com), before);
      assert.strictEqual(yield* ruleOf(inquiry(Extensions.view(org))), "NotFound");
    }),
  );

  test.effect("can leave higher prices and the fee for redemption alone", () =>
    Effect.gen(function* () {
      yield* read;
      yield* World.charge({ redemption: Amount.make(5000) });
      const low = {
        redemption: false,
        ending: null,
        markup: Markup.cases.Fixed.make({ amount: OwnAmount.make(100) }),
        years: 1,
      };
      yield* setPrices(pricing({ ...low, onlyRaises: true }, [com]));
      World.isWith(yield* entryOf(com), { prices: yearly(1200, 5000) });
      yield* setPrices(pricing(low, [com]));
      World.isWith(yield* entryOf(com), { prices: yearly(1144, 5000) });
    }),
  );

  test.effect("makes them from what staff have entered, as long as no registrar says it", () =>
    Effect.gen(function* () {
      const nl = Extension.make(".nl");
      yield* operation(Extensions.add({ extension: nl, ...World.anExtension({ cost: OwnAmount.make(500) }) }));
      yield* setPrices(pricing({}, [nl]));
      World.isWith(yield* entryOf(nl), {
        registrar: null,
        costs: yearly(500),
        prices: yearly(695),
        margins: yearly(195),
      });
    }),
  );

  test.effect("needs an exchange rate, and an extension that the registrar has", () =>
    Effect.gen(function* () {
      yield* read;
      const unknown = pricing({}, [Extension.make(".example")]);
      assert.strictEqual(yield* ruleOf(setPrices(unknown)), "NotFound");
      assert.strictEqual(yield* ruleOf(setPrices({ ...pricing(), registrar: null })), "NotFound");

      yield* setPrices(pricing({ markup: Markup.cases.Fixed.make({ amount: OwnAmount.make(200) }) }, [com]));
      yield* operation(Currencies.makeStandard(jpy));
      const kept = yield* entryOf(com);
      World.isWith(kept?.rule ?? undefined, { markup: { _tag: "Fixed", amount: 300 } });
      yield* operation(Extensions.remove(com));
      yield* operation(Currencies.remove(World.usd));
      World.isWith(yield* registrar, { withoutRate: ["USD"] });
      const [first] = yield* inquiry(ExtensionPrices.unsold("namesilo"));
      World.isWith(first, { costs: yearly(null) });
      assert.strictEqual(yield* ruleOf(setPrices(pricing())), "currency_without_rate");
    }),
  );
});

layer(World.layer, { buildPerTest: true })("A further extension", (test) => {
  const dev = Extension.make(".dev");
  const example = Extension.make(".example");

  test.effect("is told of beforehand, with who has it and the rule that most have", () =>
    Effect.gen(function* () {
      const asked = { extensions: [com, dev, example] };
      const unread = yield* inquiry(ExtensionPrices.offers(asked));
      World.isWith(unread.rule, { markup: { _tag: "Share", rate: 20_000 }, years: 10, isAutomatic: false });
      assert.deepStrictEqual<unknown>(Array.flatMap(unread.extensions, Struct.get("registrars")), []);

      yield* read;
      yield* setPrices(pricing({ years: 3 }));
      const { extensions, rule: most } = yield* inquiry(ExtensionPrices.offers(asked));
      assert.deepStrictEqual(most, rule({ years: 3 }));
      assert.deepStrictEqual<unknown>(extensions, [
        { extension: com, isHere: true, registrars: [{ registrar: "namesilo", costs: yearly(1044, 7000) }] },
        { extension: dev, isHere: false, registrars: [{ registrar: "namesilo", costs: yearly(1120, 8000) }] },
        { extension: example, isHere: false, registrars: [] },
      ]);
    }),
  );

  test.effect("gets its registrar and its prices by itself, or those that staff give it", () =>
    Effect.gen(function* () {
      yield* read;
      yield* setPrices(pricing());
      const category = yield* operation(Extensions.addCategory({ name: { en: "New" }, extensions: [] }));
      const year = { register: Amount.make(900), transfer: null, renew: Amount.make(1100) };
      yield* start(
        { extension: dev, categories: [category] },
        { extension: example, registrar: null, cost: OwnAmount.make(700), prices: year },
      );

      World.isWith(yield* inquiry(Extensions.view(dev)), {
        registrar: "namesilo",
        categories: [category],
        isOnSale: true,
        cost: null,
      });
      World.isWith(yield* entryOf(dev), { rule: rule(), prices: yearly(1395, 9695) });
      World.isWith(yield* inquiry(Extensions.view(example)), { registrar: null, cost: 700, categories: [] });
      World.isWith(yield* entryOf(example), { rule: null });
      assert.deepStrictEqual<unknown>(yield* pricesOf(example), [
        ["JPY", 1, 1350, null, 1650],
        ["JPY", 2, 3000, null, 3300],
        ["USD", 1, 900, null, 1100],
        ["USD", 2, 2000, null, 2200],
      ]);
      const listed = yield* inquiry(ExtensionPrices.list({}));
      assert.deepStrictEqual<unknown>(Array.map(listed, Struct.get("extension")), [com, org, dev, example]);
    }),
  );

  test.effect("is there without prices as long as nobody knows what it costs", () =>
    Effect.gen(function* () {
      yield* start({ extension: example });
      World.isWith(yield* entryOf(example), { registrar: null, prices: yearly(null) });
      assert.strictEqual(yield* ruleOf(start({ extension: dev }, { extension: example })), "tlds_pkey");
      assert.isUndefined(yield* entryOf(dev));
    }),
  );
});

layer(World.layer, { buildPerTest: true })("Several extensions at once", (test) => {
  test.effect("change only in what is said", () =>
    Effect.gen(function* () {
      const one = yield* operation(Extensions.addCategory({ name: { en: "One" }, extensions: [] }));
      const other = yield* operation(Extensions.addCategory({ name: { en: "Other" }, extensions: [] }));
      const year = { years: 1, register: Amount.make(1000), transfer: Amount.make(900), renew: Amount.make(1100) };
      const price = { currency: World.usd, groupId: null, ...year };
      yield* operation(
        Extensions.add({
          extension: org,
          ...World.anExtension({ registrar: "namesilo", label: "new", categories: [one], prices: [price] }),
        }),
      );
      yield* operation(
        Extensions.change({
          extensions: [com, org],
          label: "sale",
          categories: [other],
          years: 2,
          extras: { records: Amount.make(200), idProtection: null },
        }),
      );
      const changed = yield* inquiry(Extensions.view(org));
      World.isWith(changed, { registrar: "namesilo", authCodeRequired: true, label: "sale", categories: [other] });
      assert.deepStrictEqual<unknown>(yield* pricesOf(org), [
        ["USD", 1, 1000, 900, 1100],
        ["USD", 2, 2100, null, 2200],
      ]);
      assert.deepStrictEqual<unknown>(Array.map(changed.fees, Struct.pick(["currency", "records", "idProtection"])), [
        { currency: jpy, records: 300, idProtection: null },
        { currency: "USD", records: 200, idProtection: null },
      ]);
    }),
  );

  test.effect("can be taken off sale, and domains with them are renewed all the same", () =>
    Effect.gen(function* () {
      const { customer, domain } = yield* World.holding();
      yield* operation(Extensions.change({ extensions: [com], isOnSale: false }));
      const cart = World.order(customer.id, { domains: [World.cartDomain("ada.com")] });
      assert.strictEqual(yield* ruleOf(cart), "domain_not_offered");
      assert.isFalse(yield* inquiry(Extensions.areSold));
      const buyer = { currency: World.usd, groupId: null };
      const { prices } = yield* inquiry(Pricing.findExtension(buyer, domain.extension));
      World.isWith(prices[0], { register: null, transfer: null, renew: 1200 });
    }),
  );

  test.effect("are refused if one of them is not there", () =>
    Effect.gen(function* () {
      assert.strictEqual(
        yield* ruleOf(operation(Extensions.change({ extensions: [com, org], label: "hot" }))),
        "NotFound",
      );
      World.isWith(yield* inquiry(Extensions.view(com)), { label: null });
    }),
  );
});
