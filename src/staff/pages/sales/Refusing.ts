/** How staff refuse orders: why, what becomes of what was paid, what the customers read, and what all of that brings with it. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import type * as Fields from "#components/Fields";
import { Words } from "#components/Words";
import { Consequence } from "#domain/Consequences";
import { OrderId } from "#domain/Ids";
import { Refusal } from "#domain/Orders";
import { RefusalReason } from "#domain/Vocabulary";

import { queries } from "../../Client.ts";
import { Consequences } from "../../Consequences.ts";
import { Texts } from "../../Texts.ts";
import { mailTo } from "./EndingService.ts";

class ForeseeRefusal extends UiHttpApi.QueryService<ForeseeRefusal>()("staff/ForeseeRefusal", {
  ...queries,
  group: "staffOrders",
  endpoint: "foreseeRefusal",
}) {}

/** What the form holds, once it is complete. */
export const refusalIn = Schema.decodeUnknownOption(Refusal);

/** What refusing some orders brings with it. */
export const RefusalEffects = Html.component({
  name: "RefusalEffects",
  props: Schema.Struct({
    orders: Schema.NonEmptyArray(OrderId),
    refusal: Refusal,
    /** Where mails about the order go, if it is one. Of several, only how many mails go out is said. */
    email: Schema.optionalKey(Schema.NullOr(Schema.String)),
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    found: {
      query: ForeseeRefusal,
      // The words change nothing about it, so that nothing is asked while they are written.
      args: ({ props: { orders, refusal } }) => ({ payload: { orders, ...refusal, message: "" } }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { email } = h.props;
      const { found } = h.queries;
      if (email === undefined) return h.div.children(Consequences(h, words, texts, found));
      const isTold = Option.exists(AsyncResult.value(found), Array.some(Consequence.guards.Mails));
      const others = AsyncResult.map(
        found,
        Array.filter((each) => !Consequence.guards.Mails(each)),
      );
      return h.div.children(
        Consequences(
          h,
          words,
          texts,
          others,
          isTold && email !== null ? [mailTo(words, texts.frame.consequences.mails, [email])] : [],
        ),
      );
    },
  })
  .pipe(Component.provide(ForeseeRefusal.layer));

type Asked = typeof Refusal.Encoded;

/** What was paid for the orders, as the form asks about it. */
interface Paid {
  readonly label: string;
  readonly hint: string | undefined;
  /** What it is called to pay it back through the payment provider, if that can do so. */
  readonly provider: string | null;
}

/** The fields that one order and several have in common. */
export const refusalFields = <M>(
  whole: Asked,
  fields: Fields.Fields<M, Asked>,
  words: Component.Shared.Value<typeof Words>,
  texts: Component.Shared.Value<typeof Texts>,
  paid: Paid | null,
) => {
  const { order: own } = texts.sales;
  const reason = fields.cell("reason");
  return [
    fields.select(
      {
        ...reason,
        // Whoever deceives is told nothing, unless staff decide otherwise.
        set: (next) => ({ ...whole, reason: next, isMailed: next !== "fraud" }),
      },
      {
        label: own.reason,
        options: Array.map(RefusalReason.literals, (value) => ({
          value,
          label: words.messages.vocabulary.refusalReason[value],
        })),
      },
    ),
    paid !== null &&
      fields.radios(fields.cell("money"), {
        label: paid.label,
        hint: paid.hint,
        options: [
          ...(paid.provider === null ? [] : [{ value: "provider" as const, label: paid.provider }]),
          { value: "credit" as const, label: own.money.credit },
          { value: "keep" as const, label: own.money.keep },
        ],
      }),
    fields.area(fields.cell("message"), { label: own.message }),
    fields.checkbox(fields.cell("isMailed"), { label: texts.billing.refunding.notify }),
  ] as const;
};

/** What the form begins with. What was paid goes back where it came from, or as near as can be. */
export const firstRefusal = (paid: Paid | null): Asked => ({
  reason: "unavailable",
  money: paid === null ? "keep" : paid.provider === null ? "credit" : "provider",
  message: "",
  isMailed: true,
  endsRunning: false,
});
