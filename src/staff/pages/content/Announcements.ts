/** The news that the operator publishes, with what waits for its time. */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterChoice, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Moment, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Views } from "#components/Views";
import { Words } from "#components/Words";
import { endonyms, Language } from "#domain/Language";
import { spanOfMonth } from "#domain/Spans";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { stateViews } from "../../States.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { SubjectLink } from "./AnnouncementFields.ts";
import { publicationStates, Published } from "./ArticleFields.ts";
import { LanguageBoxes, LanguageKey } from "./LanguageBoxes.ts";

class ListAnnouncements extends UiHttpApi.QueryService<ListAnnouncements>()("staff/ListAnnouncements", {
  ...queries,
  group: "staffContent",
  endpoint: "announcements",
}) {}
class GetFigures extends UiHttpApi.QueryService<GetFigures>()("staff/GetAnnouncementFigures", {
  ...queries,
  group: "staffContent",
  endpoint: "announcementFigures",
}) {}

export const Announcements = Html.component({
  name: "Announcements",
  props: Schema.Struct({ route: StaffRoute.subset(["Announcements"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    announcements: { query: ListAnnouncements, args: ({ props }) => ({ query: props.route.search }) },
    figures: { query: GetFigures, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { format, messages } = words;
      const { common } = messages;
      const { announcements: own, articles } = texts.content;
      const { before, ...search } = h.props.route.search;
      const at = (next: typeof h.props.route.search) => StaffRoute.Announcements.href({ search: next });
      const figures = Option.getOrUndefined(AsyncResult.value(h.queries.figures));
      const add = { label: texts.titles.NewAnnouncement, href: StaffRoute.NewAnnouncement.href() };
      return Page(h, {
        props: { title: texts.titles.Announcements },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [Opening(h, { props: { ...add, look: "main", icon: "add" } })],
            }),
            Views(
              h,
              own.state,
              stateViews(words, {
                names: publicationStates(texts),
                counts: figures?.states ?? {},
                all: figures?.all,
                now: search.state,
                href: (state) => at(state === undefined ? {} : { state }),
              }),
            ),
            Filter(
              h,
              FilterText({ label: common.search, name: "search", value: search.search }),
              FilterChoice({
                label: common.language,
                name: "language",
                value: search.language,
                options: Array.map(Language.literals, (value) => ({ value, label: endonyms[value] })),
              }),
              FilterChoice({
                label: own.month,
                name: "month",
                value: search.month,
                options: Array.map(figures?.months ?? [], ({ month }) => ({
                  value: month,
                  label: format.month(spanOfMonth(month).from),
                })),
              }),
              FilterChoice({
                label: articles.writer,
                name: "writer",
                value: search.writer,
                options: Array.map(figures?.writers ?? [], ({ id, name }) => ({ value: id, label: name })),
              }),
            ),
            Loaded(h, words, h.queries.announcements, (announcements) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: announcements.entries,
                  key: ({ id }) => id,
                  empty: { add },
                  columns: [
                    {
                      name: own.title,
                      cell: ({ id, title }) =>
                        h.a
                          .attr("href", StaffRoute.Announcement.href({ params: { id } }))
                          .children(words.translate(title)),
                    },
                    { name: own.state, isBeside: true, cell: ({ state }) => Published(h, texts, state) },
                    {
                      name: own.publishedAt,
                      cell: ({ publishedAt }) => publishedAt !== null && Moment(h, words, publishedAt),
                    },
                    { name: own.about, cell: ({ about }) => about !== null && SubjectLink(h, h.reads, about) },
                    {
                      name: articles.languages,
                      cell: ({ title }) =>
                        LanguageBoxes(
                          h,
                          texts,
                          Array.map(Struct.keys(title), (language) => ({ language, isOutdated: false })),
                        ),
                    },
                    {
                      name: articles.views,
                      isNumber: true,
                      cell: ({ state, views }) => state === "published" && format.number(views),
                    },
                  ],
                }),
                Array.isReadonlyArrayNonEmpty(announcements.entries) && LanguageKey(h, h.reads, ["has", "missing"]),
                Pager(h, words, before, nextOf(announcements), (more) => at({ ...search, ...more })),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListAnnouncements.layer, GetFigures.layer]));
