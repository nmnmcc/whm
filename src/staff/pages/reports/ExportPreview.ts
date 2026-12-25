/** The first rows that an export would have, and how many there are, while somebody still puts it together. */
import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Part } from "#components/Record";
import { Empty } from "#components/Show";
import { Words } from "#components/Words";
import { ExportContents } from "#domain/Exports";

import { queries } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { CellTable } from "./ReportTable.ts";

class PreviewExport extends UiHttpApi.QueryService<PreviewExport>()("staff/PreviewExport", {
  ...queries,
  group: "reports",
  endpoint: "previewExport",
}) {}

export const ExportPreview = Html.component({
  name: "ExportPreview",
  /** Null while a filter still lacks its value. */
  props: Schema.Struct({ contents: Schema.NullOr(ExportContents) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    preview: {
      query: PreviewExport,
      args: ({ props: { contents } }) => (contents === null ? undefined : { payload: contents }),
      debounce: "400 millis",
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { format } = h.reads.words;
      const { exports: own } = h.reads.texts.reports;
      const count = Option.getOrNull(
        AsyncResult.value(AsyncResult.map(h.queries.preview, ({ count: all, rows }) => ({ all, shown: rows.length }))),
      );
      return Part(
        h,
        {
          title: own.preview,
          more:
            count !== null &&
            count.shown < count.all &&
            h.span
              .class("faint")
              .attr("role", "status")
              .children(own.first(format.number(count.shown), format.number(count.all))),
        },
        h.props.contents === null
          ? Empty(h, { text: own.waits, add: null })
          : Loaded(h, h.reads.words, h.queries.preview, ({ columns, rows }) =>
              CellTable(h, h.reads, { columns, rows, moved: own.preview, empty: own.nothing }),
            ),
      );
    },
  })
  .pipe(Component.provide(PreviewExport.layer));
