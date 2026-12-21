/** What the registry says of a name: whether somebody has it, since when and until when. */
import { Schema } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Whois as Record } from "#components/Whois";
import { Words } from "#components/Words";

import { CustomerRoute } from "../../routes.ts";
import { LookUpDomain } from "./Queries.ts";

export const Whois = Html.component({
  name: "Whois",
  props: Schema.Struct({ route: CustomerRoute.subset(["Whois"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words },
  queries: { record: { query: LookUpDomain, args: ({ props }) => ({ params: props.route.params }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { words } = h.reads;
      const { name } = h.props.route.params;
      const { common, registry } = words.messages;
      return Page(h, {
        props: { title: registry.whois.title(words.format.host(name)) },
        view: (page) =>
          h.section
            .class("stack")
            .children(
              page.title(h.h1),
              h.div
                .attr("aria-live", "polite")
                .children(Loaded(h, words, h.queries.record, (record) => Record(h, words, record))),
              h.a.attr("href", CustomerRoute.DomainSearch.href({ search: { name } })).children(common.back),
            ),
      });
    },
  })
  .pipe(Component.provide(LookUpDomain.layer));
