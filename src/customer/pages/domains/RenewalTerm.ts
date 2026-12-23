/** For how long a domain in the cart is renewed. */
import { Array, Number, Option, pipe, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Choice } from "#components/Choice";
import { Words } from "#components/Words";
import { mayAccess } from "#domain/Access";

import { Basket, Change, changing, Renewal } from "../../Basket.ts";
import { queries } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class GetTerms extends UiHttpApi.QueryService<GetTerms>()("customer/GetTerms", {
  ...queries,
  group: "domains",
  endpoint: "renewals",
}) {}

const Message = UiSchema.TaggedEnum({ Chosen: { years: Schema.Int } });

export const RenewalTerm = Html.component({
  name: "RenewalTerm",
  props: Schema.Struct({ renewal: Renewal }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    terms: {
      query: GetTerms,
      args: ({ props: { renewal }, reads: { visit } }) =>
        visit.session !== null && mayAccess(visit.session, "orders") ? { query: { id: renewal.domainId } } : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: {
      Chosen: ($, { years }) =>
        $.send(Basket, changing(Change.Added({ items: [], domains: [], renewals: [{ ...$.props.renewal, years }] }))),
    },
    view: (h) => {
      const { texts, words } = h.reads;
      const { format } = words;
      const offers = pipe(
        AsyncResult.value(h.queries.terms),
        Option.flatMap(({ entries }) => Array.head(entries)),
        Option.match({ onNone: () => [], onSome: ({ offers: all }) => all }),
      );
      // Where there is only one, there is nothing to choose.
      if (offers.length < 2) return h.div.attr("hidden", "");
      return h.div.class("form").children(
        Choice(h, {
          props: {
            label: texts.domains.renewals.term,
            options: Array.map(offers, ({ price, years }) => ({
              value: `${years}`,
              label: texts.store.domain.term(format.money(price), format.count(years)),
            })),
            value: `${h.props.renewal.years}`,
          },
          onEmit: {
            Picked: ({ value }) =>
              Option.getOrUndefined(Option.map(Number.parse(value), (years) => Message.Chosen({ years }))),
            Typed: () => undefined,
          },
        }),
      );
    },
  })
  .pipe(Component.provide(GetTerms.layer));
