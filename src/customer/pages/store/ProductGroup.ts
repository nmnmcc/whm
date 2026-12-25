/** One section of the store, with its products beside each other. */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Path } from "#components/Place";
import { foreign } from "#components/Prose";
import { Head } from "#components/Record";
import { Empty } from "#components/Show";
import { Choices } from "#components/Views";
import { Words } from "#components/Words";
import { Recurring } from "#domain/Cycle";
import type { StoreGroup } from "#domain/Store";

import * as Navigation from "../../Navigation.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { TaxNote } from "./PriceList.ts";
import { listLookOf, ShowFront, ShowSection } from "./Queries.ts";
import { Sections } from "./Sections.ts";
import { Compared } from "./Shelf.ts";

const told = ({ headline, searchTexts }: StoreGroup) => searchTexts.description ?? headline.text;

export const ProductGroup = Html.component({
  name: "ProductGroup",
  props: Schema.Struct({ route: CustomerRoute.subset(["ProductGroup"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    front: { query: ShowFront, args: ({ reads }) => ({ query: listLookOf(reads.visit.reading) }) },
    section: {
      query: ShowSection,
      args: ({ props, reads }) => ({
        params: { slug: props.route.params.group },
        query: listLookOf(reads.visit.reading),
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
      const { params, search } = h.props.route;
      const { cycle: names } = words.messages.vocabulary;
      const groups = Option.match(AsyncResult.value(h.queries.front), {
        onNone: () => [],
        onSome: (front) => front.groups,
      });
      return LoadedPage(h, words, h.queries.section, ({ currency, extras, group, taxes }) => {
        const offered = Array.flatMap(group.products, ({ offers }) => Array.map(offers, Struct.get("cycle")));
        const cycles = Array.filter(Recurring.literals, (cycle) => Array.contains(offered, cycle));
        const cycle = search.cycle ?? cycles[0];
        return Page(h, {
          props: {
            title: group.name.text,
            headTitle: group.searchTexts.title ?? group.name.text,
            ...(told(group) === "" ? {} : { description: told(group) }),
          },
          view: (page) =>
            h.section.class("stack stack-l").children(
              h.div.class("stack").children(
                Path(h, words, [
                  { label: Navigation.nameOf(texts, visit.session, "Store"), href: CustomerRoute.Store.href() },
                ]),
                Head(h, {
                  title: page.title(h.h1.class("display").attr("lang", foreign(words, group.name))),
                  about:
                    group.headline.text !== "" &&
                    h.span.attr("lang", foreign(words, group.headline)).children(group.headline.text),
                  actions: [
                    cycles.length > 1 &&
                      Choices(
                        h,
                        store.billed,
                        Array.map(cycles, (one) => ({
                          label: names[one],
                          href: CustomerRoute.ProductGroup.href({ params, search: { cycle: one } }),
                          isCurrent: one === cycle,
                        })),
                      ),
                  ],
                }),
                Sections(h, words, store, groups, group.slug),
              ),
              Array.isReadonlyArrayEmpty(group.products)
                ? Empty(h, { text: store.nothing })
                : h.div
                    .class("stack")
                    .children(
                      Compared(h, words, store, { currency, cycle: search.cycle, extras, group }),
                      TaxNote(h, words, store, taxes),
                    ),
            ),
        });
      });
    },
  })
  .pipe(Component.provide([ShowFront.layer, ShowSection.layer]));
