import { assert, describe, it } from "@effect/vitest";
import { Array, Option } from "effect";

import { Amount } from "#domain/Amount";
import type { Cycle } from "#domain/Cycle";
import { ProductId, TraitId } from "#domain/Ids";
import { comparedBy, leastOf, type StoreGroup } from "#domain/Store";
import { Slug } from "#domain/Text";

const product = (cycle: Cycle, price: number, isSoldOut = false): StoreGroup["products"][number] => ({
  id: ProductId.make("0199a0b2-0000-7000-8000-000000000001"),
  slug: Slug.make("starter"),
  name: { text: "Starter", language: "en" },
  description: { text: "", language: "en" },
  payType: "recurring",
  offers: [{ cycle, price: Amount.make(price), setupFee: Amount.make(0) }],
  quantities: "one",
  isSoldOut,
  periods: null,
  termDays: null,
  traits: {},
});

const least = (...products: StoreGroup["products"]) =>
  Option.getOrNull(Option.map(leastOf({ products }), ({ cycle, price }) => [cycle, price]));

describe("What a group of products costs at least", () => {
  it("is the price that comes to the least in a month", () => {
    assert.deepStrictEqual(least(product("monthly", 500), product("annually", 4800)), ["annually", 4800]);
    assert.deepStrictEqual(least(product("annually", 7200), product("monthly", 500)), ["monthly", 500]);
  });

  it("is paid once only where nothing is paid again and again", () => {
    assert.deepStrictEqual(least(product("onetime", 100), product("monthly", 500)), ["monthly", 500]);
    assert.deepStrictEqual(least(product("onetime", 900), product("onetime", 100)), ["onetime", 100]);
  });

  it("is not that of what is free or sold out", () => {
    assert.deepStrictEqual(least(product("free", 0), product("monthly", 300, true), product("monthly", 500)), [
      "monthly",
      500,
    ]);
    assert.isNull(least(product("free", 0)));
  });
});

const trait = (name: string, digit: number) => ({
  id: TraitId.make(`0199a0b2-0000-7000-8000-00000000000${digit}`),
  name: { text: name, language: "en" as const },
});

describe("What products are compared by", () => {
  const storage = trait("Storage", 1);
  const certificate = trait("Certificate", 2);
  const backups = trait("Backups", 3);
  const cores = trait("Cores", 4);
  const small = {
    ...product("monthly", 500),
    traits: { [storage.id]: { text: "10 GB", language: "en" as const }, [certificate.id]: null },
  };
  const rows = (...products: StoreGroup["products"]) =>
    Array.map(comparedBy({ products, traits: [certificate, storage, cores, backups] }), ({ name }) => name.text);

  it("begins with what differs, and leaves out what none has", () => {
    const size = { text: "50 GB", language: "en" as const };
    const large = { ...small, traits: { ...small.traits, [storage.id]: size, [backups.id]: null } };
    assert.deepStrictEqual(rows(small, large), ["Storage", "Backups", "Certificate"]);
  });

  it("keeps the order of the operator where all have the same", () => {
    assert.deepStrictEqual(rows(small), ["Certificate", "Storage"]);
    assert.deepStrictEqual(rows(small, small), ["Certificate", "Storage"]);
    assert.deepStrictEqual(rows(), []);
  });
});
