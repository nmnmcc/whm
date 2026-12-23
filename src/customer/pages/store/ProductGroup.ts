/** One section of the store. */
import { Array, Schema } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Path } from "#components/Place";
import { foreign } from "#components/Prose";
import { Head } from "#components/Record";
import { Words } from "#components/Words";
import type { StoreGroup } from "#domain/Store";

import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Currencies } from "./Currencies.ts";
import { lookOf, ShowSection } from "./Queries.ts";
import { Shelf } from "./Shelf.ts";

const told = ({ headline, searchTexts }: StoreGroup) => searchTexts.description ?? headline.text;

export const ProductGroup = Html.component({
  name: "ProductGroup",
  props: Schema.Struct({ route: CustomerRoute.subset(["ProductGroup"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    section: {
      query: ShowSection,
      args: ({ props, reads }) => ({
        params: { slug: props.route.params.group },
        query: lookOf(reads.visit.reading),
      }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { store } = texts;
      return LoadedPage(h, words, h.queries.section, ({ currency, group }) =>
        Page(h, {
          props: {
            title: group.name.text,
            headTitle: group.searchTexts.title ?? group.name.text,
            ...(told(group) === "" ? {} : { description: told(group) }),
          },
          view: (page) =>
            h.section.class("stack stack-l").children(
              h.div.class("stack").children(
                Path(h, words, [{ label: texts.titles.Store, href: CustomerRoute.Store.href() }]),
                Head(h, {
                  title: page.title(h.h1.attr("lang", foreign(words, group.name))),
                  actions: [Currencies(h, words, store, visit, CustomerRoute.print(h.props.route))],
                }),
                group.headline.text !== "" &&
                  h.p.attr("lang", foreign(words, group.headline)).children(group.headline.text),
              ),
              Array.isReadonlyArrayEmpty(group.products)
                ? h.p.class("empty").children(store.nothing)
                : Shelf(h, words, store, { currency, group, heading: (name) => h.h2(name) }),
            ),
        }),
      );
    },
  })
  .pipe(Component.provide(ShowSection.layer));
