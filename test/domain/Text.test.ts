import { assert, describe, it } from "@effect/vitest";
import { Array, Option, Record, Schema, String } from "effect";

import { Address } from "#domain/Address";
import { Phone } from "#domain/Phone";
import { nameOf, namesOf } from "#domain/Registrant";
import { Extension, HostName, Line, Slug, slugOf } from "#domain/Text";
import { resolve, TranslatedLine } from "#domain/Translated";
import { countries, linesOf } from "#server/Places";

const decoded = <S extends Schema.Codec<unknown, string>>(schema: S, texts: ReadonlyArray<string>) =>
  Array.map(texts, (text) => Option.getOrNull(Schema.decodeOption(schema)(text)));

const address = (given: Partial<typeof Address.Encoded> & { readonly country: string }) =>
  Option.getOrThrow(
    Schema.decodeOption(Address)({
      area: "",
      locality: "",
      district: "",
      postcode: "",
      sortingCode: "",
      lines: ["1 Street"],
      ...given,
    }),
  );

const name = (familyName: string, givenName: string, country: string) =>
  nameOf({ familyName, givenName, address: address({ country }) });

const parts = (whole: string, country: string) => {
  const { familyName, givenName } = namesOf(whole, country);
  return [familyName, givenName];
};

describe("Text", () => {
  it("takes domain names in every script and keeps them as registries do", () => {
    assert.deepStrictEqual<ReadonlyArray<unknown>>(
      decoded(HostName, [
        "Bücher.example",
        "例え.テスト",
        "中文。网址",
        "пример.испытание",
        "no spaces.example",
        "-a.example",
        // It begins as if it were in ASCII form, but stands for nothing.
        "xn--0.example",
      ]),
      [
        "xn--bcher-kva.example",
        "xn--r8jz45g.xn--zckzah",
        "xn--fiq228c.xn--ses554g",
        "xn--e1afmkfd.xn--80akhbyknj4f",
        null,
        null,
        null,
      ],
    );
  });

  it("takes domain extensions with and without their dot", () => {
    assert.deepStrictEqual<ReadonlyArray<unknown>>(
      decoded(Extension, [".co.uk", "COM", "。中国", "рф", "", "a b", "..com", "xn--0"]),
      [".co.uk", ".com", ".xn--fiqs8s", ".xn--p1ai", null, null, null, null],
    );
  });

  it("takes page addresses in every script", () => {
    assert.deepStrictEqual<ReadonlyArray<unknown>>(
      decoded(Slug, ["web-hosting", "虚拟主机", "サーバー", "hébergement", "a b", "a/b"]),
      ["web-hosting", "虚拟主机", "サーバー", "hébergement", null, null],
    );
  });

  it("makes page addresses from names, which are ones again", () => {
    const names = ["  Web-Hosting, Größe L ", "高速サーバー（東京）", "C++ & more…", String.repeat(30)("long "), "!?"];
    const slugs = Array.map(names, slugOf);
    assert.deepStrictEqual(slugs, [
      "web-hosting-größe-l",
      "高速サーバー-東京",
      "c-more",
      `${String.repeat(19)("long-")}long`,
      "",
    ]);
    assert.deepStrictEqual(decoded(Slug, slugs), [...Array.take(slugs, 4), null]);
  });

  it("takes two ways to encode a letter for the same letter", () => {
    assert.deepStrictEqual<ReadonlyArray<unknown>>(decoded(Line, ["e\u0301te\u0301"]), ["\u00e9t\u00e9"]);
  });

  it("takes telephone numbers of every country with their calling code", () => {
    assert.deepStrictEqual<ReadonlyArray<unknown>>(
      decoded(Phone, ["+81 3 1234 5678", "+49 (30) 1234567", "＋86 138 0013 8000", "+55 11 91234-5678", "030 1234567"]),
      ["+81312345678", "+49301234567", "+8613800138000", "+5511912345678", null],
    );
  });

  it("falls back to the operator's language and then to any", () => {
    const text = TranslatedLine.make({ ja: Line.make("共用サーバー"), de: Line.make("Webspace") });
    assert.strictEqual(resolve(text, ["fr", "de"]), "Webspace");
    assert.strictEqual(resolve(text, ["fr", "en"]), "共用サーバー");
  });

  it("writes names in the order of their script or country", () => {
    assert.strictEqual(name("山田", "太郎", "JP"), "山田太郎");
    assert.strictEqual(name("Lovelace", "Ada", "GB"), "Ada Lovelace");
    assert.strictEqual(name("Nagy", "Ilona", "HU"), "Nagy Ilona");
    assert.strictEqual(name("", "Suharto", "ID"), "Suharto");
  });

  it("proposes the two parts of a whole name", () => {
    assert.deepStrictEqual(parts("山田 太郎", "JP"), ["山田", "太郎"]);
    assert.deepStrictEqual(parts(" Ada King  Lovelace ", "GB"), ["Lovelace", "Ada King"]);
    assert.deepStrictEqual(parts("Nguyễn Văn An", "VN"), ["Nguyễn", "Văn An"]);
    assert.deepStrictEqual(parts("Suharto", "ID"), ["", "Suharto"]);
  });
});

describe("Places", () => {
  it("writes an address as its country does", () => {
    const recipient = { name: "Ada", company: "" };
    assert.deepStrictEqual(
      linesOf(
        address({ country: "DE", locality: "Berlin", postcode: "10115", lines: ["Invalidenstraße 1"] }),
        recipient,
      ),
      ["Ada", "Invalidenstraße 1", "10115 Berlin"],
    );
    assert.deepStrictEqual(
      linesOf(
        address({ country: "JP", area: "13", locality: "千代田区", postcode: "100-8111", lines: ["千代田1-1"] }),
        { name: "山田太郎", company: "" },
      ),
      ["〒100-8111", "東京都", "千代田区千代田1-1", "山田太郎"],
    );
    assert.deepStrictEqual(
      linesOf(address({ country: "US", area: "CA", locality: "Oakland", postcode: "94607", lines: ["1 Broadway"] })),
      ["1 Broadway", "Oakland, CA 94607"],
    );
    assert.deepStrictEqual(
      linesOf(address({ country: "CN", area: "31", locality: "上海市", district: "黄浦区", lines: ["人民大道200号"] })),
      ["上海市黄浦区", "人民大道200号"],
    );
  });

  it("leaves out the signs around what is missing", () => {
    assert.deepStrictEqual(linesOf(address({ country: "CH", locality: "Bern" })), ["1 Street", "Bern"]);
    assert.deepStrictEqual(linesOf(address({ country: "US", locality: "Oakland" })), ["1 Street", "Oakland"]);
  });

  it("loses nothing in any country", () => {
    assert.isAbove(countries.length, 240);
    for (const country of countries) {
      const given = { area: "Area", locality: "Town", district: "Part", postcode: "12345", lines: ["1 Street"] };
      const written = Array.join(linesOf(address({ country, ...given })), "\n");
      for (const part of Array.flatMap(Record.values(given), Array.ensure)) assert.include(written, part, country);
    }
  });
});
