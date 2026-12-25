/** A domain in the cart that nobody can have here any more, and other names that can take its place. */
import { Array, Option, Schema, String } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Button } from "#components/Button";
import { SearchInput } from "#components/Control";
import { Loaded } from "#components/Loaded";
import { Status } from "#components/Show";
import { Words } from "#components/Words";
import { WantedDomain } from "#domain/DomainIdeas";
import { HostName } from "#domain/Text";

import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { canOrder, Finds } from "./Domains.ts";
import { FindDomains, lookOf } from "./Queries.ts";

const Message = UiSchema.TaggedEnum({
  Typed: { wanted: Schema.String },
  Chosen: { name: HostName },
  Removed: {},
});
const Events = UiSchema.TaggedEnum({ Chosen: { name: HostName }, Removed: {} });

const readWanted = Schema.decodeOption(WantedDomain);

export const Replacement = Html.component({
  name: "Replacement",
  props: Schema.Struct({ name: HostName, reason: Schema.String }),
  model: Schema.Struct({ wanted: Schema.String }),
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    found: {
      query: FindDomains,
      args: ({ model: { wanted }, reads: { visit } }) =>
        Option.getOrUndefined(
          Option.map(readWanted(wanted), (name) => ({ query: { ...lookOf(visit.reading), wanted: name } })),
        ),
      debounce: "500 millis",
    },
  },
})
  .make({
    // The same name with another ending is what most would take in its place.
    init: ({ props: { name } }) => ({ wanted: Array.headNonEmpty(String.split(".")(name)) }),
    update: {
      Typed: (_, { wanted }) => ({ wanted }),
      Chosen: ($, { name }) => $.emit(Events.Chosen({ name })),
      Removed: ($) => $.emit(Events.Removed()),
    },
    view: (h, { wanted }) => {
      const { texts, words } = h.reads;
      const { name, reason } = h.props;
      const { cart, checkout, domain } = texts.store;
      const host = words.format.host(name);
      return h.div.class("order-wrong stack").children(
        h.div.class("row-apart").children(h.b(h.del(host)), Status(h, "bad", reason)),
        h.div
          // What was typed is looked for by itself, and Enter would place the order.
          .on("keydown", ({ key }) => (key === "Enter" ? Message.Typed({ wanted }) : undefined), {
            preventDefault: true,
          })
          .children(
            SearchInput(h, {
              name: "replacement",
              label: domain.wanted,
              value: wanted,
              onUpdate: (typed) => Message.Typed({ wanted: typed }),
            }),
          ),
        (AsyncResult.isSuccess(h.queries.found) || h.queries.found.waiting || AsyncResult.isFailure(h.queries.found)) &&
          Loaded(h, words, h.queries.found, (found) =>
            Finds(h, words, texts.store, found, {
              isBrief: true,
              action: (one) =>
                canOrder(one) &&
                one.name !== name &&
                Button(h, { label: checkout.replace, onPress: Message.Chosen({ name: one.name }) }).attr(
                  "aria-label",
                  checkout.replaceBy(words.format.host(one.name)),
                ),
            }),
          ),
        h.div(
          Button(h, { label: words.messages.common.takeOut, onPress: Message.Removed() }).attr(
            "aria-label",
            cart.remove(host),
          ),
        ),
      );
    },
  })
  .pipe(Component.provide(FindDomains.layer));
