/** Takes money out of the books that never moved, or that whoever paid took back. */
import { Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Words } from "#components/Words";
import { TransactionId } from "#domain/Ids";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";

class StrikeTransaction extends UiHttpApi.CommandService<StrikeTransaction>()("staff/StrikeTransaction", {
  ...commands,
  group: "staffBilling",
  endpoint: "strikePayment",
}) {}

const StrikeButton = Action.make("StrikeButton", TransactionId, {
  command: StrikeTransaction,
  needs: "billing.refunds",
  args: (id) => ({ params: { id } }),
});

const Struck = { Struck: {} };
const Message = UiSchema.TaggedEnum(Struck);
const Events = UiSchema.TaggedEnum(Struck);

export const StrikePayment = Html.component({
  name: "StrikePayment",
  props: Schema.Struct({ id: TransactionId, reference: Schema.String }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: { Struck: ($) => $.emit(Events.Struck()) },
    view: (h) => {
      const { money, refunding } = h.reads.texts.billing;
      const { id, reference } = h.props;
      return StrikeButton(h, {
        props: {
          subject: id,
          label: refunding.strike,
          look: "text",
          doubt: { question: money.strikeQuestion(reference), consequence: money.strikeConsequence },
        },
        onEmit: { Done: () => Message.Struck() },
      });
    },
  })
  .pipe(Component.provide(StrikeTransaction.layer));
