import { assert, layer } from "@effect/vitest";
import { and, eq } from "drizzle-orm";
import { Array, Effect, HashMap, Ref, Result, Struct } from "effect";

import { Amount, zero } from "#domain/Amount";
import { convert, type Quoted } from "#domain/Money";
import { CurrencyCode, Extension } from "#domain/Text";
import * as Currencies from "#server/Currencies";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { inquiry, operation } from "#server/Operation";

import * as World from "../support/world.ts";

const eur = CurrencyCode.make("EUR");
const jpy = CurrencyCode.make("JPY");
const chf = CurrencyCode.make("CHF");
const com = Extension.make(".com");

/** What a euro was worth on a day in December. */
const december = HashMap.make([eur, 1], [World.usd, 1.0704], [jpy, 172.87], [CurrencyCode.make("GBP"), 0.83648]);

const publish = (rates: HashMap.HashMap<CurrencyCode, number>) =>
  World.Outside.use(({ exchangeRates }) => Ref.set(exchangeRates, rates));

const asked = World.Outside.use(({ calls }) =>
  Effect.map(
    Ref.get(calls),
    Array.filter((call) => call === "exchange rates"),
  ),
);

/** Asks the bank, and takes what it says. */
const taking = Effect.andThen(Currencies.lookUp, operation(Currencies.takeRates));

const ratesNow = Effect.map(
  inquiry(Currencies.list),
  Array.map(({ code, rate }) => [code, rate]),
);

const taken = Database.use(({ read }) => read.query.activities.findMany({ orderBy: { id: "asc" } })).pipe(
  Effect.map(
    Array.filterMap(({ activity }) =>
      activity._tag === "ExchangeRatesTaken" ? Result.succeed(activity) : Result.failVoid,
    ),
  ),
);

const dollar: Quoted = { code: World.usd, decimals: 2, rate: 1 };
const yen: Quoted = { code: jpy, decimals: 0, rate: 172.87 / 1.0704 };
const inYen = (cents: number) => convert(Amount.make(cents), dollar, yen);

const inJpy = Database.use(({ read }) =>
  Effect.all({
    product: read
      .select({ cycle: tables.prices.cycle, price: tables.prices.price, setupFee: tables.prices.setupFee })
      .from(tables.prices)
      .where(eq(tables.prices.currency, jpy))
      .orderBy(tables.prices.cycle),
    domain: read
      .select({
        register: tables.tldPrices.register,
        transfer: tables.tldPrices.transfer,
        renew: tables.tldPrices.renew,
      })
      .from(tables.tldPrices)
      .where(and(eq(tables.tldPrices.currency, jpy), eq(tables.tldPrices.tld, com))),
    fees: read
      .select({ idProtection: tables.tldFees.idProtection, records: tables.tldFees.records })
      .from(tables.tldFees)
      .where(eq(tables.tldFees.currency, jpy)),
  }),
);

layer(World.layer, { buildPerTest: true })("Exchange rates", (test) => {
  test.effect("are taken for the currencies that the bank publishes, told in the default one", () =>
    Effect.gen(function* () {
      yield* operation(Currencies.add({ code: eur, decimals: 2, rate: 0.9 }));
      yield* operation(Currencies.add({ code: chf, decimals: 2, rate: 0.95 }));
      yield* publish(december);
      yield* taking;
      assert.deepStrictEqual(yield* ratesNow, [
        [World.usd, 1],
        [chf, 0.95],
        [eur, 1 / 1.0704],
        [jpy, 172.87 / 1.0704],
      ]);
      assert.deepStrictEqual(Array.map(yield* taken, Struct.omit(["_tag"])), [
        { day: World.begin, pricesFollowed: false },
      ]);

      yield* taking;
      assert.lengthOf(yield* taken, 1, "nothing changed");
    }),
  );

  test.effect("make the prices in other currencies anew from those in the default one, if they follow them", () =>
    Effect.gen(function* () {
      const productId = yield* World.addProduct({ prices: { monthly: 1000 } });
      yield* World.charge({ idProtection: Amount.make(500) });
      yield* operation(
        Effect.gen(function* () {
          const writer = yield* Writer;
          const one = Amount.make(1);
          yield* writer.insert(tables.prices).values([
            { productId, currency: jpy, cycle: "monthly", price: Amount.make(100_000), setupFee: Amount.make(500) },
            { productId, currency: jpy, cycle: "annually", price: Amount.make(99_999), setupFee: zero },
          ]);
          yield* writer
            .insert(tables.tldPrices)
            .values({ tld: com, currency: jpy, years: 1, register: one, renew: one });
          yield* writer.insert(tables.tldFees).values({ tld: com, currency: jpy, idProtection: one, records: one });
        }),
      );
      const before = yield* inJpy;
      yield* publish(december);
      yield* taking;
      assert.deepStrictEqual(yield* inJpy, before, "they do not follow");

      yield* World.setRules({ pricesFollowRates: true });
      yield* taking;
      assert.deepStrictEqual(yield* inJpy, {
        product: [
          { cycle: "monthly", price: inYen(1000), setupFee: zero },
          // There is no price in the default currency to follow.
          { cycle: "annually", price: Amount.make(99_999), setupFee: zero },
        ],
        domain: [{ register: inYen(1200), transfer: inYen(1200), renew: inYen(1200) }],
        fees: [{ idProtection: inYen(500), records: null }],
      });
      assert.deepStrictEqual(Array.map(yield* taken, Struct.get("pricesFollowed")), [false, true]);

      yield* taking;
      assert.lengthOf(yield* taken, 2, "nothing changed");
    }),
  );

  test.effect("are noted when they are looked up, with what they would change, and hold once they are taken", () =>
    Effect.gen(function* () {
      const productId = yield* World.addProduct({
        prices: { monthly: 1000, annually: 10_000 },
        values: { name: { en: "Starter" } },
      });
      const inOne = { productId, currency: jpy, setupFee: zero };
      yield* operation(
        Writer.use((writer) =>
          writer.insert(tables.prices).values([
            { ...inOne, cycle: "monthly", price: Amount.make(1500) },
            { ...inOne, cycle: "annually", price: Amount.make(15_000) },
          ]),
        ),
      );
      yield* World.addCustomer();
      const seen = inquiry(Currencies.exchangeView);
      World.isWith(yield* seen, { publishedOn: null, prices: [], repriced: 0 });

      yield* publish(december);
      yield* Currencies.lookUp;
      const { currencies, prices, publishedOn } = yield* seen;
      assert.strictEqual(publishedOn, World.begin);
      assert.deepStrictEqual(prices, [], "they do not follow");
      assert.deepStrictEqual(
        Array.map(currencies, ({ code, customers, published, rate }) => [code, customers, rate, published]),
        [
          [World.usd, 1, 1, null],
          [jpy, 0, 150, 172.87 / 1.0704],
        ],
      );

      yield* World.setRules({ pricesFollowRates: true });
      const inCurrency = (amount: number) => ({ amount: Amount.make(amount), currency: { code: jpy, decimals: 0 } });
      assert.deepStrictEqual<unknown>((yield* seen).prices, [
        {
          productId,
          name: { en: "Starter" },
          cycle: "monthly",
          changes: [{ now: inCurrency(1500), next: inCurrency(inYen(1000)) }],
        },
      ]);

      yield* operation(Currencies.takeRates);
      World.isWith(yield* seen, { prices: [], repriced: 0 });
    }),
  );

  test.effect("are not taken if the bank does not publish the default currency", () =>
    Effect.gen(function* () {
      yield* operation(Currencies.add({ code: chf, decimals: 2, rate: 0.95 }));
      yield* operation(Currencies.makeStandard(chf));
      const before = yield* ratesNow;
      yield* publish(december);
      const refusal = yield* Effect.flip(taking);
      assert.strictEqual("rule" in refusal ? refusal.rule : refusal._tag, "currency_not_published");
      assert.deepStrictEqual(yield* ratesNow, before);
    }),
  );

  test.effect("are not asked for without other currencies, nor daily unless that is wanted", () =>
    Effect.gen(function* () {
      yield* publish(december);
      yield* operation(Currencies.remove(jpy));
      yield* Currencies.lookUp;
      assert.deepStrictEqual(yield* asked, []);

      yield* operation(Currencies.add({ code: eur, decimals: 2, rate: 0.9 }));
      yield* World.dailyWork;
      assert.deepStrictEqual(yield* asked, []);
      yield* World.setRules({ ratesDaily: true });
      yield* World.dailyWork;
      assert.deepStrictEqual(yield* asked, ["exchange rates"]);
    }),
  );
});
