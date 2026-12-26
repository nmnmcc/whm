import { assert, describe, it } from "@effect/vitest";
import { Array } from "effect";

import { lacking, placesFor, waysOn } from "#customer/Navigation";
import { CustomerRoute } from "#customer/routes";
import type { CustomerSession, UserSession } from "#domain/Access";
import { ContactId, CustomerId, ServiceId, UserId } from "#domain/Ids";
import { TicketNumber } from "#domain/Support";
import { Email, HostName } from "#domain/Text";
import { texts } from "#localization/catalogs/de/customer/index";

import { euro, reader } from "../support/reader.ts";

const email = Email.make("lena@example.com");
const id = UserId.make("01981b6c-0000-7000-8000-000000000001");

const person = (accounts: number): UserSession => ({
  id,
  name: "Lena Schmidt",
  email,
  language: "de",
  isVerified: true,
  secondStepsEndAt: null,
  accounts,
  needsSecondStep: false,
});

const session: CustomerSession = {
  id: CustomerId.make("01981b6c-0000-7000-8000-000000000002"),
  name: "Schmidt & Töchter",
  email,
  as: { _tag: "Owner", id, name: "Lena Schmidt" },
  errand: null,
  permissions: [],
  website: null,
  currency: euro.code,
  language: "de",
  region: null,
  timeZone: null,
  gateway: null,
  hasProjects: false,
};

const missing: CustomerRoute = {
  _tag: "Service",
  params: { id: ServiceId.make("01981b6c-0000-7000-8000-000000000003") },
  search: {},
};

const leads = (visit: { readonly person: UserSession | null; readonly session: CustomerSession | null }) =>
  Array.map(waysOn(texts, reader.messages, { ...visit, site: reader.site }, missing).links, ({ href }) => href);

describe("The ways on from a page that is missing", () => {
  const elsewhere = CustomerRoute.Accounts.href({ search: { next: CustomerRoute.print(missing) } });

  it("lead to another account if there is one, and from there to what was sought", () => {
    assert.include(leads({ person: person(2), session }), elsewhere);
    assert.include(leads({ person: person(1), session: null }), elsewhere);
    assert.notInclude(leads({ person: person(1), session }), elsewhere);
  });

  it("lead a stranger to sign in for the list in which it would be", () => {
    assert.include(
      leads({ person: null, session: null }),
      CustomerRoute.SignIn.href({ search: { next: CustomerRoute.Services.href() } }),
    );
  });
});

describe("The menu of a member", () => {
  const member: CustomerSession = {
    ...session,
    as: {
      _tag: "Contact",
      id: ContactId.make("01981b6c-0000-7000-8000-000000000004"),
      userId: id,
      name: "Jonas Schmidt",
    },
    permissions: ["domains", "quotes"],
  };
  const invoices: CustomerRoute = { _tag: "Invoices", params: {}, search: {} };
  const menuOf = (who: CustomerSession) =>
    Array.map(placesFor(who, reader.site, invoices), ({ area, href, pages }) => ({
      area,
      href,
      pages: Array.map(pages, ({ tag }) => tag),
    }));
  const billing = (who: CustomerSession) => Array.filter(menuOf(who), ({ area }) => area === "billing");

  it("has what they may not see, where they ask for it, and each area leads to what they may", () => {
    const [found] = billing(member);
    assert.include(found?.pages ?? [], "Invoices");
    assert.strictEqual(found?.href, CustomerRoute.Quotes.href());
    assert.strictEqual(billing({ ...member, permissions: ["domains"] })[0]?.href, CustomerRoute.Invoices.href());
    assert.deepStrictEqual(lacking(member, invoices), { tag: "Invoices", needed: "billing" });
    assert.isNull(lacking(member, { _tag: "Quotes", params: {}, search: {} }));
    assert.isNull(lacking(session, invoices), "the owner lacks nothing");
    assert.isNull(lacking(null, invoices), "a stranger signs in first");
  });

  it("has nothing about the whole account if they get to one website only, as nobody can let them", () => {
    const limited = { ...member, permissions: ["domains"] as const, website: HostName.make("shop.example") };
    assert.deepStrictEqual(billing(limited), []);
    assert.deepStrictEqual(lacking(limited, invoices), { tag: "Invoices", needed: "billing" });
  });

  it("leaves the checkout to whoever may order, or ask the owner to", () => {
    const checkout: CustomerRoute = { _tag: "Checkout", params: {}, search: {} };
    const limited = { ...member, permissions: ["services"] as const, website: HostName.make("shop.example") };
    assert.isNull(lacking(null, checkout));
    assert.isNull(lacking(session, checkout));
    assert.isNull(lacking(member, checkout));
    assert.deepStrictEqual(lacking(limited, checkout), { tag: "Checkout", needed: "orders" });
  });

  it("keeps nobody from a ticket of which they have the link", () => {
    const params = { number: TicketNumber.make("TCK-8") };
    assert.isNotNull(lacking(member, { _tag: "Ticket", params, search: {} }));
    assert.isNull(lacking(member, { _tag: "Ticket", params, search: { key: "abc" } }));
  });
});
