/** Everything that can be known about the business, each report with what it comes to now, and a field that finds one. */
import { Array, Option, pipe, Record, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { SearchInput } from "#components/Control";
import { placesIn } from "#components/Directory";
import { Page } from "#components/Page";
import { Head, Part } from "#components/Record";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { Cell, type TalliedReport } from "#domain/Reports";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { writtenIn } from "./ReportTable.ts";

class GetReportFigures extends UiHttpApi.QueryService<GetReportFigures>()("staff/GetReportFigures", {
  ...queries,
  group: "reports",
  endpoint: "figures",
}) {}

const areas = ["money", "customers", "operations"] as const;

/** What a number counts. Money and shares say that themselves. */
type Unit = "hours" | "months" | keyof StaffTexts["reports"]["figures"];

interface Listed {
  readonly area: (typeof areas)[number];
  readonly unit?: Unit;
}

/** In the order in which they stand there. */
const listed: Readonly<Record<TalliedReport, Listed>> = {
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

const Message = UiSchema.TaggedEnum({ Typed: { text: Schema.String } });

export const Reports = Html.component({
  name: "Reports",
  props: Schema.Struct({ route: StaffRoute.subset(["Reports"]) }),
  model: Schema.Struct({ text: Schema.String }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { figures: { query: GetReportFigures, args: () => ({}) } },
})
  .make({
    init: () => ({ text: "" }),
    update: { Typed: (_, { text }) => ({ text }) },
    view: (h, { text }) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { report, reports: own, titles } = texts;

      const figures: Readonly<Record<string, Cell>> = Option.match(AsyncResult.value(h.queries.figures), {
        onNone: () => ({}),
        onSome: (all) => Record.fromIterableWith(all, ({ name, value }) => [name, value]),
      });
      const written = (name: TalliedReport): string => {
        const cell: Cell | undefined = figures[name];
        const { unit } = listed[name];
        if (cell === undefined) return "";
        if (unit === undefined || !Cell.isAnyOf(["Count", "Decimal"])(cell)) return writtenIn(h.reads)(cell);
        return unit === "months" || unit === "hours"
          ? format[unit](cell.value)
          : own.figures[unit](format.count(cell.value));
      };

      const found = placesIn(
        Array.map(areas, (area) => ({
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
            Array.map((name) => ({ name, title: report.report[name].title, contents: [] })),
          ),
        })),
        text,
      );
      return Page(h, {
        props: { title: titles.Reports },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, { title: page.title(h.h1) }),
            SearchInput(h, { label: own.find, value: text, onUpdate: (next) => Message.Typed({ text: next }) }),
            Array.isReadonlyArrayEmpty(found)
              ? h.p.class("empty").attr("role", "status").children(messages.common.notFound)
              : h.div.class("columns").children(
                  ...Array.map(found, ({ places, title }) =>
                    Part(
                      h,
                      { title },
                      Table(h, words, {
                        rows: places,
                        key: ({ name }) => name,
                        empty: { add: null },
                        columns: [
                          {
                            name: own.table.name,
                            cell: ({ name, title: called }) =>
                              h.a.attr("href", StaffRoute.Report.href({ params: { name } })).children(called),
                          },
                          { name: own.table.value, isNumber: true, cell: ({ name }) => written(name) },
                        ],
                      }),
                    ).key(title),
                  ),
                ),
          ),
      });
    },
  })
  .pipe(Component.provide(GetReportFigures.layer));
