/** What registrars ask of the operator for each extension, and how prices are made from that. */
import { and, inArray, isNull } from "drizzle-orm";
import { Array, Effect, HashMap, HashSet, Option, pipe, Predicate, Struct } from "effect";

import type { Amount } from "#domain/Amount";
import * as Costs from "#domain/Costs";
import { NotFound } from "#domain/Errors";
import { overYears } from "#domain/Extensions";
import { type RegistrarName, registrars } from "#domain/Modules";
import type { Extension } from "#domain/Text";

import { last } from "./Catalog.ts";
import * as Currencies from "./Currencies.ts";
import { Database, Writer } from "./database/Database.ts";
import { tldPrices, tlds } from "./database/schema/index.ts";
import * as Extensions from "./Extensions.ts";
import { refuse } from "./Ledger.ts";
import * as Modules from "./Modules.ts";
import type { ExtensionCosts } from "./modules/Registrar.ts";
import { audit, inquiry, operation } from "./Operation.ts";
import { offered } from "./Registrars.ts";

type Currency = Effect.Success<typeof Currencies.list>[number];

/** Asks a registrar for its whole list of prices. */
const listOf = Effect.fnUntraced(function* (name: RegistrarName) {
  const registrar = yield* Modules.registrar(name);
  const prices = yield* offered(registrar.prices);
  return yield* prices.pipe(Modules.logged(name, "prices", registrars[name].label));
});

/** What a cost is in one of the currencies. Nothing if there is no cost, or no rate for its currency. */
const exchange =
  (currencies: ReadonlyArray<Currency>) =>
  (cost: Costs.Cost | null, to: Currency): Amount | null =>
    Predicate.isNull(cost)
      ? null
      : Option.match(
          Array.findFirst(currencies, ({ code }) => code === cost.currency),
          { onNone: () => null, onSome: (from) => Costs.inCurrency(cost, from, to) },
        );

const currenciesOf = ({ register, renew, restore, transfer }: ExtensionCosts) =>
  pipe(
    [register, renew, restore, transfer],
    Array.filter(Predicate.isNotNull),
    Array.map(({ currency }) => currency),
  );

/** Every extension that a registrar has, with what it costs there and what it costs customers here. */
export const ofRegistrar = Effect.fn("Costs.ofRegistrar")(function* (name: RegistrarName) {
  const found = yield* listOf(name);
  return yield* inquiry(
    Effect.gen(function* () {
      const { read } = yield* Database;
      const currencies = yield* Currencies.list;
      const own = yield* Currencies.standard;
      const everyone = { currency: own.code, groupId: { isNull: true as const } };
      const offers = yield* read.query.tlds.findMany({
        with: { prices: { where: { ...everyone, years: 1 } }, fees: { where: everyone } },
      });
      const offerOf = HashMap.fromIterable(Array.map(offers, (offer) => [offer.tld, offer] as const));
      const known = HashSet.fromIterable(Array.map(currencies, Struct.get("code")));
      const inOwn = exchange(currencies);
      return {
        currency: Struct.pick(own, ["code", "decimals"]),
        withoutRate: pipe(
          Array.flatMap(found, currenciesOf),
          Array.dedupe,
          Array.filter((code) => !HashSet.has(known, code)),
        ),
        extensions: Array.map(found, ({ extension, register, renew, restore, transfer }): Costs.ExtensionCost => ({
          extension,
          costs: {
            register: inOwn(register, own),
            transfer: inOwn(transfer, own),
            renew: inOwn(renew, own),
            redemption: inOwn(restore, own),
          },
          offer: Option.match(HashMap.get(offerOf, extension), {
            onNone: () => null,
            onSome: ({ fees: [fees], prices: [prices], registrar }) => ({
              registrar,
              prices: {
                register: prices?.register ?? null,
                transfer: prices?.transfer ?? null,
                renew: prices?.renew ?? null,
                redemption: fees?.redemption ?? null,
              },
            }),
          }),
        })),
      } satisfies Costs.RegistrarCosts;
    }),
  );
});

/** What customers pay for something that the registrar sells, in one of the currencies. */
export const pricer = Effect.gen(function* () {
  const currencies = yield* Currencies.list;
  const own = yield* Currencies.standard;
  const inOne = exchange(currencies);
  return (cost: Costs.Cost | null, pricing: Costs.Pricing, to: Currency): Amount | null => {
    const amount = inOne(cost, to);
    return Predicate.isNull(amount) ? null : Costs.priceOf(amount, pricing, { own, to });
  };
});

/**
 * Makes the prices of extensions from what a registrar asks at this moment,
 * in every currency. Those of customer groups stay as they are. Extensions
 * that are not on sale yet come to the end of the store.
 */
export const adopt = Effect.fn("Costs.adopt")(function* (name: RegistrarName, input: Costs.PriceAdoption) {
  const found = yield* listOf(name);
  yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const currencies = yield* Currencies.list;
      const priceIn = yield* pricer;
      const wanted = HashSet.fromIterable<Extension>(input.extensions);
      const chosen = Array.filter(found, ({ extension }) => HashSet.has(wanted, extension));
      if (chosen.length < input.extensions.length) return yield* new NotFound();
      const codes = Array.map(currencies, Struct.get("code"));
      if (!Array.every(Array.flatMap(chosen, currenciesOf), (code) => Array.contains(codes, code))) {
        return yield* refuse("currency_without_rate");
      }

      const added = yield* Effect.forEach(Array.chunksOf(chosen, Extensions.atOnce), (some) =>
        writer
          .insert(tlds)
          .values(
            Array.map(some, ({ extension }) => ({
              tld: extension,
              registrar: name,
              authCodeRequired: input.authCodeRequired,
              position: last(tlds.position),
            })),
          )
          .onConflictDoNothing()
          .returning({ tld: tlds.tld }),
      );
      yield* Extensions.putInto(Array.map(Array.flatten(added), Struct.get("tld")), input.categories);

      const own = [...wanted];
      yield* writer.update(tlds).set({ registrar: name }).where(inArray(tlds.tld, own));
      yield* writer.delete(tldPrices).where(and(inArray(tldPrices.tld, own), isNull(tldPrices.groupId)));
      yield* Extensions.putPrices(
        Array.flatMap(chosen, ({ extension: tld, register, renew, transfer }) =>
          Array.flatMap(currencies, (currency) =>
            Array.map(
              overYears(
                {
                  register: priceIn(register, input, currency),
                  transfer: priceIn(transfer, input, currency),
                  renew: priceIn(renew, input, currency),
                },
                input.years,
              ),
              (prices) => ({ ...prices, tld, currency: currency.code }),
            ),
          ),
        ),
      );
      if (input.redemption) {
        yield* Extensions.putFees(
          // Where the registrar does not tell the cost, the fee stays as it is.
          Array.flatMap(chosen, ({ extension: tld, restore }) =>
            restore === null
              ? []
              : Array.map(currencies, (currency) => ({
                  tld,
                  currency: currency.code,
                  fees: { redemption: priceIn(restore, input, currency) },
                })),
          ),
        );
      }
      return yield* audit({ _tag: "PricesAdopted", registrar: registrars[name].label, extensions: chosen.length });
    }),
  );
});
