/** Everything that can be known about the business, and the logs of what happened, with a field that finds them. */
import { Array, pipe, Schema, Struct } from "effect";
import { Html } from "effect/ui/html";

import { Directory } from "#components/Directory";
import { Page } from "#components/Page";
import type { ReportName } from "#domain/Reports";

import * as Navigation from "../../Navigation.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

const areas = ["money", "customers", "operations"] as const;

interface Listed {
  readonly area: (typeof areas)[number];
  readonly icon: string;
}

const listed: Readonly<Record<ReportName, Listed>> = {
  income: { area: "money", icon: "bar_chart" },
  gateways: { area: "money", icon: "credit_card" },
  recurring: { area: "money", icon: "autorenew" },
  forecast: { area: "money", icon: "event_upcoming" },
  year_on_year: { area: "money", icon: "compare_arrows" },
  taxes: { area: "money", icon: "percent" },
  tax_by_country: { area: "money", icon: "public" },
  reverse_charge: { area: "money", icon: "swap_horiz" },
  aging: { area: "money", icon: "hourglass_bottom" },
  credit: { area: "money", icon: "account_balance_wallet" },
  products: { area: "customers", icon: "inventory_2" },
  customers: { area: "customers", icon: "person_add" },
  countries: { area: "customers", icon: "flag" },
  origins: { area: "customers", icon: "signpost" },
  lifetimes: { area: "customers", icon: "timelapse" },
  top_customers: { area: "customers", icon: "star" },
  promotions: { area: "customers", icon: "sell" },
  affiliates: { area: "customers", icon: "handshake" },
  cancellations: { area: "customers", icon: "event_busy" },
  daily: { area: "operations", icon: "today" },
  domains: { area: "operations", icon: "language" },
  domain_notices: { area: "operations", icon: "mark_email_read" },
  hosted_domains: { area: "operations", icon: "travel_explore" },
  servers: { area: "operations", icon: "dns" },
  usage: { area: "operations", icon: "data_usage" },
  suspended: { area: "operations", icon: "pause_circle" },
  credit_given: { area: "money", icon: "savings" },
  support: { area: "operations", icon: "support_agent" },
  tags: { area: "operations", icon: "label" },
  answers: { area: "operations", icon: "forum" },
  scores: { area: "operations", icon: "star_half" },
  opinions: { area: "operations", icon: "reviews" },
  low_scores: { area: "operations", icon: "thumb_down" },
  projects: { area: "operations", icon: "assignment" },
  project_time: { area: "operations", icon: "schedule" },
  project_money: { area: "money", icon: "request_quote" },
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
    const { report, reports: own, titles } = texts;
    const logs = visit.session === null ? [] : Navigation.logsFor(visit.session);
    return Page(h, {
      props: { title: titles.Reports },
      view: (page) =>
        h.section.class("stack stack-l").children(
          page.title(h.h1),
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
              })).concat(
                {
                  title: own.areas.files,
                  // Both need what reports need.
                  places: visit.sees("Exports")
                    ? [
                        {
                          title: titles.Exports,
                          about: own.exports.about,
                          icon: "table_view",
                          href: StaffRoute.Exports.href(),
                          contents: [],
                        },
                        {
                          title: titles.Books,
                          about: own.books.about,
                          icon: "menu_book",
                          href: StaffRoute.Books.href(),
                          contents: [],
                        },
                      ]
                    : [],
                },
                {
                  title: own.areas.logs,
                  places: Array.map(logs, ({ href, icon, tag }) => ({
                    title: titles[tag],
                    about: own.logs[tag],
                    icon,
                    href: href(),
                    contents: [],
                  })),
                },
              ),
            },
          }),
        ),
    });
  },
});
