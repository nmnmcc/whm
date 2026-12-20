/** One part of what a registrar does for a domain, on a page of its own. */
import { Schema } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { Contacts } from "#components/domain/Contacts";
import { Forwards } from "#components/domain/Forwards";
import { Hosts } from "#components/domain/Hosts";
import { Records } from "#components/domain/Records";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";

import { CustomerRoute } from "../../routes.ts";
import { GetDomain } from "./GetDomain.ts";

export const DomainPart = Html.component({
  name: "DomainPart",
  props: Schema.Struct({ route: CustomerRoute.subset(["DomainPart"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words },
  queries: { domain: { query: GetDomain, args: ({ props }) => ({ params: { id: props.route.params.id } }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { words } = h.reads;
      const { part } = h.props.route.params;
      return LoadedPage(h, words, h.queries.domain, ({ id, name }) => {
        const host = words.format.host(name);
        return Page(h, {
          props: { title: words.messages.registry.title[part](host), isPrivate: true },
          view: (page) =>
            h.section.class("stack stack-l").children(
              page.title(h.h1),
              h.p(
                h.a
                  .attr("href", CustomerRoute.Domain.href({ params: { id } }))
                  .children(words.messages.registry.back(host)),
              ),
              {
                contacts: () => Contacts(h, { key: part, props: { id } }),
                records: () => Records(h, { key: part, props: { id, name } }),
                forwards: () => Forwards(h, { key: part, props: { id, name } }),
                hosts: () => Hosts(h, { key: part, props: { id, name } }),
              }[part](),
            ),
        });
      });
    },
  })
  .pipe(Component.provide(GetDomain.layer));
