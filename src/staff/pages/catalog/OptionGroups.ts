import { Schema } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { Heading } from "#components/Editing";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Table } from "#components/Table";
import { Words } from "#components/Words";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { ListOptionGroups } from "./Parts.ts";

export const OptionGroups = Html.component({
  name: "OptionGroups",
  props: Schema.Struct({ route: StaffRoute.subset(["OptionGroups"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { groups: { query: ListOptionGroups, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { catalog: common, titles } = texts;
      const { number } = words.format;
      const add = { label: titles.NewOptionGroup, href: StaffRoute.NewOptionGroup.href() };
      return Page(h, {
        props: { title: titles.OptionGroups },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), add),
            Loaded(h, words, h.queries.groups, (groups) =>
              Table(h, words, {
                rows: groups,
                key: ({ id }) => id,
                empty: { add },
                columns: [
                  {
                    name: common.name,
                    cell: ({ id, name }) =>
                      h.a.attr("href", StaffRoute.OptionGroup.href({ params: { id } })).children(words.translate(name)),
                  },
                  { name: common.options.options, isNumber: true, cell: ({ options }) => number(options) },
                  { name: titles.Products, isNumber: true, cell: ({ products }) => number(products) },
                ],
              }),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ListOptionGroups.layer));
