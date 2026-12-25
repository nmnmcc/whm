import { assert, describe, it } from "@effect/vitest";
import { Array } from "effect";

import { Amount } from "#domain/Amount";
import { ProductId, TraitId } from "#domain/Ids";
import { comparedBy, type StoreGroup } from "#domain/Store";
import { Slug } from "#domain/Text";

const product: StoreGroup["products"][number] = {
  id: ProductId.make("0199a0b2-0000-7000-8000-000000000001"),
  slug: Slug.make("starter"),
  name: { text: "Starter", language: "en" },
  description: { text: "", language: "en" },
  payType: "recurring",
  offers: [{ cycle: "monthly", price: Amount.make(500), setupFee: Amount.make(0) }],
  quantities: "one",
  isSoldOut: false,
  periods: null,
  termDays: null,
  traits: {},
};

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
    ...product,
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
