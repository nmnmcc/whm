import { Schema } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { Heading } from "#components/Editing";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Badge } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { ListAddons } from "./Parts.ts";

export const Addons = Html.component({
  name: "Addons",
  props: Schema.Struct({ route: StaffRoute.subset(["Addons"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { addons: { query: ListAddons, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { catalog: common, titles } = texts;
      const { number } = words.format;
      return Page(h, {
        props: { title: titles.Addons },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), { label: titles.NewAddon, href: StaffRoute.NewAddon.href() }),
            Loaded(h, words, h.queries.addons, (addons) =>
              Table(h, words, {
                rows: addons,
                key: ({ id }) => id,
                columns: [
                  {
                    name: common.name,
                    cell: ({ id, name }) =>
                      h.a.attr("href", StaffRoute.Addon.href({ params: { id } })).children(words.translate(name)),
                  },
                  {
                    name: common.state,
                    cell: ({ retired }) =>
                      retired ? Badge(h, "quiet", common.retired) : Badge(h, "good", common.onSale),
                  },
                  { name: titles.Products, isNumber: true, cell: ({ products }) => number(products) },
                  { name: titles.Services, isNumber: true, cell: ({ services }) => number(services) },
                ],
              }),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ListAddons.layer));
