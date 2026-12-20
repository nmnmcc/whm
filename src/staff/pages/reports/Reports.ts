/** Everything that can be known about the business, with a field that finds it. */
import { Array, pipe, Schema, Struct } from "effect";
import { Html } from "effect/ui/html";

import { Directory } from "#components/Directory";
import { Page } from "#components/Page";
import type { ReportName } from "#domain/Reports";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

const areas = ["money", "customers", "operations"] as const;

interface Listed {
  readonly area: (typeof areas)[number];
  readonly icon: string;
}

const listed: Readonly<Record<ReportName, Listed>> = {
  income: { area: "money", icon: "bar_chart" },
  gateways: { area: "money", icon: "credit_card" },
  recurring: { area: "money", icon: "autorenew" },
  taxes: { area: "money", icon: "percent" },
  tax_by_country: { area: "money", icon: "public" },
  reverse_charge: { area: "money", icon: "swap_horiz" },
  aging: { area: "money", icon: "hourglass_bottom" },
  credit: { area: "money", icon: "account_balance_wallet" },
  products: { area: "customers", icon: "inventory_2" },
  customers: { area: "customers", icon: "person_add" },
  top_customers: { area: "customers", icon: "star" },
  promotions: { area: "customers", icon: "sell" },
  affiliates: { area: "customers", icon: "handshake" },
  cancellations: { area: "customers", icon: "event_busy" },
  domains: { area: "operations", icon: "language" },
  servers: { area: "operations", icon: "dns" },
  support: { area: "operations", icon: "support_agent" },
};

export const Reports = Html.component({
  name: "Reports",
  props: Schema.Struct({ route: StaffRoute.subset(["Reports"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { texts: Texts },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { report, reports: own, titles } = h.reads.texts;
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
                  Array.filter((name) => listed[name].area === area),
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
              })),
            },
          }),
        ),
    });
  },
});
