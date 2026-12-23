/** All that is on sale, in its sections. */
import { Array, Schema } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { foreign } from "#components/Prose";
import { Head } from "#components/Record";
import { Words } from "#components/Words";

import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Currencies } from "./Currencies.ts";
import { lookOf, ShowFront } from "./Queries.ts";
import { Shelf } from "./Shelf.ts";

export const Store = Html.component({
  name: "Store",
  props: Schema.Struct({ route: CustomerRoute.subset(["Store"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { front: { query: ShowFront, args: ({ reads }) => ({ query: lookOf(reads.visit.reading) }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { store } = texts;
      return Page(h, {
        props: { title: texts.titles.Store, description: store.about(visit.site.companyName) },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [Currencies(h, words, store, visit, CustomerRoute.print(h.props.route))],
            }),
            Loaded(h, words, h.queries.front, ({ currency, groups }) =>
              Array.isReadonlyArrayEmpty(groups)
                ? h.p.class("empty").children(store.nothing)
                : h.div.class("stack stack-l").children(
                    ...Array.map(groups, (group) =>
                      h.section
                        .key(group.id)
                        .class("stack")
                        .children(
                          h.h2(
                            h.a
                              .attrs({
                                href: CustomerRoute.ProductGroup.href({ params: { group: group.slug } }),
                                lang: foreign(words, group.name),
                              })
                              .children(group.name.text),
                          ),
                          group.headline.text !== "" &&
                            h.p.attr("lang", foreign(words, group.headline)).children(group.headline.text),
                          Shelf(h, words, store, { currency, group, heading: (name) => h.h3(name) }),
                        ),
                    ),
                  ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ShowFront.layer));
