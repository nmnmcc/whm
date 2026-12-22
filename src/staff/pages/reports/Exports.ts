/** The exports that staff have put together, each to be downloaded again with what is there today. */
import { LinkButton } from "@nmnmcc/material/Button";
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Heading } from "#components/Editing";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Empty } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { columnsOf, kindsFor } from "#domain/Exports";
import { addressIn } from "#domain/Site";

import { addresses, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class ListExports extends UiHttpApi.QueryService<ListExports>()("staff/ListExports", {
  ...queries,
  group: "reports",
  endpoint: "exports",
}) {}

export const Exports = Html.component({
  name: "Exports",
  props: Schema.Struct({ route: StaffRoute.subset(["Exports"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { exports: { query: ListExports, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { titles } = texts;
      const own = texts.reports.exports;
      const { column: columnTitles } = texts.report;
      const add = { label: titles.NewExport, href: StaffRoute.NewExport.href() };
      // Who may change none of the kinds of records makes no export.
      const mayAdd = Array.isReadonlyArrayNonEmpty(kindsFor(visit.may));
      return Page(h, {
        props: { title: titles.Exports },
        view: (page) =>
          h.section.class("stack stack-l").children(
            mayAdd
              ? Heading(h, page.title(h.h1), add, own.about)
              : Head(h, { title: page.title(h.h1), about: own.about }),
            Loaded(h, words, h.queries.exports, (exports) =>
              Array.isReadonlyArrayEmpty(exports)
                ? Empty(h, { icon: "table_view", text: own.empty, ...(mayAdd ? { add } : {}) })
                : Table(h, words, {
                    rows: exports,
                    key: ({ id }) => id,
                    columns: [
                      {
                        name: texts.setup.name,
                        cell: ({ id, name }) =>
                          h.a.attr("href", StaffRoute.Export.href({ params: { id } })).children(name),
                      },
                      { name: own.kind, cell: ({ kind }) => own.kinds[kind] },
                      {
                        name: own.columns,
                        needsName: true,
                        cell: ({ columns, kind }) =>
                          words.format.list(Array.map(columnsOf(kind, columns), ([column]) => columnTitles[column])),
                      },
                      {
                        name: null,
                        cell: ({ id, name }) =>
                          LinkButton(h, {
                            label: own.download,
                            icon: "download",
                            color: "text",
                            href: addressIn(visit.site, addresses.reports.exportFile({ params: { id } })),
                          })
                            .attrs({ rel: "external", download: "" })
                            .attr("aria-description", name),
                      },
                    ],
                  }),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ListExports.layer));
