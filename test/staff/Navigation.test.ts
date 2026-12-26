import { assert, describe, it } from "@effect/vitest";
import { Array, Option } from "effect";

import { texts } from "#localization/catalogs/en/staff/index";
import * as Navigation from "#staff/Navigation";
import { StaffRoute } from "#staff/routes";

const sections = Navigation.sectionsFor({ permissions: ["all"], needsSecondStep: false }, { projects: true });

/** What stands above the title of a page of some customer: the names of the pages on the way to it. */
const above = (page: string) =>
  Option.map(StaffRoute.parse(`/admin/customers/01981b6c-0000-7000-8000-000000000001/${page}`), (route) =>
    Array.map(Navigation.above(texts, Navigation.hereIn(sections, route), route), ({ label }) => label),
  );

describe("The menu of staff", () => {
  it("has what is made for a customer below the list that it will be in", () => {
    assert.deepStrictEqual(above("new-order"), Option.some(["Sales", "Orders"]));
    assert.deepStrictEqual(above("new-invoice"), Option.some(["Billing", "Invoices"]));
    assert.deepStrictEqual(above("new-billable"), Option.some(["Billing", "Billable items"]));
    assert.deepStrictEqual(above("new-transaction"), Option.some(["Billing", "Transactions"]));
  });

  it("has everything else about a customer below the customers", () => {
    assert.deepStrictEqual(above("renewals"), Option.some(["Customers"]));
  });
});
