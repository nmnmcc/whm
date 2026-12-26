/** The files that customers can have, for those who offer them, with whether they can be downloaded. */
import { Array, Option, Schema, String, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterChoice, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Breaking, Moment, Pager, Status } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Views } from "#components/Views";
import { Words } from "#components/Words";
import { DownloadAccess, DownloadProblem, type DownloadRecord } from "#domain/Downloads";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { stateViews } from "../../States.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListProducts } from "../catalog/Parts.ts";
import { DownloadForms } from "./DownloadForms.ts";
import { choicesOf, ListCategories, ListDownloads, placesOf } from "./Sections.ts";

class GetFigures extends UiHttpApi.QueryService<GetFigures>()("staff/GetDownloadFigures", {
  ...queries,
  group: "staffContent",
  endpoint: "downloadFigures",
}) {}

/** An address as people read it, without what is the same for all. */
const plain = ({ host, pathname }: URL): string => `${host}${String.replace(/\/$/u, "")(pathname)}`;

export const Downloads = Html.component({
  name: "Downloads",
  props: Schema.Struct({ route: StaffRoute.subset(["Downloads"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    downloads: {
      query: ListDownloads,
      args: ({ props }) => ({ query: Struct.omit(props.route.search, ["edit"]) }),
    },
    figures: { query: GetFigures, args: () => ({}) },
    categories: { query: ListCategories, args: () => ({}) },
    products: { query: ListProducts, args: ({ reads: { visit } }) => (visit.may("catalog") ? {} : undefined) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { format, messages, translate } = words;
      const { articles, downloads: own, pictures } = texts.content;
      const { readers } = messages.vocabulary;
      const { before, edit: _, ...search } = h.props.route.search;
      const at = (next: typeof h.props.route.search) => StaffRoute.Downloads.href({ search: next });
      const figures = Option.getOrUndefined(AsyncResult.value(h.queries.figures));
      const products = Option.getOrElse(AsyncResult.value(h.queries.products), Array.empty);
      const choices = choicesOf(
        placesOf(words, Option.getOrElse(AsyncResult.value(h.queries.categories), Array.empty)),
      );
      const add = { label: own.add, href: at({ ...search, edit: "new" }) };

      /** For whom a file is. Whoever may see the products learns which ones that takes. */
      const accessOf = DownloadAccess.match({
        Everyone: () => readers.everyone,
        Customers: () => readers.customers,
        Owners: ({ products: those }) => {
          const names = Array.flatMap(products, ({ id, name }) => (Array.contains(those, id) ? [translate(name)] : []));
          return Array.isReadonlyArrayNonEmpty(names) ? format.list(names) : own.owners;
        },
        Nobody: () => readers.nobody,
      });
      const stateOf = ({ checked }: DownloadRecord) => {
        if (checked === null) return null;
        if (checked.problem === null) return Status(h, "good", own.fine);
        return Status(
          h,
          "bad",
          DownloadProblem.match(checked.problem, {
            Refused: ({ status }) => `${status}`,
            Silent: () => own.silent,
            Missing: () => own.missing,
          }),
        );
      };

      return Page(h, {
        props: { title: texts.titles.Downloads },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [Opening(h, { props: { ...add, look: "main", icon: "upload" } })],
            }),
            Views(
              h,
              own.access,
              stateViews(words, {
                names: {
                  Everyone: readers.everyone,
                  Customers: readers.customers,
                  Owners: own.owners,
                  Nobody: readers.nobody,
                },
                counts: figures?.access ?? {},
                all: figures?.all,
                now: search.access,
                href: (access) => at(access === undefined ? {} : { access }),
              }),
            ),
            Filter(
              h,
              FilterText({ label: messages.common.search, name: "search", value: search.search }),
              FilterChoice({
                label: articles.category,
                name: "categoryId",
                value: search.categoryId,
                options: choices,
              }),
              FilterChoice({
                label: own.place,
                name: "place",
                value: search.place,
                options: [
                  { value: "here", label: own.here },
                  { value: "elsewhere", label: own.elsewhere },
                ],
              }),
              FilterChoice({
                label: own.link,
                name: "link",
                value: search.link,
                options: [
                  { value: "fine", label: own.fine },
                  { value: "broken", label: own.broken },
                ],
              }),
            ),
            Loaded(h, words, h.queries.downloads, (downloads) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: downloads.entries,
                  key: ({ id }) => id,
                  empty: { add },
                  columns: [
                    {
                      name: own.file,
                      cell: ({ file, id, title, url }) =>
                        h.div.children(
                          h.a.attr("href", at({ ...search, edit: id })).children(translate(title)),
                          h.div
                            .class("faint small")
                            .children(Breaking(h, file?.name ?? (url === null ? "" : plain(url)))),
                        ),
                    },
                    {
                      name: articles.category,
                      cell: ({ categoryId }) =>
                        Option.match(
                          Array.findFirst(choices, ({ value }) => value === categoryId),
                          { onNone: () => "", onSome: ({ label }) => label },
                        ),
                    },
                    {
                      name: own.access,
                      cell: ({ access, services }) =>
                        h.div.children(
                          accessOf(access),
                          services !== null &&
                            h.div.class("faint small").children(own.services(format.count(services))),
                        ),
                    },
                    {
                      name: pictures.size,
                      isNumber: true,
                      cell: ({ file }) => file !== null && format.fileSize(file.size),
                    },
                    {
                      name: own.downloads,
                      isNumber: true,
                      cell: (download) => format.number(download.downloads),
                    },
                    { name: articles.changed, cell: ({ updatedAt }) => Moment(h, words, updatedAt) },
                    { name: own.link, isBeside: true, cell: stateOf },
                  ],
                }),
                Pager(h, words, before, nextOf(downloads), (more) => at({ ...search, ...more })),
              ),
            ),
            DownloadForms(h, { props: { route: h.props.route } }),
          ),
      });
    },
  })
  .pipe(Component.provide([ListDownloads.layer, GetFigures.layer, ListCategories.layer, ListProducts.layer]));
