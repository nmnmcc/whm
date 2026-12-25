import { assert, describe, it } from "@effect/vitest";
import { Array } from "effect";

import { waysOn } from "#customer/Navigation";
import { CustomerRoute } from "#customer/routes";
import type { CustomerSession, UserSession } from "#domain/Access";
import { CustomerId, ServiceId, UserId } from "#domain/Ids";
import { Email } from "#domain/Text";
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
