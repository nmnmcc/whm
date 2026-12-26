/** The payment that is in the books already under the number that somebody types, so that nobody notes it twice. */
import { Array, Option, Schema, String } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Words } from "#components/Words";
import { TransactionId } from "#domain/Ids";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class FindPayments extends UiHttpApi.QueryService<FindPayments>()("staff/FindPayments", {
  ...queries,
  group: "staffBilling",
  endpoint: "transactions",
}) {}

export const KnownPayment = Html.component({
  name: "KnownPayment",
  props: Schema.Struct({
    gateway: Schema.String,
    reference: Schema.String,
    /** The one that is put right, which may keep its number. */
    itself: Schema.NullOr(TransactionId),
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    found: {
      query: FindPayments,
      args: ({ props }) => {
        const gateway = String.trim(props.gateway);
        const reference = String.trim(props.reference);
        return gateway === "" || reference === "" ? undefined : { query: { gateway, reference } };
      },
      debounce: "250 millis",
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { format, messages } = words;
      const { document, vocabulary } = messages;
      const entries = Option.match(AsyncResult.value(h.queries.found), {
        onNone: () => [],
        onSome: (page) => page.entries,
      });
      const known = Array.findFirst(
        entries,
        // What was taken out of the books can be noted again under its name.
        ({ id, isStruck, kind }) => !isStruck && kind !== "strike" && id !== h.props.itself,
      );
      return h.div
        .attr("role", "status")
        .children(
          Option.isSome(known) && h.p.class("field-problem").children(texts.billing.money.known),
          Option.isSome(known) &&
            h.ul
              .class("brief")
              .children(
                h.li.children(
                  h.div.children(
                    h.a
                      .attr("href", StaffRoute.Transaction.href({ params: { id: known.value.id } }))
                      .children(document.numbered(vocabulary.transactionKind[known.value.kind], known.value.reference)),
                    h.div
                      .class("row faint small")
                      .children(h.span(known.value.customer.name), h.span(format.day(known.value.paidOn))),
                  ),
                  h.span.class("number").children(format.money(known.value.amount)),
                ),
              ),
        );
    },
  })
  .pipe(Component.provide(FindPayments.layer));
