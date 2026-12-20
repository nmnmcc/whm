/** Everything that can be known about the business. */
import { Array, pipe, Schema } from "effect";
import { Html } from "effect/ui/html";

import { Page } from "#components/Page";
import { ReportName } from "#domain/Reports";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

const areas = ["money", "customers", "operations"] as const;

const areaOf: Readonly<Record<ReportName, (typeof areas)[number]>> = {
  income: "money",
  gateways: "money",
  recurring: "money",
  taxes: "money",
  aging: "money",
  credit: "money",
  customers: "customers",
  top_customers: "customers",
  products: "customers",
  promotions: "customers",
  affiliates: "customers",
  cancellations: "customers",
  domains: "operations",
  servers: "operations",
  support: "operations",
};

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
    const shown = pipe(
      Array.map(areas, (area) => ({
        area,
        names: Array.filter(ReportName.literals, (name) => areaOf[name] === area && visit.may(`reports.${name}`)),
      })),
      Array.filter(({ names }) => Array.isReadonlyArrayNonEmpty(names)),
    );
    return Page(h, {
      props: { title: titles.Reports },
      view: (page) =>
        h.section.class("stack-l stack").children(
          page.title(h.h1),
          ...Array.map(shown, ({ area, names }) =>
            h.section
              .key(area)
              .class("stack")
              .children(
                h.h2(own.areas[area]),
                h.ul.class("tiles tiles-l").children(
                  ...Array.map(names, (name) =>
                    h.li.key(name).children(
                      h.a
                        .class("tile")
                        .attr("href", StaffRoute.Report.href({ params: { name } }))
                        .children(
                          h.strong(report.report[name].title),
                          h.span.class("faint small").children(report.report[name].about),
                        ),
                    ),
                  ),
                ),
              ),
          ),
        ),
    });
  },
});
