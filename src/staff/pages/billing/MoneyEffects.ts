/** What comes of money that staff note, or put right, above the button that does it. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import type { Effect } from "#components/Effects";
import type { Failure } from "#components/Failure";
import { Words } from "#components/Words";
import { Consequence, type Consequences as Found } from "#domain/Consequences";
import { InvoiceId, TransactionId } from "#domain/Ids";
import { ReceivedPayment, TransactionCorrection } from "#domain/Payments";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { queries } from "../../Client.ts";
import { Consequences } from "../../Consequences.ts";
import { Texts } from "../../Texts.ts";

class ForeseePayment extends UiHttpApi.QueryService<ForeseePayment>()("staff/ForeseePayment", {
  ...queries,
  group: "staffBilling",
  endpoint: "foreseePayment",
}) {}
class ForeseeCorrection extends UiHttpApi.QueryService<ForeseeCorrection>()("staff/ForeseeCorrection", {
  ...queries,
  group: "staffBilling",
  endpoint: "foreseeCorrection",
}) {}

/** What is asked is the same whatever the note says, and the mail is told by the form, which knows to whom it goes. */
const quiet = { note: "", notify: false };

const isOfInvoices = Consequence.isAnyOf(["Settled", "Owed"]);

/** What becomes of the invoices comes first, as that is what the money is for. */
const inOrder = (result: AsyncResult.AsyncResult<Found, Failure>) =>
  AsyncResult.map(result, (found): Found => [
    ...Array.filter(found, isOfInvoices),
    ...Array.filter(found, (each) => !isOfInvoices(each)),
  ]);

const mailTo = (texts: StaffTexts, message: "PaymentRecorded" | "PayoutRecorded", email: string): Effect => ({
  icon: "mail",
  name: texts.templates.title[message],
  end: email,
});

/** What a form holds that is not filled in yet has no effects, and nothing is asked of it. */
const read = <A, I>(schema: Schema.Codec<A, I>) => {
  const decode = Schema.decodeUnknownOption(schema);
  return (value: unknown) => Option.getOrNull(decode(value));
};
export const readPayment = read(ReceivedPayment);
export const readCorrection = read(TransactionCorrection);

export const PaymentEffects = Html.component({
  name: "PaymentEffects",
  props: Schema.Struct({ id: InvoiceId, payment: Schema.NullOr(ReceivedPayment), email: Schema.String }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    found: {
      query: ForeseePayment,
      args: ({ props: { id, payment } }) =>
        payment === null
          ? undefined
          : {
              params: { id },
              // The form itself says that the number is missing.
              payload: { ...payment, ...quiet, reference: payment.reference || "–" },
            },
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { email, payment } = h.props;
      const isTold = payment?.notify === true;
      return h.div.children(
        Consequences(
          h,
          words,
          texts,
          inOrder(h.queries.found),
          isTold ? [mailTo(texts, "PaymentRecorded", email)] : [],
        ),
      );
    },
  })
  .pipe(Component.provide(ForeseePayment.layer));

export const CorrectionEffects = Html.component({
  name: "CorrectionEffects",
  props: Schema.Struct({
    id: TransactionId,
    isPayout: Schema.Boolean,
    correction: Schema.NullOr(TransactionCorrection),
    email: Schema.String,
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    found: {
      query: ForeseeCorrection,
      args: ({ props: { correction, id } }) =>
        correction === null ? undefined : { params: { id }, payload: { ...correction, ...quiet } },
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { correction, email, isPayout } = h.props;
      const isTold = correction?.notify === true;
      return h.div.children(
        Consequences(
          h,
          words,
          texts,
          inOrder(h.queries.found),
          isTold ? [mailTo(texts, isPayout ? "PayoutRecorded" : "PaymentRecorded", email)] : [],
        ),
      );
    },
  })
  .pipe(Component.provide(ForeseeCorrection.layer));
