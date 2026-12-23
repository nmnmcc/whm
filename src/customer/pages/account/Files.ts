/** The files that staff share with the account, such as a contract. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Moment } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { addressIn } from "#domain/Site";

import { addresses, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class ListFiles extends UiHttpApi.QueryService<ListFiles>()("customer/ListFiles", {
  ...queries,
  group: "ownFiles",
  endpoint: "list",
}) {}

export const Files = Html.component({
  name: "Files",
  props: Schema.Struct({ route: CustomerRoute.subset(["Files"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { files: { query: ListFiles, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { files: own } = texts.account;
      return Page(h, {
        props: { title: texts.titles.Files },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            h.p(own.intro),
            Loaded(h, words, h.queries.files, (files) =>
              Table(h, words, {
                rows: files,
                key: ({ id }) => id,
                empty: { text: own.empty, add: null },
                columns: [
                  {
                    name: own.file,
                    cell: ({ id, name, size, title }) =>
                      h.div(
                        h.a
                          .attrs({
                            href: addressIn(visit.site, addresses.ownFiles.download({ params: { id } })),
                            rel: "external",
                            download: "",
                          })
                          .children(title),
                        h.div.class("faint small").children(`${name} · ${words.format.fileSize(size)}`),
                      ),
                  },
                  { name: own.added, needsName: true, cell: ({ createdAt }) => Moment(h, words, createdAt) },
                ],
              }),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ListFiles.layer));
