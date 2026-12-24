import { assert, describe, it } from "@effect/vitest";

import { type CustomerRoute, isSecret, needsChoice } from "#customer/routes";
import { TicketNumber } from "#domain/Support";

const ticket = (search: { readonly key?: string }): CustomerRoute => ({
  _tag: "Ticket",
  params: { number: TicketNumber.make("ABCDEFGH") },
  search,
});

describe("Routes", () => {
  it("keeps the address of a ticket secret if it has the key, with which nobody has to choose an account", () => {
    const [bare, keyed] = [ticket({}), ticket({ key: "a key" })];
    assert.deepStrictEqual([isSecret(bare), isSecret(keyed)], [false, true]);
    assert.deepStrictEqual([needsChoice(bare), needsChoice(keyed)], [true, false]);
  });
});
