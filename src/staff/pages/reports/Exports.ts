/** The exports that staff have put together, each to be downloaded again with what is there today. */
import { Array, Option, pipe, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Heading } from "#components/Editing";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { kindsFor } from "#domain/Exports";
import type { ExportId } from "#domain/Ids";
import { addressIn } from "#domain/Site";

import { addresses, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListDispatches, scheduleOf } from "./Dispatches.ts";
import { filterText, ListExports } from "./ExportForm.ts";

class CountExports extends UiHttpApi.QueryService<CountExports>()("staff/CountExports", {
  ...queries,
  group: "reports",
  endpoint: "exportFigures",
}) {}

export const Exports = Html.component({
  name: "Exports",
  props: Schema.Struct({ route: StaffRoute.subset(["Exports"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    exports: { query: ListExports, args: () => ({}) },
    figures: { query: CountExports, args: () => ({}) },
    dispatches: { query: ListDispatches, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { titles } = texts;
      const own = texts.reports.exports;
      const { sending } = texts.reports;
      const dispatches = Option.getOrElse(AsyncResult.value(h.queries.dispatches), () => []);
      const countOf = (id: ExportId) =>
        pipe(
          AsyncResult.value(h.queries.figures),
          Option.flatMap(Array.findFirst((figure) => figure.id === id)),
          Option.match({ onNone: () => "", onSome: ({ count }) => words.format.number(count) }),
        );
      const add = { label: titles.NewExport, href: StaffRoute.NewExport.href() };
      // Who may change none of the kinds of records makes no export.
      const mayAdd = Array.isReadonlyArrayNonEmpty(kindsFor(visit.may));
      return Page(h, {
        props: { title: titles.Exports },
        view: (page) =>
          h.section.class("stack stack-l").children(
            mayAdd ? Heading(h, page.title(h.h1), add) : page.title(h.h1),
            Loaded(h, words, h.queries.exports, (exports) =>
              Table(h, words, {
                rows: exports,
                key: ({ id }) => id,
                empty: { text: own.empty, add: mayAdd ? add : null },
                columns: [
                  {
                    name: texts.setup.name,
                    cell: ({ id, name }) => h.a.attr("href", StaffRoute.Export.href({ params: { id } })).children(name),
                  },
                  { name: own.kind, cell: ({ kind }) => own.kinds[kind] },
                  {
                    name: own.filters,
                    cell: ({ filters, kind }) =>
                      Array.isReadonlyArrayNonEmpty(filters) &&
                      h.ul
                        .class("stack stack-s")
                        .children(
                          ...Array.map(filters, (filter, index) =>
                            h.li.key(`${index}`).children(filterText(h.reads, kind, filter)),
                          ),
                        ),
                  },
                  { name: own.rows, isNumber: true, cell: ({ id }) => countOf(id) },
                  {
                    name: sending.title,
                    cell: ({ id }) => {
                      const sent = Array.filter(dispatches, ({ exports: all }) =>
                        Array.some(all, (one) => one.id === id),
                      );
                      return (
                        Array.isReadonlyArrayNonEmpty(sent) &&
                        h.ul
                          .class("stack stack-s")
                          .children(
                            ...Array.map(sent, (dispatch) =>
                              h.li
                                .key(dispatch.id)
                                .children(
                                  scheduleOf(h.reads, dispatch),
                                  !dispatch.enabled && h.div.class("faint small").children(sending.paused),
                                ),
                            ),
                          )
                      );
                    },
                  },
                  {
                    name: null,
                    cell: ({ id, name }) =>
                      LinkButton(h, {
                        label: own.download,
                        icon: "download",
                        look: "text",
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
  .pipe(Component.provide([ListExports.layer, CountExports.layer, ListDispatches.layer]));
