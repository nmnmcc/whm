import { assert, describe, it } from "@effect/vitest";

import { type CustomerRoute, isOpen } from "#customer/routes";
import { TicketNumber } from "#domain/Support";

const ticket = (search: { readonly key?: string }): CustomerRoute => ({
  _tag: "Ticket",
  params: { number: TicketNumber.make("ABCDEFGH") },
  search,
});

describe("Routes", () => {
  it("shows a ticket to a stranger only with its key", () => {
    assert.isFalse(isOpen(ticket({})));
    assert.isTrue(isOpen(ticket({ key: "a key" })));
  });
});
