import { assert, layer } from "@effect/vitest";
import { Array, Effect, Option, Struct } from "effect";

import { Amount } from "#domain/Amount";
import { Markup, type PriceAdoption } from "#domain/Costs";
import { Rate } from "#domain/Rate";
import { CurrencyCode, Extension } from "#domain/Text";
import * as Costs from "#server/Costs";
import * as Currencies from "#server/Currencies";
import * as Extensions from "#server/Extensions";
import { inquiry, operation } from "#server/Operation";

import * as World from "../support/world.ts";

const com = Extension.make(".com");
const org = Extension.make(".org");
const jpy = CurrencyCode.make("JPY");

const adoption = (values: Partial<PriceAdoption> = {}): PriceAdoption => ({
  extensions: [com, org],
  markup: Markup.cases.Share.make({ rate: Rate.make(20_000) }),
  ending: 95,
  years: 2,
  redemption: true,
  authCodeRequired: false,
  categories: [],
  ...values,
});

const costOf = (extension: Extension) =>
  Effect.map(Costs.ofRegistrar("namesilo"), ({ extensions }) =>
    Option.getOrUndefined(Array.findFirst(extensions, (one) => one.extension === extension)),
  );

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

layer(World.layer, { buildPerTest: true })("The prices of a registrar", (test) => {
  test.effect("stand beside those that customers pay", () =>
    Effect.gen(function* () {
      const { currency, withoutRate } = yield* Costs.ofRegistrar("namesilo");
      assert.deepStrictEqual<unknown>([currency.code, withoutRate], ["USD", []]);
      World.isWith(yield* costOf(com), {
        costs: { register: 1044, transfer: 1044, renew: 1044, redemption: 7000 },
        offer: {
          registrar: "namesilo",
          prices: { register: 1200, transfer: 1200, renew: 1200, redemption: null },
        },
      });
      World.isWith(yield* costOf(org), { offer: null });
      assert.strictEqual(yield* ruleOf(Costs.ofRegistrar("namecheap")), "module_unavailable");
    }),
  );

  test.effect("are taken over with a margin, in every currency and for several years", () =>
    Effect.gen(function* () {
      const { id: groupId } = yield* World.addGroup("Resellers", { discount: Rate.make(0) });
      const category = yield* operation(Extensions.addCategory({ name: { en: "For everyone" }, position: 0 }));
      const before = yield* inquiry(Extensions.view(com));
      const own = { currency: World.usd, groupId, years: 1, register: Amount.make(900), transfer: null, renew: null };
      const { extension: _, ...edited } = before;
      yield* operation(Extensions.edit(com, { ...edited, prices: [...edited.prices, own] }));
      yield* World.charge({ idProtection: Amount.make(250) });

      yield* Costs.adopt("namesilo", adoption({ categories: [category] }));
      assert.deepStrictEqual<unknown>(yield* pricesOf(com), [
        ["JPY", 1, 1879, 1879, 1879],
        ["JPY", 2, 3758, null, 3758],
        ["group", 1, 900, null, null],
        ["USD", 1, 1295, 1295, 1295],
        ["USD", 2, 2590, null, 2590],
      ]);
      World.isWith(yield* inquiry(Extensions.view(com)), { authCodeRequired: before.authCodeRequired, categories: [] });
      const view = yield* inquiry(Extensions.view(org));
      World.isWith(view, { registrar: "namesilo", authCodeRequired: false, categories: [category] });
      assert.deepStrictEqual<unknown>(Array.map(view.fees, Struct.pick(["currency", "idProtection", "redemption"])), [
        { currency: "JPY", idProtection: null, redemption: 12_600 },
        { currency: "USD", idProtection: null, redemption: 8495 },
      ]);
      const kept = (yield* inquiry(Extensions.view(com))).fees;
      World.isWith(Array.findFirst(kept, ({ currency }) => currency === World.usd).pipe(Option.getOrUndefined), {
        idProtection: 250,
        redemption: 8495,
      });
      const listed = yield* inquiry(Extensions.list);
      assert.deepStrictEqual<unknown>(Array.last(Array.map(listed, Struct.get("extension"))), Option.some(".org"));
    }),
  );

  test.effect("leave the fee for redemption alone if that is wished", () =>
    Effect.gen(function* () {
      yield* World.charge({ redemption: Amount.make(5000) });
      yield* Costs.adopt("namesilo", adoption({ extensions: [com], redemption: false, ending: null }));
      const { fees } = yield* inquiry(Extensions.view(com));
      assert.deepStrictEqual<unknown>(Array.map(fees, Struct.get("redemption")), [5000]);
    }),
  );

  test.effect("need an exchange rate, and an extension that the registrar has", () =>
    Effect.gen(function* () {
      const unknown = adoption({ extensions: [Extension.make(".example")] });
      assert.strictEqual(yield* ruleOf(Costs.adopt("namesilo", unknown)), "NotFound");

      yield* operation(Extensions.remove(com));
      yield* operation(Currencies.makeStandard(jpy));
      yield* operation(Currencies.remove(World.usd));
      const { currency, withoutRate } = yield* Costs.ofRegistrar("namesilo");
      assert.deepStrictEqual<unknown>([currency.code, withoutRate], ["JPY", ["USD"]]);
      World.isWith(yield* costOf(com), { costs: { register: null, transfer: null, renew: null, redemption: null } });
      assert.strictEqual(yield* ruleOf(Costs.adopt("namesilo", adoption())), "currency_without_rate");
    }),
  );
});

layer(World.layer, { buildPerTest: true })("Several extensions at once", (test) => {
  test.effect("change only in what is said", () =>
    Effect.gen(function* () {
      const one = yield* operation(Extensions.addCategory({ name: { en: "One" }, position: 0 }));
      const other = yield* operation(Extensions.addCategory({ name: { en: "Other" }, position: 1 }));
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
          join: [other],
          leave: [one],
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

  test.effect("are refused if one of them is not on sale", () =>
    Effect.gen(function* () {
      assert.strictEqual(
        yield* ruleOf(operation(Extensions.change({ extensions: [com, org], label: "hot" }))),
        "NotFound",
      );
      World.isWith(yield* inquiry(Extensions.view(com)), { label: null });
    }),
  );
});
