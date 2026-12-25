/** Where each report stands, and what its number counts. */
import { Array, Struct } from "effect";
import type { Component } from "effect/ui";

import type { TalliedReport } from "#domain/Reports";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import type { Visit } from "../../Visit.ts";

export const areas = ["money", "customers", "operations"] as const;

/** What a number counts. Money and shares say that themselves. */
type Unit = "hours" | "months" | keyof StaffTexts["reports"]["figures"];

interface Listed {
  readonly area: (typeof areas)[number];
  readonly unit?: Unit;
}

/** In the order in which they stand there. */
export const listed: Readonly<Record<TalliedReport, Listed>> = {
  income: { area: "money" },
  recurring: { area: "money" },
  forecast: { area: "money" },
  aging: { area: "money" },
  gateways: { area: "money", unit: "ways" },
  year_on_year: { area: "money" },
  taxes: { area: "money" },
  tax_by_country: { area: "money", unit: "countries" },
  reverse_charge: { area: "money" },
  credit: { area: "money" },
  credit_given: { area: "money" },
  project_money: { area: "money" },
  customers: { area: "customers", unit: "customers" },
  leaving: { area: "customers", unit: "departures" },
  churn: { area: "customers", unit: "departures" },
  causes: { area: "customers", unit: "causes" },
  products: { area: "customers", unit: "services" },
  top_customers: { area: "customers" },
  lifetimes: { area: "customers", unit: "months" },
  countries: { area: "customers", unit: "countries" },
  origins: { area: "customers", unit: "origins" },
  promotions: { area: "customers", unit: "orders" },
  affiliates: { area: "customers", unit: "affiliates" },
  servers: { area: "operations" },
  usage: { area: "operations" },
  suspended: { area: "operations", unit: "services" },
  domains: { area: "operations", unit: "domains" },
  expiring: { area: "operations", unit: "entries" },
  domain_notices: { area: "operations", unit: "mails" },
  hosted_domains: { area: "operations", unit: "domains" },
  support: { area: "operations", unit: "tickets" },
  tags: { area: "operations", unit: "tags" },
  answers: { area: "operations", unit: "answers" },
  scores: { area: "operations", unit: "rating" },
  opinions: { area: "operations", unit: "opinions" },
  low_scores: { area: "operations", unit: "opinions" },
  daily: { area: "operations", unit: "entries" },
  projects: { area: "operations", unit: "projects" },
  project_time: { area: "operations", unit: "hours" },
};

/** Reports about projects, which nobody sees while the operator does without them. */
const ofProjects: ReadonlyArray<TalliedReport> = ["projects", "project_time", "project_money"];

/** The reports of an area that somebody may see. Some have figures that not everyone shall know. */
export const reportsIn = (
  area: Listed["area"],
  { may, site }: Pick<Component.Shared.Value<typeof Visit>, "may" | "site">,
): ReadonlyArray<TalliedReport> =>
  Array.filter(
    Struct.keys(listed),
    (name) =>
      listed[name].area === area && may(`reports.${name}`) && (site.projects || !Array.contains(ofProjects, name)),
  );
