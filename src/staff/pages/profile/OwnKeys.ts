/** The keys with which programs of an administrator use the API. */
import { Schema } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { Heading } from "#components/Editing";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";
import { openapiPath } from "#domain/api/StaffSide";
import { addressIn } from "#domain/Site";

import { KeyList } from "../../Keys.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListOwnKeys } from "./Keys.ts";

export const OwnKeys = Html.component({
  name: "OwnKeys",
  props: Schema.Struct({ route: StaffRoute.subset(["OwnKeys"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { keys: { query: ListOwnKeys, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { profile, titles } = texts;
      const { keys: own } = profile;
      return Page(h, {
        props: { title: titles.OwnKeys },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), { label: own.add, href: StaffRoute.NewKey.href() }),
            h.p(h.a.attrs({ href: addressIn(visit.site, openapiPath), rel: "external" }).children(own.manual)),
            Loaded(h, words, h.queries.keys, (keys) =>
              KeyList(h, words, texts, keys, {
                label: titles.OwnKeys,
                hasOwners: false,
                filter: h.props.route.search.state,
                hrefOf: (id) => StaffRoute.OwnKey.href({ params: { id } }),
                listed: (state) => StaffRoute.OwnKeys.href({ search: state === undefined ? {} : { state } }),
              }),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ListOwnKeys.layer));
