/** The code of a promotion: the one that is in the cart, or the field for one. */
import { Option, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Button } from "#components/Button";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Wrong } from "#components/Submission";
import { Words } from "#components/Words";
import { Cart } from "#domain/Cart";
import { PromotionCode } from "#domain/Promotions";
import { Look } from "#domain/Store";

import { Basket, Change, changing } from "../../Basket.ts";
import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";

/** The server says whether a code is good for the cart, before it is kept. */
class TryCode extends UiHttpApi.CommandService<TryCode>()("customer/TryCode", {
  ...commands,
  group: "store",
  endpoint: "quote",
  invalidates: () => [],
}) {}

const CodeForm = Form.about("CodeForm", Schema.Struct({ cart: Cart, look: Look }), {
  // Whoever sends it without a code has none, which is no mistake.
  input: Schema.Struct({ code: Schema.NullOr(PromotionCode) }),
  command: TryCode,
  args: ({ code }, { cart, look }) => ({ query: look, payload: { ...cart, promotion: code } }),
  isFleeting: true,
});

const Message = UiSchema.TaggedEnum({ Chosen: { promotion: Schema.NullOr(PromotionCode) } });

export const Promotion = Html.component({
  name: "Promotion",
  props: Schema.Struct({
    cart: Cart,
    look: Look,
    /** Why the code that is in the cart does not count. */
    refusal: Schema.Option(Schema.String),
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: { Chosen: ($, { promotion }) => $.send(Basket, changing(Change.PromotionChosen({ promotion }))) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { cart: own } = texts.store;
      const { cart, look, refusal } = h.props;
      if (cart.promotion === null) {
        return CodeForm(h, {
          props: { success: null, subject: { cart, look }, initial: { code: null } },
          onEmit: { Sent: ({ result }) => Message.Chosen({ promotion: result.promotion?.code ?? null }) },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              fields.optionalText(fields.cell("code"), { label: own.code }),
              fields.submit(own.apply, "side"),
            );
          },
        });
      }
      return h.div.class("stack").children(
        h.div.class("row").children(
          h.span(own.codeUsed(cart.promotion)),
          Button(h, {
            label: words.messages.common.takeOut,
            look: "text",
            onPress: Message.Chosen({ promotion: null }),
          }).attr("aria-label", own.remove(own.codeUsed(cart.promotion))),
        ),
        Option.match(refusal, { onNone: () => null, onSome: (text) => Wrong(h, text) }),
      );
    },
  })
  .pipe(Component.provide(TryCode.layer));
