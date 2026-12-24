/** What was taken over from other systems. */
import { Array, Equal, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Heading } from "#components/Editing";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Moment, Status } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { cameIn } from "./ImportFindings.ts";

class ListImports extends UiHttpApi.QueryService<ListImports>()("staff/ListImports", {
  ...queries,
  group: "imports",
  endpoint: "imports",
}) {}

export const Imports = Html.component({
  name: "Imports",
  props: Schema.Struct({ route: StaffRoute.subset(["Imports"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { imports: { query: ListImports, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { imports: own, titles } = texts;
      const add = { label: own.add, href: StaffRoute.NewImport.href() };
      return Page(h, {
        props: { title: titles.Imports },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Heading(h, page.title(h.h1), add),
            Loaded(h, words, h.queries.imports, (imports) =>
              Table(h, words, {
                rows: imports,
                key: ({ id }) => id,
                empty: { text: own.none, add },
                columns: [
                  { name: own.source, cell: ({ source }) => source },
                  { name: texts.logs.when, isShort: true, cell: ({ doneAt }) => Moment(h, words, doneAt) },
                  { name: own.by, cell: ({ admin }) => admin?.name ?? own.commandLine },
                  { name: own.added, cell: ({ counts }) => cameIn(words, texts, counts) },
                  {
                    name: own.sums,
                    isShort: true,
                    cell: ({ sums }) =>
                      Array.every(sums, ({ here, there }) => Equal.equals(here, there))
                        ? Status(h, "good", own.equal)
                        : Status(h, "warn", own.unequal),
                  },
                ],
              }),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ListImports.layer));
