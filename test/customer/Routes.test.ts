import { assert, describe, it } from "@effect/vitest";
import { Option } from "effect";

import { type CustomerRoute, isSecret, needsChoice, pageAt } from "#customer/routes";
import { TicketNumber } from "#domain/Support";

const ticket = (search: { readonly key?: string }): CustomerRoute => ({
  _tag: "Ticket",
  params: { number: TicketNumber.make("ABCDEFGH") },
  search,
});

describe("Routes", () => {
  it("knows the pages of this installation by their addresses, and no others", () => {
    const place = new URL("https://example.com");
    const tagOf = (address: string) => Option.getOrNull(Option.map(pageAt(address, place), ({ _tag }) => _tag));
    assert.strictEqual(tagOf("https://example.com/store/web-hosting/business"), "Product");
    assert.strictEqual(tagOf("/domain-search?name=example.org"), "DomainSearch");
    assert.isNull(tagOf("https://example.com/nothing/at/all"));
    assert.isNull(tagOf("https://example.org/store/web-hosting/business"));
  });

  it("keeps the address of a ticket secret if it has the key, with which nobody has to choose an account", () => {
    const [bare, keyed] = [ticket({}), ticket({ key: "a key" })];
    assert.deepStrictEqual([isSecret(bare), isSecret(keyed)], [false, true]);
    assert.deepStrictEqual([needsChoice(bare), needsChoice(keyed)], [true, false]);
  });
});
