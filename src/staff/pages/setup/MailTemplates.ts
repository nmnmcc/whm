import { List, ListIcon, ListItemLink } from "@nmnmcc/material/List";
import { Array, pipe, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Badge } from "#components/Show";
import { Words } from "#components/Words";
import { endonyms } from "#domain/Language";
import { MailKind } from "#domain/Vocabulary";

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
          h.section.class("stack stack-l").children(
            Head(h, { title: page.title(h.h1), about: setup.hub.about.MailTemplates }),
            Loaded(h, words, h.queries.templates, (templates) =>
              h.div.class("directory").children(
                ...pipe(
                  MailKind.literals,
                  Array.map((kind) => ({ kind, ofKind: Array.filter(templates, (each) => each.kind === kind) })),
                  Array.filter(({ ofKind }) => Array.isReadonlyArrayNonEmpty(ofKind)),
                  Array.map(({ kind, ofKind }) =>
                    h.section
                      .key(kind)
                      .class("stack")
                      .children(
                        h.h2(mailKind[kind]),
                        List(h, { label: mailKind[kind], variant: "segmented" }).children(
                          ...Array.map(ofKind, ({ disabled, message, replaced }) =>
                            ListItemLink(h, {
                              headline: names.title[message],
                              supportingText: Array.isReadonlyArrayNonEmpty(replaced)
                                ? own.ownIn(words.format.list(Array.map(replaced, (language) => endonyms[language])))
                                : undefined,
                              leading: [ListIcon(h, disabled ? "notifications_off" : "mail")],
                              // Nearly all are sent. Those that are not should stand out.
                              trailing: disabled ? [Badge(h, "warn", setup.isOff)] : undefined,
                              href: StaffRoute.MailTemplate.href({ params: { message } }),
                            }).key(message),
                          ),
                        ),
                      ),
                  ),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ListTemplates.layer));
