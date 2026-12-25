import { assert, describe, it } from "@effect/vitest";
import { Array, Option, pipe, Record, type Schema, SchemaAST } from "effect";

import { CustomerRoute, isSecret, needsChoice, pageAt } from "#customer/routes";
import { accountInAddress } from "#domain/api/Access";
import { secretParam } from "#domain/SecretAddress";
import { TicketNumber } from "#domain/Support";
import { StaffRoute } from "#staff/routes";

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

  it("keeps every address secret that has a token in it", () => {
    const params = { token: "a token" };
    assert.isTrue(isSecret({ _tag: "VerifyEmail", params, search: {} }));
    assert.isTrue(isSecret({ _tag: "Unsubscribe", params, search: {} }));
    assert.isFalse(isSecret({ _tag: "Accounts", params: {}, search: {} }));
    // A page that leads on to such an address names it.
    const next = CustomerRoute.Invitation.href({ params: { token: "secret" } });
    assert.isTrue(isSecret({ _tag: "SignIn", params: {}, search: { next } }));
    assert.isTrue(isSecret({ _tag: "Recover", params: {}, search: { next } }));
    assert.isFalse(isSecret({ _tag: "SignIn", params: {}, search: { next: CustomerRoute.Invoices.href() } }));
    assert.isFalse(isSecret({ _tag: "SignIn", params: {}, search: { next: "https://elsewhere.example" } }));
  });

  it("calls what may be any text in an address a token, as nothing else says that it is no secret", () => {
    const free = Array.flatMap(
      [...Record.toEntries(CustomerRoute.routes), ...Record.toEntries(StaffRoute.routes)],
      ([name, { params }]) =>
        pipe(
          Record.toEntries<string, Schema.Constraint>(params),
          Array.filter(
            ([param, { ast }]) => SchemaAST.isString(ast) && ast.checks === undefined && param !== secretParam,
          ),
          Array.map(([param]) => `${name}: ${param}`),
        ),
    );
    assert.deepStrictEqual(free, []);
  });

  it("leaves the word that names the account of a tab to that, on every page", () => {
    const taken = Array.filter(Record.toEntries(CustomerRoute.routes), ([, { search }]) => accountInAddress in search);
    assert.deepStrictEqual(
      Array.map(taken, ([name]) => name),
      [],
    );
  });
});
