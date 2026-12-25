/** All that is on sale, with what it costs whoever looks at it. */
import { Array, Option, Schema, String } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { ListPlaces } from "#components/Address";
import { Filter, FilterLasting, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Empty } from "#components/Show";
import { Words } from "#components/Words";
import { PricesListed } from "#domain/Store";
import { countries } from "#localization/Names";

import * as Navigation from "../../Navigation.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ExtraList, type Listed, listedIn, PriceList, TaxNote } from "./PriceList.ts";
import { listLookOf, ShowFront } from "./Queries.ts";
import { Sections } from "./Sections.ts";

const isNamed = ({ name }: Listed, wanted: string): boolean =>
  String.includes(String.toLowerCase(wanted))(String.toLowerCase(name.text));

export const Store = Html.component({
  name: "Store",
  props: Schema.Struct({ route: CustomerRoute.subset(["Store"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    front: { query: ShowFront, args: ({ reads }) => ({ query: listLookOf(reads.visit.reading) }) },
    // The account of a customer says where they are.
    places: { query: ListPlaces, args: ({ reads }) => (reads.visit.session === null ? {} : undefined) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { store } = texts;
      const { reading, session, site } = visit;
      const { common } = words.messages;
      const { name } = h.props.route.search;
      const [usual] = site.currencies;
      const places = Option.getOrNull(AsyncResult.value(h.queries.places));
      const country = reading.country ?? site.companyCountry;
      return Page(h, {
        props: { title: Navigation.nameOf(texts, session, "Store"), description: store.about(site.companyName) },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, { title: page.title(h.h1.class("display")) }),
            Loaded(h, words, h.queries.front, ({ currency, extras, groups, taxes }) => {
              const all = listedIn(groups);
              const found = Array.filter(all, (one) => name === undefined || isNamed(one, name));
              return h.div.class("stack stack-l").children(
                Sections(h, words, store, groups, null),
                Filter(
                  h,
                  FilterText({ name: "name", label: store.name, value: name }),
                  session === null &&
                    places !== null &&
                    country !== null &&
                    FilterLasting({
                      choice: "country",
                      label: common.country,
                      value: country,
                      options: countries(words.format, places.countries),
                    }),
                  session === null &&
                    usual !== undefined &&
                    site.currencies.length > 1 &&
                    FilterLasting({
                      choice: "currency",
                      label: store.currency,
                      value: currency.code,
                      options: Array.map(site.currencies, ({ code }) => ({ value: code, label: code })),
                    }),
                  Array.isReadonlyArrayNonEmpty(taxes.levels) &&
                    FilterLasting({
                      choice: "prices",
                      label: store.listed.label,
                      value: taxes.areIncluded ? "with_taxes" : "without_taxes",
                      options: Array.map(PricesListed.literals, (value) => ({ value, label: store.listed[value] })),
                    }),
                ),
                Array.isReadonlyArrayNonEmpty(found)
                  ? h.div
                      .class("stack")
                      .children(PriceList(h, words, texts, { currency, rows: found }), TaxNote(h, words, store, taxes))
                  : Empty(h, { text: store.nothing }),
                Array.isReadonlyArrayNonEmpty(extras) &&
                  name === undefined &&
                  ExtraList(h, words, texts, { currency, products: all, rows: extras }),
              );
            }),
          ),
      });
    },
  })
  .pipe(Component.provide(ShowFront.layer));
