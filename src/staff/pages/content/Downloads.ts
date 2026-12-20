/** The files that customers can have, for those who offer them. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Heading } from "#components/Editing";
import { Filter, FilterChoice } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Moment, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import type { DownloadAccess } from "#domain/Downloads";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { choicesOf, ListCategories, placesOf } from "./Sections.ts";

class ListDownloads extends UiHttpApi.QueryService<ListDownloads>()("staff/ListDownloads", {
  ...queries,
  group: "staffContent",
  endpoint: "downloads",
}) {}

export const Downloads = Html.component({
  name: "Downloads",
  props: Schema.Struct({ route: StaffRoute.subset(["Downloads"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    downloads: { query: ListDownloads, args: ({ props }) => ({ query: props.route.search }) },
    categories: { query: ListCategories, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { announcements, articles, downloads: own } = texts.content;
      const { readers } = words.messages.vocabulary;
      const { before, ...search } = h.props.route.search;
      const choices = choicesOf(
        placesOf(words, Option.getOrElse(AsyncResult.value(h.queries.categories), Array.empty)),
      );
      const access: Readonly<Record<DownloadAccess["_tag"], string>> = {
        Everyone: readers.everyone,
        Customers: readers.customers,
        Owners: own.owners,
        Nobody: readers.nobody,
      };

      return Page(h, {
        props: { title: texts.titles.Downloads },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), { label: texts.titles.NewDownload, href: StaffRoute.NewDownload.href() }),
            Filter(
              h,
              words,
              StaffRoute.Downloads.href(),
              FilterChoice(h, words, {
                label: articles.category,
                name: "categoryId",
                value: search.categoryId,
                options: choices,
              }),
            ),
            Loaded(h, words, h.queries.downloads, (downloads) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: downloads.entries,
                  key: ({ id }) => id,
                  columns: [
                    {
                      name: announcements.title,
                      cell: ({ id, title }) =>
                        h.a.attr("href", StaffRoute.Download.href({ params: { id } })).children(words.translate(title)),
                    },
                    {
                      name: articles.category,
                      cell: ({ categoryId }) =>
                        Option.match(
                          Array.findFirst(choices, ({ value }) => value === categoryId),
                          { onNone: () => "", onSome: ({ label }) => label },
                        ),
                    },
                    { name: own.access, cell: (download) => access[download.access._tag] },
                    {
                      name: own.file,
                      needsName: true,
                      cell: ({ file }) =>
                        file === null ? own.elsewhere : `${file.name}, ${words.format.fileSize(file.size)}`,
                    },
                    { name: articles.changed, needsName: true, cell: ({ updatedAt }) => Moment(h, words, updatedAt) },
                    {
                      name: own.downloads,
                      isNumber: true,
                      needsName: true,
                      cell: (download) => words.format.number(download.downloads),
                    },
                  ],
                }),
                Pager(h, words, before, nextOf(downloads), (more) =>
                  StaffRoute.Downloads.href({ search: { ...search, ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListDownloads.layer, ListCategories.layer]));
