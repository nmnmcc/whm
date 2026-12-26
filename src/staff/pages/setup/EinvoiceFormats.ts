/** What customers can receive of their documents: what each format holds, what is missing for it, and who receives it. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Status } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import type { FormatState } from "#domain/Electronic";
import { sectionOf } from "#domain/Settings";

import { queries } from "../../Client.ts";
import { connectionsOf } from "../../Links.ts";
import { addressOfRules } from "../../Navigation.ts";
import { Texts } from "../../Texts.ts";

class ListEinvoiceFormats extends UiHttpApi.QueryService<ListEinvoiceFormats>()("staff/ListEinvoiceFormats", {
  ...queries,
  group: "setup",
  endpoint: "einvoiceFormats",
}) {}

export const EinvoiceFormats = Html.component({
  name: "EinvoiceFormats",
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { formats: { query: ListEinvoiceFormats, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { settings, setup } = texts;
      const own = setup.einvoices;
      const { format, messages } = words;
      const missing = (fact: FormatState["lacking"][number]) =>
        fact === "accessPoint"
          ? h.a.key(fact).attr("href", connectionsOf(fact)).children(own.accessPoint)
          : h.a.key(fact).attr("href", addressOfRules(sectionOf[fact])).children(settings.setting[fact].label);
      return h.section.class("card stack").children(
        h.h2(own.title),
        Loaded(h, words, h.queries.formats, (formats) =>
          Table(h, words, {
            rows: formats,
            key: ({ format: name }) => name,
            empty: { add: null },
            columns: [
              { name: own.format, cell: ({ format: name }) => messages.vocabulary.einvoiceFormat[name] },
              { name: own.data, cell: ({ format: name }) => own.holds[name] },
              {
                name: setup.state,
                isBeside: true,
                cell: ({ lacking }) =>
                  Array.isReadonlyArrayEmpty(lacking)
                    ? Status(h, "good", own.complete)
                    : Status(h, "bad", own.incomplete),
              },
              {
                name: own.lacking,
                cell: ({ lacking }) => h.div.class("value-lines").children(...Array.map(lacking, missing)),
              },
              { name: own.customers, isNumber: true, cell: ({ customers }) => format.number(customers) },
            ],
          }),
        ),
      );
    },
  })
  .pipe(Component.provide([ListEinvoiceFormats.layer]));
