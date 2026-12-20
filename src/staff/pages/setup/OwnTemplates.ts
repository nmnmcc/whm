/** Templates of the operator's own, for mails that staff write by hand, and to welcome the customers of some products. */
import { Array, Schema, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Heading } from "#components/Editing";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Empty } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { endonyms } from "#domain/Language";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

export class ListOwnTemplates extends UiHttpApi.QueryService<ListOwnTemplates>()("staff/ListOwnTemplates", {
  ...queries,
  group: "mailTemplates",
  endpoint: "own",
}) {}

export const OwnTemplates = Html.component({
  name: "OwnTemplates",
  props: Schema.Struct({ route: StaffRoute.subset(["OwnTemplates"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { templates: { query: ListOwnTemplates, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { setup, titles } = texts;
      const own = setup.ownTemplates;
      const add = { label: titles.NewOwnTemplate, href: StaffRoute.NewOwnTemplate.href() };
      return Page(h, {
        props: { title: titles.OwnTemplates },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Heading(h, page.title(h.h1), add, own.intro),
            Loaded(h, words, h.queries.templates, (templates) =>
              Array.isReadonlyArrayEmpty(templates)
                ? Empty(h, { icon: "draft", text: own.empty, add })
                : Table(h, words, {
                    rows: templates,
                    key: ({ id }) => id,
                    columns: [
                      {
                        name: setup.name,
                        cell: ({ id, name }) =>
                          h.a.attr("href", StaffRoute.OwnTemplate.href({ params: { id } })).children(name),
                      },
                      { name: own.topic, cell: ({ topic }) => own.topics[topic] },
                      {
                        name: own.languages,
                        cell: ({ drafts }) =>
                          words.format.list(Array.map(Struct.keys(drafts), (each) => endonyms[each])),
                      },
                    ],
                  }),
            ),
            h.p(
              h.a
                .attr("href", StaffRoute.MailTemplate.href({ params: { message: "ServiceWelcome" } }))
                .children(own.usual),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ListOwnTemplates.layer));
