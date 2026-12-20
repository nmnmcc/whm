/** What the customer who asks has here. Not everyone who answers tickets sees it. */
import { Array, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { DomainBadge, ServiceBadge } from "#components/Status";
import { Words } from "#components/Words";
import { CustomerId } from "#domain/Ids";

import { DomainLink, ServiceLink } from "../../Links.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListCustomerDomains, ListCustomerServices } from "../customers/Records.ts";

export const Holdings = Html.component({
  name: "Holdings",
  props: Schema.Struct({ customerId: CustomerId }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    services: {
      query: ListCustomerServices,
      args: ({ props: { customerId }, reads: { visit } }) =>
        visit.may("services") ? { query: { customerId } } : undefined,
    },
    domains: {
      query: ListCustomerDomains,
      args: ({ props: { customerId }, reads: { visit } }) =>
        visit.may("services") ? { query: { customerId } } : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { domains, services } = h.queries;
      if (!visit.may("services")) return h.div();
      return h.section.class("card stack").children(
        h.h2(texts.support.ticket.holdings),
        Loaded(h, words, AsyncResult.all({ domains, services }), (has) =>
          Array.isReadonlyArrayEmpty([...has.services.entries, ...has.domains.entries])
            ? h.p.class("faint").children(words.messages.common.nothing)
            : h.ul
                .class("brief")
                .children(
                  ...Array.map(has.services.entries, (service) =>
                    h.li
                      .key(service.id)
                      .children(ServiceLink(h, words, visit, service), ServiceBadge(h, words, service.status)),
                  ),
                  ...Array.map(has.domains.entries, (domain) =>
                    h.li
                      .key(domain.id)
                      .children(DomainLink(h, words, visit, domain), DomainBadge(h, words, domain.status)),
                  ),
                ),
        ),
      );
    },
  })
  .pipe(Component.provide([ListCustomerServices.layer, ListCustomerDomains.layer]));
