/** The code of a promotion: the one that is in the cart, or the field for one. It can stand within the form of an order. */
import { Effect, Option, Result, Schema, String } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Button } from "#components/Button";
import { TextField } from "#components/Control";
import { explain, Failure } from "#components/Failure";
import { Settled } from "#components/Settled";
import { failed, idle, pending, Submission, Wrong } from "#components/Submission";
import { Words } from "#components/Words";
import * as Amount from "#domain/Amount";
import { Cart } from "#domain/Cart";
import { Refused } from "#domain/Errors";
import { PromotionCode } from "#domain/Promotions";
import { CartQuote, Look } from "#domain/Store";
import { refusalText } from "#localization/Refusals";

import { Basket, Change, changing } from "../../Basket.ts";
import { CustomerClient } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { lookOf } from "./Queries.ts";
import { cartOf } from "./Quoted.ts";

/** The server says whether a code is good for the cart, before it is kept. */
class TryCode extends Command.Service<TryCode>()("customer/TryCode", {
  args: { cart: Cart, code: PromotionCode, look: Look },
  error: Failure,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      CustomerClient,
      ({ store }) =>
        ({ cart, code, look }) =>
          store.quote({ query: look, payload: { ...cart, promotion: code } }).pipe(
            Effect.flatMap(({ promotion }) =>
              promotion === null || promotion.refusal === null ? Effect.void : new Refused(promotion.refusal),
            ),
            HttpApiClientError.wrap,
          ),
    ),
  );
}

const Message = UiSchema.TaggedEnum({
  Typed: { code: Schema.String },
  Tried: {},
  Good: { code: PromotionCode },
  Failed: { failure: Failure },
  Removed: {},
});

const readCode = Schema.decodeOption(PromotionCode);

export const Promotion = Html.component({
  name: "Promotion",
  /** What the cart costs, as far as that is known. */
  props: Schema.Struct({ quote: Schema.NullOr(CartQuote) }),
  model: Schema.Struct({ typed: Schema.String, submission: Submission }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit, basket: Basket },
})
  .make({
    init: () => ({ typed: "", submission: idle }),
    update: {
      Typed: (_, { code }) => ({ typed: code, submission: idle }),
      Tried: ($) => {
        const { submission, typed } = $.model;
        const { basket, visit } = $.reads;
        // Whoever presses the button without a code has none, which is no mistake.
        if (String.trim(typed) === "" || submission._tag === "Pending") return $.model;
        return Option.match(Option.all([readCode(typed), Result.getSuccess(cartOf(basket.contents))]), {
          onNone: () => ({ typed, submission: failed(new Refused({ rule: "promotion_not_valid" })) }),
          onSome: ([code, cart]) =>
            $.set({ typed, submission: pending }).run(
              TryCode.make({ cart, code, look: lookOf(visit.reading) }).pipe(
                Command.match({
                  onSuccess: () => Message.Good({ code }),
                  onFailure: (failure) => Message.Failed({ failure }),
                }),
              ),
            ),
        });
      },
      Good: ($, { code }) =>
        $.set({ typed: "", submission: idle }).send(Basket, changing(Change.PromotionChosen({ promotion: code }))),
      Failed: ($, { failure }) => ({ ...$.model, submission: failed(failure) }),
      Removed: ($) => $.send(Basket, changing(Change.PromotionChosen({ promotion: null }))),
    },
    view: (h, { submission, typed }) => {
      const { basket, texts, words } = h.reads;
      const { cart: own } = texts.store;
      const { quote } = h.props;
      const { promotion } = basket.contents;
      if (promotion !== null) {
        const priced = quote?.promotion?.code === promotion ? quote.promotion : null;
        return h.div.class("stack stack-s").children(
          h.div.class("row row-code").children(
            Settled(h, words, {
              name: "promotion",
              label: own.code,
              value: promotion,
              unit:
                quote === null || priced === null || priced.refusal !== null
                  ? ""
                  : words.format.money({ amount: Amount.negate(priced.off), currency: quote.currency }),
            }),
            Button(h, { label: words.messages.common.takeOut, onPress: Message.Removed() }).attr(
              "aria-label",
              own.remove(own.codeUsed(promotion)),
            ),
          ),
          priced !== null && priced.refusal !== null && Wrong(h, refusalText(priced.refusal, words.messages)),
        );
      }
      return h.div
        .class("row row-code")
        .on("keydown", ({ composing, key }) => (key === "Enter" && !composing ? Message.Tried() : undefined), {
          preventDefault: true,
        })
        .children(
          TextField(h, words, {
            id: h.id("code"),
            name: "promotion",
            label: own.code,
            isRequired: false,
            value: typed,
            problem: submission._tag === "Failed" ? explain(submission.failure, words) : undefined,
            onUpdate: (code) => Message.Typed({ code }),
          }),
          Button(h, { label: own.apply, isBusy: submission._tag === "Pending", onPress: Message.Tried() }),
        );
    },
  })
  .pipe(Component.provide(TryCode.layer));
