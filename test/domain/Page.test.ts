import { assert, describe, it } from "@effect/vitest";
import { Array, Option, Schema, String } from "effect";

import { ordering } from "#domain/Page";

const id = "019f0000-0000-7000-8000-000000000001";

const Books = ordering({
  traits: { title: "text", price: "number", since: "age" },
  usual: { by: "since", isDescending: true },
});
const Filter = Schema.Struct(Books.fields);
const read = Schema.decodeUnknownOption(Filter);
const write = Schema.encodeOption(Filter);

describe("Lists in an order", () => {
  it("say in their address by what, which way, and after which entry a part begins", () => {
    const addresses = [
      {},
      { order: "price" },
      { order: "-price" },
      { before: `-price~-12.500000~${id}` },
      { before: `since~~${id}` },
      // What separates the three may be in a title as well.
      { order: "title", before: `title~a ~ b~${id}` },
    ];
    assert.deepStrictEqual<unknown>(
      Array.map(addresses, (address) => Option.getOrThrow(Option.flatMap(read(address), write))),
      addresses,
    );
    assert.deepStrictEqual(Option.getOrThrow(read({ before: `title~a ~ b~${id}` })), {
      before: { order: { by: "title", isDescending: false }, value: "a ~ b", id },
    });
  });

  it("take nothing else for a place, as the database reads it", () => {
    const places = [
      "",
      "price",
      `price~12~`,
      `price~12~1`,
      `price~twelve~${id}`,
      `price~NaN~${id}`,
      `price~1e9~${id}`,
      `price~${String.repeat(61)("9")}~${id}`,
      `since~12~${id}`,
      `title~${String.repeat(201)("a")}~${id}`,
      `title~\0~${id}`,
      `author~a~${id}`,
      `+title~a~${id}`,
      // An ID that tells no age.
      `since~~9b2d4c1e-0000-4000-8000-000000000001`,
    ];
    assert.deepStrictEqual(
      Array.filter(places, (before) => Option.isSome(read({ before }))),
      [],
    );
    assert.deepStrictEqual(
      Array.filter(["", "-", "author", "--price", "price,title"], (order) => Option.isSome(read({ order }))),
      [],
    );
  });

  it("go on as they began, whatever is asked for besides", () => {
    const asked = Option.getOrThrow(read({ order: "title", before: `-price~1~${id}` }));
    assert.deepStrictEqual(Books.of(asked), { by: "price", isDescending: true });
    assert.deepStrictEqual(Books.of({}), { by: "since", isDescending: true });
  });

  it("turn round when their column is pressed again, and else begin with A or with the greatest", () => {
    const { pressed } = Books.sorting(Option.getOrThrow(read({ order: "-price" })));
    assert.deepStrictEqual(Array.map(["title", "price", "since"] as const, pressed), ["title", "price", "-since"]);
    assert.strictEqual(Books.sorting({}).pressed("since"), "since");
    assert.strictEqual(Books.sorting({}).pressed("price"), "-price");
  });
});
