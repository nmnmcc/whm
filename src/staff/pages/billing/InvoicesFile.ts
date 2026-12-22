/** Many invoices as one file, for whoever files them, prints them or passes them on. */
import { LinkButton } from "@nmnmcc/material/Button";
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterChoice, FilterSpan } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Facts } from "#components/Show";
import { Words } from "#components/Words";
import { mostInFile } from "#domain/Documents";
import { GatewayName } from "#domain/Modules";
import { addressIn } from "#domain/Site";
import { InvoiceStatus } from "#domain/Vocabulary";
import { moduleName } from "#localization/Cells";

import { addresses, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class CountInvoices extends UiHttpApi.QueryService<CountInvoices>()("staff/CountInvoices", {
  ...queries,
  group: "staffDocuments",
  endpoint: "invoicesInFile",
}) {}

/** Drafts have no number, so none of them is in the file. */
const statuses = Array.filter(InvoiceStatus.literals, (status) => status !== "draft");

export const InvoicesFile = Html.component({
  name: "InvoicesFile",
  props: Schema.Struct({ route: StaffRoute.subset(["InvoicesFile"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { count: { query: CountInvoices, args: ({ props: { route } }) => ({ query: route.search }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { billing, sales, titles } = texts;
      const { search } = h.props.route;
      return Page(h, {
        props: { title: titles.InvoicesFile },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            Filter(
              h,
              FilterSpan({
                label: messages.document.invoicedOn,
                from: { name: "from", value: search.from },
                until: { name: "until", value: search.until },
              }),
              FilterChoice({
                label: messages.document.method,
                name: "gateway",
                value: search.gateway,
                options: Array.map(GatewayName.literals, (value) => ({ value, label: moduleName(value, messages) })),
              }),
              FilterChoice({
                label: sales.state,
                name: "status",
                value: search.status,
                options: Array.map(statuses, (value) => ({ value, label: messages.vocabulary.invoiceStatus[value] })),
              }),
            ),
            Loaded(h, words, h.queries.count, (count) =>
              count > mostInFile
                ? h.p.class("notice notice-warn").children(messages.rule.documents_too_many)
                : h.div.class("stack").children(
                    Facts(h, [[titles.Invoices, format.number(count)]]),
                    count > 0 &&
                      h.div.children(
                        LinkButton(h, {
                          label: billing.pdf,
                          icon: "picture_as_pdf",
                          color: "filled",
                          href: addressIn(visit.site, addresses.staffDocuments.invoices({ query: search })),
                        }).attrs({ rel: "external", download: "" }),
                      ),
                  ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(CountInvoices.layer));
