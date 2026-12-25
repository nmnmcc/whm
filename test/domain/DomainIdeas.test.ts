import { assert, describe, it } from "@effect/vitest";
import { Array, Option, pipe, Result, Schema, String } from "effect";

import { inPlainLetters, labelOf, namesNear, WantedDomain, wholeName } from "#domain/DomainIdeas";
import * as Problem from "#domain/Problem";
import { Extension, toLetters } from "#domain/Text";

const read = (text: string) => Option.getOrThrow(Schema.decodeOption(WantedDomain)(text));
const written = (wanted: WantedDomain) => Option.getOrThrow(Schema.encodeOption(WantedDomain)(wanted));
const com = Extension.make(".com");

/** The names that a wish leads to below .com, as people write them. */
const near = (text: string, ideas = { before: ["my"], after: ["online", "shop"] }) =>
  Array.getSomes(Array.map(namesNear(read(text), [com], ideas), toLetters));

/** How a name is written with the letters a to z alone. */
const plain = (text: string) => Option.map(inPlainLetters(read(text)), labelOf);

describe("What somebody writes to find a domain", () => {
  it("is a name, with an extension or without one", () => {
    const names = [
      "Ada",
      "ada.com",
      "ada.co.uk",
      " https://www.ADA.com/shop?q=1 ",
      "ada.com/contact",
      "my-ada.com",
      "a--b.com",
      "bücher。com",
      "xn--bcher-kva.com",
      "пример.рф",
    ];
    assert.deepStrictEqual<unknown>(
      Array.map(names, (name) => [read(name).words, read(name).extension]),
      [
        [["ada"], null],
        [["ada"], ".com"],
        [["ada"], ".co.uk"],
        [["ada"], ".com"],
        [["ada"], ".com"],
        [["my-ada"], ".com"],
        [["a--b"], ".com"],
        [["bücher"], ".com"],
        [["bücher"], ".com"],
        [["пример"], ".xn--p1ai"],
      ],
    );
    assert.deepStrictEqual<unknown>(Array.getSomes(Array.map(names, (name) => wholeName(read(name)))), [
      "ada.com",
      "ada.co.uk",
      "ada.com",
      "ada.com",
      "my-ada.com",
      "a--b.com",
      "xn--bcher-kva.com",
      "xn--bcher-kva.com",
      "xn--e1afmkfd.xn--p1ai",
    ]);
  });

  it("can be some words in any script, with whatever stands between them", () => {
    const phrases = [
      "Tokyo  Ramen Shop",
      "Bob’s Burgers & Grill!",
      "AC/DC fans",
      "Dr. Miller Berlin",
      "tokyo ramen.com",
      "東京　ラーメン",
      "St. Pauli – 24/7",
    ];
    assert.deepStrictEqual<unknown>(
      Array.map(phrases, (phrase) => [...read(phrase).words, read(phrase).extension]),
      [
        ["tokyo", "ramen", "shop", null],
        ["bobs", "burgers", "grill", null],
        ["ac", "dc", "fans", null],
        ["dr", "miller", "berlin", null],
        ["tokyo", "ramen", ".com"],
        ["東京", "ラーメン", null],
        ["st", "pauli", "24", "7", null],
      ],
    );
    assert.deepStrictEqual<unknown>(wholeName(read("tokyo ramen.com")), Option.some("tokyoramen.com"));
  });

  it("means the same once it was handed on", () => {
    const texts = ["Tokyo Ramen Shop", "my-ada.co.uk", "Bücher & Mehr.com", "xn--bcher-kva.com", "東京 ラーメン.рф"];
    assert.deepStrictEqual(
      Array.map(texts, (text) => read(written(read(text)))),
      Array.map(texts, (text) => read(text)),
    );
  });

  it("says what is wrong if no name can be made of it", () => {
    const problems = pipe(
      ["", "!?", ".com", "xn--0.com", "ada.xn--0", "אבג abc", pipe("word ", String.repeat(16))],
      Array.map((text) => Result.getFailure(Schema.decodeResult(WantedDomain)(text))),
      Array.getSomes,
      Array.map(({ issue }) => Array.fromIterable(Problem.ofIssue(issue).values())[0]),
    );
    const host = { _tag: "Misshapen", shape: "host" };
    assert.deepStrictEqual<unknown>(problems, [
      host,
      host,
      host,
      host,
      { _tag: "Misshapen", shape: "extension" },
      host,
      { _tag: "TooLong", most: 63 },
    ]);
  });
});

describe("Names that come near to it", () => {
  it("have the words joined, with hyphens, or without one of them, and then with another one", () => {
    assert.deepStrictEqual<unknown>(near("tokyo ramen shop"), [
      "tokyo-ramen-shop.com",
      "tokyoramen.com",
      "tokyoshop.com",
      "ramenshop.com",
      // The word that it ends with already does not come again.
      "tokyoramenshoponline.com",
      "mytokyoramenshop.com",
    ]);
    assert.deepStrictEqual<unknown>(near("blue-cafe.org"), [
      "bluecafe.com",
      "blue-cafe-online.com",
      "my-blue-cafe.com",
      "blue-cafe-shop.com",
    ]);
  });

  it("are written in the letters a to z too, where that is possible", () => {
    assert.deepStrictEqual<unknown>(near("Müller Café", { before: ["my"], after: [] }), [
      "muellercafe.com",
      "müller-café.com",
      "mueller-cafe.com",
      "mymuellercafe.com",
    ]);
    // What a sound mark changes is another letter.
    assert.deepStrictEqual<unknown>(near("東京 ガス"), ["東京-ガス.com"]);
  });

  it("say how a name is written without other letters, if it has some and can be", () => {
    assert.deepStrictEqual(plain("töchter.de"), Option.some("toechter"));
    assert.deepStrictEqual(plain("Crème Brûlée"), Option.some("cremebrulee"));
    assert.deepStrictEqual(plain("toechter"), Option.none());
    assert.deepStrictEqual(plain("東京"), Option.none());
  });

  it("differ in their words as well as in their extensions, and leave out what is too long", () => {
    const org = Extension.make(".org");
    assert.deepStrictEqual<unknown>(namesNear(read("cafe"), [com, org], { before: ["my", "the"], after: [] }), [
      "mycafe.com",
      "mycafe.org",
      "thecafe.com",
      "thecafe.org",
    ]);
    const long = String.repeat(30)("ab");
    assert.deepStrictEqual<unknown>(near(long), [`my${long}.com`]);
  });
});
