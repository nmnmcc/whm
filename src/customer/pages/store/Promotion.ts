/** The code of a promotion: the one that is in the cart, or the field for one. */
import { Option, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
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
  input: Schema.Struct({ code: PromotionCode }),
  command: TryCode,
  args: ({ code }, { cart, look }) => ({ query: look, payload: { ...cart, promotion: code } }),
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
          props: { success: null, subject: { cart, look }, initial: { code: "" } },
          onEmit: { Sent: ({ result }) => Message.Chosen({ promotion: result.promotion }) },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              fields.text(fields.cell("code"), { label: own.code, isExpected: true }),
              fields.submit(own.apply),
            );
          },
        });
      }
      return h.div.class("stack").children(
        h.p.class("row").children(
          h.span(own.codeUsed(cart.promotion)),
          h.button
            .class("button button-plain")
            .attr("type", "button")
            .on("click", Message.Chosen({ promotion: null }))
            .children(words.messages.common.remove),
        ),
        Option.match(refusal, {
          onNone: () => null,
          onSome: (text) => h.p.class("notice notice-bad").attr("role", "alert").children(text),
        }),
      );
    },
  })
  .pipe(Component.provide(TryCode.layer));
