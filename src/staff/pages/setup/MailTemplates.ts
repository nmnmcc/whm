import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Badge } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { endonyms } from "#domain/Language";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class ListTemplates extends UiHttpApi.QueryService<ListTemplates>()("staff/ListTemplates", {
  ...queries,
  group: "mailTemplates",
  endpoint: "list",
}) {}

export const MailTemplates = Html.component({
  name: "MailTemplates",
  props: Schema.Struct({ route: StaffRoute.subset(["MailTemplates"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { templates: { query: ListTemplates, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { setup, templates: names, titles } = texts;
      const own = setup.mails;
      const { mailKind } = words.messages.vocabulary;
      return Page(h, {
        props: { title: titles.MailTemplates },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            Loaded(h, words, h.queries.templates, (templates) =>
              Table(h, words, {
                rows: templates,
                key: ({ message }) => message,
                columns: [
                  {
                    name: setup.name,
                    cell: ({ message }) =>
                      h.a
                        .attr("href", StaffRoute.MailTemplate.href({ params: { message } }))
                        .children(names.title[message]),
                  },
                  { name: own.about, cell: ({ kind }) => mailKind[kind] },
                  {
                    name: setup.state,
                    // Nearly all are sent. Those that are not should stand out.
                    cell: ({ disabled }) => disabled && Badge(h, "warn", setup.isOff),
                  },
                  {
                    name: own.changedIn,
                    needsName: true,
                    cell: ({ replaced }) => words.format.list(Array.map(replaced, (language) => endonyms[language])),
                  },
                ],
              }),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ListTemplates.layer));
