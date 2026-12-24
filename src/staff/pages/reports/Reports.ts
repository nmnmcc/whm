/** Everything that can be known about the business, with a field that finds it. */
import { Array, pipe, Schema, Struct } from "effect";
import { Html } from "effect/ui/html";

import { Directory } from "#components/Directory";
import type { IconName } from "#components/Icon";
import { Page } from "#components/Page";
import { Part } from "#components/Record";
import type { ReportName } from "#domain/Reports";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Income } from "./Income.ts";
import { Trend } from "./Trend.ts";

const areas = ["money", "customers", "operations"] as const;

interface Listed {
  readonly area: (typeof areas)[number];
  readonly icon: IconName;
}

const listed: Readonly<Record<ReportName, Listed>> = {
  income: { area: "money", icon: "report" },
  gateways: { area: "money", icon: "payment" },
  recurring: { area: "money", icon: "renew" },
  forecast: { area: "money", icon: "calendar" },
  year_on_year: { area: "money", icon: "switch" },
  taxes: { area: "money", icon: "percent" },
  tax_by_country: { area: "money", icon: "domain" },
  reverse_charge: { area: "money", icon: "switch" },
  aging: { area: "money", icon: "schedule" },
  credit: { area: "money", icon: "payment" },
  products: { area: "customers", icon: "plan" },
  customers: { area: "customers", icon: "customer" },
  countries: { area: "customers", icon: "flag" },
  origins: { area: "customers", icon: "arrow" },
  lifetimes: { area: "customers", icon: "schedule" },
  top_customers: { area: "customers", icon: "star" },
  promotions: { area: "customers", icon: "coupon" },
  affiliates: { area: "customers", icon: "handshake" },
  cancellations: { area: "customers", icon: "calendar" },
  daily: { area: "operations", icon: "calendar" },
  domains: { area: "operations", icon: "domain" },
  domain_notices: { area: "operations", icon: "mail" },
  hosted_domains: { area: "operations", icon: "domain" },
  servers: { area: "operations", icon: "server" },
  usage: { area: "operations", icon: "report" },
  suspended: { area: "operations", icon: "suspend" },
  credit_given: { area: "money", icon: "currency" },
  support: { area: "operations", icon: "ticket" },
  tags: { area: "operations", icon: "coupon" },
  answers: { area: "operations", icon: "ticket" },
  scores: { area: "operations", icon: "star" },
  opinions: { area: "operations", icon: "star" },
  low_scores: { area: "operations", icon: "flag" },
  projects: { area: "operations", icon: "note" },
  project_time: { area: "operations", icon: "schedule" },
  project_money: { area: "money", icon: "file" },
};

/** Reports about projects, which nobody sees while the operator does without them. */
const ofProjects: ReadonlyArray<ReportName> = ["projects", "project_time", "project_money"];

export const Reports = Html.component({
  name: "Reports",
  props: Schema.Struct({ route: StaffRoute.subset(["Reports"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { texts: Texts, visit: Visit },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { texts, visit } = h.reads;
    const { overview, report, reports: own, titles } = texts;
    const { step = "day" } = h.props.route.search;
    return Page(h, {
      props: { title: titles.Reports },
      view: (page) =>
        h.section.class("stack stack-l").children(
          page.title(h.h1),
          visit.may("reports.income") && Part(h, { title: overview.income }, Income(h, {})),
          visit.may("reports.income") && Part(h, { title: overview.trend }, Trend(h, { props: { step } })),
          Directory(h, {
            props: {
              label: own.find,
              groups: Array.map(areas, (area) => ({
                title: own.areas[area],
                places: pipe(
                  Struct.keys(listed),
                  // Some reports have figures that not everyone shall know.
                  Array.filter(
                    (name) =>
                      listed[name].area === area &&
                      visit.may(`reports.${name}`) &&
                      (visit.site.projects || !Array.contains(ofProjects, name)),
                  ),
                  Array.map((name) => {
                    const { about, title } = report.report[name];
                    return {
                      title,
                      about,
                      icon: listed[name].icon,
                      href: StaffRoute.Report.href({ params: { name } }),
                      contents: [],
                    };
                  }),
                ),
              })).concat({
                title: own.areas.files,
                // Both need what reports need.
                places: visit.sees("Exports")
                  ? [
                      {
                        title: titles.Exports,
                        about: own.exports.about,
                        icon: "board",
                        href: StaffRoute.Exports.href(),
                        contents: [],
                      },
                      {
                        title: titles.Books,
                        about: own.books.about,
                        icon: "book",
                        href: StaffRoute.Books.href(),
                        contents: [],
                      },
                    ]
                  : [],
              }),
            },
          }),
        ),
    });
  },
});
