/** What is in the cart, line by line, with what all of it comes to and the way on. */
import { Array, Match, Option, Result, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Button, IconButton, LinkButton } from "#components/Button";
import { explain } from "#components/Failure";
import { Arriving } from "#components/Loaded";
import { Wrong } from "#components/Submission";
import { Rows } from "#components/Table";
import { Words } from "#components/Words";
import * as Amount from "#domain/Amount";
import type { CartQuote } from "#domain/Store";

import { Basket, changing } from "../../Basket.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Empty } from "./Empty.ts";
import { type Line, linesIn, Removal } from "./Lines.ts";
import { Changes, Due } from "./OrderSum.ts";
import { inquiryOf, PriceBasket } from "./Priced.ts";
import { Promotion } from "./Promotion.ts";
import { cartOf, Entry } from "./Quoted.ts";

const Message = UiSchema.TaggedEnum({ Removed: { removal: Removal }, TookBack: { removal: Removal }, Left: {} });

const Events = UiSchema.TaggedEnum({ Closed: {} });

export const CartContents = Html.component({
  name: "CartContents",
  /** What was taken out last, which can be put back. */
  model: Schema.Struct({ removed: Schema.NullOr(Removal) }),
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts, visit: Visit, basket: Basket },
  queries: {
    priced: { query: PriceBasket, args: ({ reads: { basket, visit } }) => inquiryOf(visit, basket.contents) },
  },
})
  .make({
    init: () => ({ removed: null }),
    update: {
      Removed: ($, { removal }) => $.set({ removed: removal }).send(Basket, changing(removal.out)),
      TookBack: ($, { removal }) => $.set({ removed: null }).send(Basket, changing(removal.back)),
      Left: ($) => $.emit(Events.Closed()),
    },
    view: (h, { removed }) => {
      const { basket, texts, words } = h.reads;
      const { store } = texts;
      const { bill, cart: own } = store;
      const { format, messages } = words;
      const { common, document } = messages;
      const { contents, isRead } = basket;
      const { priced } = h.queries;

      const back =
        removed !== null &&
        h.div
          .key("back")
          .class("toast")
          .attr("role", "status")
          .children(
            h.p(own.removed(removed.name)),
            h.button
              .class("toast-action")
              .attr("type", "button")
              .on("click", Message.TookBack({ removal: removed }))
              .children(common.undo),
          );

      const sums = (quote: CartQuote) => {
        const amounts = Array.flatMap([...quote.products, ...quote.domains], ({ lines }) =>
          Array.map(lines, ({ amount }) => amount),
        );
        return h.ul
          .class("brief")
          .children(
            Entry(
              h,
              "subtotal",
              bill.subtotal,
              format.money({ amount: Amount.sumAll(amounts), currency: quote.currency }),
            ),
            ...Changes(h, words, store, quote),
          );
      };

      const full = (lines: Array.NonEmptyReadonlyArray<Line>) => {
        const quote = Option.getOrNull(Option.map(AsyncResult.value(priced), (known) => known.quote));
        const problem = Result.match(cartOf(contents), {
          onFailure: (found) => Match.valueTags(found, common.problem(format)),
          onSuccess: () =>
            Option.getOrNull(Option.map(AsyncResult.error(priced), (failure) => explain(failure, words))),
        });
        return h.div.class("stack stack-l").children(
          h.div.class("cart-lines").children(
            Rows(h, words, {
              rows: lines,
              key: ({ key }) => key,
              isNarrow: true,
              columns: [
                {
                  name: store.year.item,
                  cell: ({ lang, name, refusal }) =>
                    h.div.children(
                      (refusal === null ? h.span : h.del).attr("lang", lang).children(name),
                      refusal !== null && h.div.class("small").children(refusal),
                    ),
                },
                { name: store.billed, cell: ({ cycle }) => cycle, isShort: true },
                { name: document.amount, cell: ({ amount }) => amount ?? "–", isNumber: true, isBeside: true },
                {
                  name: null,
                  cell: ({ removal }) =>
                    removal !== null &&
                    IconButton(h, {
                      icon: "delete",
                      label: own.remove(removal.name),
                      isBare: true,
                      onPress: Message.Removed({ removal }),
                    }),
                  isShort: true,
                },
              ],
            }),
          ),
          Promotion(h, { props: { quote } }),
          h.div.class("stack").children(quote !== null && sums(quote), Due(h, words, store, quote, priced.waiting)),
          problem !== null && Wrong(h, problem),
          back,
          h.div.class("finish").children(
            LinkButton(h, {
              label:
                quote === null
                  ? own.checkOut
                  : own.checkOutFor(format.money({ amount: quote.total, currency: quote.currency })),
              look: "main",
              href: CustomerRoute.Checkout.href(),
            }),
            Button(h, { label: common.cancel, onPress: Message.Left() }),
          ),
        );
      };

      if (!isRead) return Arriving(h, words);
      const lines = linesIn(words, store, contents, Option.getOrNull(AsyncResult.value(priced)));
      return Array.isReadonlyArrayNonEmpty(lines)
        ? full(lines)
        : h.div.class("stack stack-l").children(Empty(h, store), back);
    },
  })
  .pipe(Component.provide(PriceBasket.layer));
