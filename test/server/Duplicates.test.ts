import { assert, layer } from "@effect/vitest";
import { Array, Effect, Option, Schema, Struct } from "effect";

import type { CustomerCountsFilter } from "#domain/Accounts";
import { Activity } from "#domain/Activity";
import type { Address } from "#domain/Address";
import { type DuplicateEntry, DuplicateFilter, DuplicatePage, mostAlike } from "#domain/Duplicates";
import type { CustomerId } from "#domain/Ids";
import { size } from "#domain/Page";
import { Phone } from "#domain/Phone";
import { CountryCode, CurrencyCode, Email } from "#domain/Text";
import { Database } from "#server/database/Database";
import * as Duplicates from "#server/Duplicates";
import * as Erasure from "#server/Erasure";
import * as Merging from "#server/Merging";
import { inquiry, operation } from "#server/Operation";

import { addAdmin, answerOf, asAdmin } from "../support/desk.ts";
import * as World from "../support/world.ts";

const list = (address: typeof DuplicateFilter.Encoded = {}) =>
  Effect.flatMap(Schema.decodeEffect(DuplicateFilter)(address), (filter) => inquiry(Duplicates.list(filter)));

/** The names of the two of each pair, and by what they were found. */
const pairs = (address?: typeof DuplicateFilter.Encoded) =>
  Effect.map(list(address), ({ entries }) =>
    Array.map(entries, ({ found, newer, older }) => [older.name, newer.name, ...found]),
  );

const keyOf = ({ newer, older }: DuplicateEntry) => `${older.id}~${newer.id}`;

const counted = (filter: CustomerCountsFilter = {}) => inquiry(Duplicates.count(filter));

const cologne: Address = {
  country: CountryCode.make("DE"),
  area: "",
  locality: "Köln",
  district: "",
  postcode: "50999",
  sortingCode: "",
  lines: ["Lindenweg 8"],
};
const yen = CurrencyCode.make("JPY");
const phone = Phone.make("+492214710118");

layer(World.layer, { buildPerTest: true })("Accounts that may belong to the same customer", (test) => {
  test.effect("are found by address, phone and e-mail, whatever spaces, capitals and accents they have", () =>
    Effect.gen(function* () {
      const { id, ownerId } = yield* World.addCustomer("Lena", { address: cologne, phone });
      yield* World.addCustomer("João", { phone: Phone.make("+551155500123"), email: Email.make("one@example.com") });
      yield* World.addCustomer("LE NA", {
        address: { ...cologne, locality: "KOLN", lines: ["Linden weg 8"] },
        phone,
        currency: yen,
      });
      yield* World.addCustomer("Grace");
      yield* World.addCustomer("Noah", { email: Email.make("one@example.com"), ownerId });
      const product = yield* World.addProduct({ prices: { monthly: 500 } });
      yield* World.running(id, product);

      assert.deepStrictEqual(yield* pairs(), [
        ["João", "Noah", "email"],
        ["Lena", "LE NA", "address", "phone"],
      ]);
      assert.strictEqual(yield* counted(), 2);
      const { alike, ignored, newer, older } = Option.getOrThrow(Array.last((yield* list()).entries));
      assert.deepStrictEqual(alike, ["name", "address", "phone"]);
      assert.isNull(ignored);
      assert.deepStrictEqual(newer.postal, ["Linden weg 8", "50999 KOLN"]);
      assert.deepStrictEqual(Array.map(older.holdings?.products ?? [], Struct.get("count")), [1]);

      // It is enough that one of the two is whom staff look for.
      assert.deepStrictEqual(yield* pairs({ search: "noah" }), [["João", "Noah", "email"]]);
      assert.deepStrictEqual(yield* pairs({ country: "DE" }), [["Lena", "LE NA", "address", "phone"]]);
      assert.deepStrictEqual(yield* pairs({ trait: "phone" }), [["Lena", "LE NA", "address", "phone"]]);
      assert.strictEqual(yield* counted({ search: "grace" }), 0);
    }),
  );

  test.effect("are not listed any more once staff ignore them, until they are listed again", () =>
    Effect.gen(function* () {
      const grace = yield* addAdmin("Grace", []);
      const { id: one } = yield* World.addCustomer("One", { phone });
      const { id: two } = yield* World.addCustomer("Two", { phone });
      const { id: three } = yield* World.addCustomer("Three", { phone });
      const ignore = (id: CustomerId, other: CustomerId) =>
        World.onAccount(id, Duplicates.ignore(other)).pipe(asAdmin(grace));
      const restore = (id: CustomerId, other: CustomerId) =>
        World.onAccount(id, Duplicates.restore(other)).pipe(asAdmin(grace));

      // Whichever of the two is named first.
      yield* ignore(two, one);
      yield* ignore(one, two);
      assert.deepStrictEqual(yield* pairs(), [
        ["Two", "Three", "phone"],
        ["One", "Three", "phone"],
      ]);
      const ignored = (yield* list({ state: "ignored" })).entries;
      assert.deepStrictEqual(
        Array.map(ignored, (pair) => [pair.older.name, pair.newer.name, pair.ignored?.by]),
        [["One", "Two", "Grace"]],
      );
      const { read } = yield* Database;
      const told = yield* read.query.activities.findMany({ where: { customerId: { in: [one, two] } } });
      assert.deepStrictEqual(
        Array.filter(Array.map(told, Struct.get("activity")), Schema.is(Activity.cases.DuplicateIgnored)),
        [{ _tag: "DuplicateIgnored", otherId: one }],
      );

      yield* restore(one, two);
      assert.strictEqual((yield* pairs()).length, 3);
      assert.strictEqual(yield* answerOf(ignore(one, one)), "accounts_same");
      yield* World.onAccount(three, Erasure.erase(true));
      assert.strictEqual(yield* answerOf(ignore(one, three)), "NotFound");
      assert.deepStrictEqual(yield* pairs(), [["One", "Two", "phone"]]);
    }),
  );

  test.effect("are asked about anew once one of them has become another", () =>
    Effect.gen(function* () {
      const grace = yield* addAdmin("Grace", []);
      const { id: one } = yield* World.addCustomer("One", { phone });
      const { id: two } = yield* World.addCustomer("Two", { phone });
      const { id: three } = yield* World.addCustomer("Three", { phone });
      yield* World.onAccount(one, Duplicates.ignore(three)).pipe(asAdmin(grace));
      yield* World.onAccount(two, Duplicates.ignore(three)).pipe(asAdmin(grace));
      yield* operation(Merging.merge(two, one));
      assert.deepStrictEqual(yield* pairs(), []);
      assert.strictEqual((yield* list({ state: "ignored" })).entries.length, 1);
      yield* operation(Merging.merge(three, one));
      assert.deepStrictEqual((yield* list({ state: "ignored" })).entries, []);
    }),
  );

  test.effect("are none if many share the same, and are listed in parts", () =>
    Effect.gen(function* () {
      yield* Effect.forEach(
        Array.makeBy(mostAlike, (index) => `Customer ${index}`),
        (name) => World.addCustomer(name, { phone }),
      );
      const all = (mostAlike * (mostAlike - 1)) / 2;
      assert.strictEqual(yield* counted(), all);
      const [first, second] = [Phone.make("+442071234567"), Phone.make("+33142685300")];
      for (const shared of [first, first, first, first, second, second]) {
        yield* World.addCustomer("Shared", { phone: shared });
      }
      const begin = yield* list();
      assert.strictEqual(begin.entries.length, size);
      const before = yield* Schema.encodeEffect(DuplicatePage.fields.next)(begin.next);
      assert.isNotNull(before);
      const rest = yield* list({ before });
      assert.isNull(rest.next);
      assert.strictEqual(size + rest.entries.length, all + 7);
      assert.strictEqual(new Set(Array.map([...begin.entries, ...rest.entries], keyOf)).size, all + 7);

      yield* World.addCustomer("One more", { phone });
      assert.strictEqual(yield* counted(), 7);
    }),
  );
});
