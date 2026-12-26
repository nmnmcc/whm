/**
 * Puts right what the books say of some money: all of it if staff have noted it, and the note alone if a payment provider
 * told of it. What never moved is taken out of the books here.
 */
import { Array, Option, pipe, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Words } from "#components/Words";
import * as Amount from "#domain/Amount";
import { TransactionId } from "#domain/Ids";
import type { StaffInvoiceEntry } from "#domain/Invoices";
import { TransactionCorrection, TransactionEdit, TransactionView } from "#domain/Payments";

import { commands, queries } from "../../Client.ts";
import { ChosenCustomer, customerQueries } from "../../CustomerField.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { CorrectionEffects, readCorrection } from "./MoneyEffects.ts";
import { MoneyFields } from "./MoneyFields.ts";

const group = "staffBilling";

class ListPurposes extends UiHttpApi.QueryService<ListPurposes>()("staff/ListPurposes", {
  ...queries,
  group,
  endpoint: "invoices",
}) {}
class EditTransaction extends UiHttpApi.CommandService<EditTransaction>()("staff/EditTransaction", {
  ...commands,
  group,
  endpoint: "editTransaction",
}) {}
class CorrectTransaction extends UiHttpApi.CommandService<CorrectTransaction>()("staff/CorrectTransaction", {
  ...commands,
  group,
  endpoint: "correctTransaction",
}) {}
class StrikeTransaction extends UiHttpApi.CommandService<StrikeTransaction>()("staff/StrikeTransaction", {
  ...commands,
  group,
  endpoint: "strikePayment",
}) {}

const EditForm = Form.about("TransactionEditForm", TransactionId, {
  input: TransactionEdit,
  command: EditTransaction,
  args: (payload, id) => ({ params: { id }, payload }),
});
const CorrectForm = Form.about("TransactionCorrectForm", TransactionId, {
  input: TransactionCorrection,
  command: CorrectTransaction,
  needs: "billing.refunds",
  args: (payload, id) => ({ params: { id }, payload }),
});
const StrikeButton = Action.make("StrikeButton", TransactionId, {
  command: StrikeTransaction,
  needs: "billing.refunds",
  args: (id) => ({ params: { id } }),
});

type Correction = typeof TransactionCorrection.Encoded;

/** What the money is for besides one invoice. */
const others = { credit: "credit", noted: "noted", several: "several" } as const;

const purposeOf = ({ asCredit, invoices }: Pick<Correction, "asCredit" | "invoices">): string =>
  invoices.length > 1 ? others.several : (invoices[0] ?? (asCredit ? others.credit : others.noted));

const Saved = { Saved: { id: TransactionId } };
const Message = UiSchema.TaggedEnum(Saved);
const Events = UiSchema.TaggedEnum(Saved);

export const TransactionForm = Html.component({
  name: "TransactionForm",
  props: Schema.Struct({ transaction: TransactionView }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    payable: {
      query: ListPurposes,
      args: ({ props: { transaction } }) =>
        transaction.kind === "payment" && transaction.isCorrectable
          ? {
              query: {
                customerId: transaction.customer.id,
                status: "unpaid" as const,
                order: { by: "dueOn" as const, isDescending: false },
              },
            }
          : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: { Saved: ($, { id }) => $.emit(Events.Saved({ id })) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { common } = messages;
      const { bank, invoice, money: own } = texts.billing;
      const { transaction } = h.props;
      const { amount, credit, customer, fee, gateway, id, invoices, kind, note, paidOn, reference } = transaction;
      const { currency } = amount;
      const isPayout = kind === "payout";
      const back = StaffRoute.Transaction.href({ params: { id } });
      const about = { texts, words };
      const labelOf = (number: string | null) => (number === null ? invoice.draftTitle : invoice.title(number));
      const noted = { paidOn, gateway, reference, fee: fee.amount, note };

      const striking = () =>
        StrikeButton(h, {
          key: "strike",
          props: {
            subject: id,
            label: texts.billing.refunding.strike,
            look: "text",
            doubt: { question: own.strikeQuestion(reference), consequence: own.strikeConsequence },
          },
          onEmit: { Done: () => Message.Saved({ id }) },
        });

      const editing = () =>
        EditForm(h, {
          props: { subject: id, initial: noted },
          onEmit: { Sent: () => Message.Saved({ id }) },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              transaction.isEditable
                ? MoneyFields(
                    h,
                    about,
                    fields,
                    {
                      paidOn: fields.cell("paidOn"),
                      gateway: fields.cell("gateway"),
                      reference: fields.cell("reference"),
                      fee: fields.cell("fee"),
                      note: fields.cell("note"),
                    },
                    { currency, direction: isPayout ? "out" : "in", itself: id },
                  )
                : fields.text(fields.cell("note"), { label: texts.billing.internalNote }),
              fields.finish(common.save, back, undefined, striking()),
            );
          },
        });

      const was = Amount.max(amount.amount, Amount.negate(amount.amount));
      const shared = Amount.sumAll(Array.map(invoices, (one) => one.amount));
      const before = {
        invoices: Array.map(invoices, (one) => one.id),
        // Nothing was left that could have become credit.
        asCredit: credit !== 0 || (!isPayout && shared === was),
      };

      const correcting = () =>
        ChosenCustomer(h, {
          props: { chosen: customer.id },
          view: ({ card }) =>
            h.div.children(
              Loaded(h, words, card, ({ email }) =>
                CorrectForm(h, {
                  props: { subject: id, initial: { ...noted, ...before, amount: was, notify: false } },
                  onEmit: { Sent: ({ result }) => Message.Saved({ id: result }) },
                  view: (form) => {
                    const fields = Fields.of(h, words, form);
                    const { whole } = form;
                    const purpose: Form.Cell<string, Correction> = {
                      path: "invoices",
                      value: purposeOf(whole.value),
                      set: (value) => ({
                        ...whole.value,
                        ...(value === purposeOf(before)
                          ? before
                          : {
                              invoices: value === others.credit || value === others.noted ? [] : [value],
                              asCredit: value !== others.noted,
                            }),
                      }),
                    };
                    const payable = Option.match(AsyncResult.value(h.queries.payable), {
                      onNone: (): ReadonlyArray<StaffInvoiceEntry> => [],
                      onSome: ({ entries }) => entries,
                    });
                    return fields.form(
                      MoneyFields(
                        h,
                        about,
                        fields,
                        {
                          amount: fields.cell("amount"),
                          paidOn: fields.cell("paidOn"),
                          gateway: fields.cell("gateway"),
                          reference: fields.cell("reference"),
                          fee: fields.cell("fee"),
                          note: fields.cell("note"),
                        },
                        {
                          currency,
                          direction: isPayout ? "out" : "in",
                          hint:
                            whole.value.amount === was
                              ? undefined
                              : own.before(format.money({ amount: was, currency })),
                          itself: id,
                          purpose:
                            !isPayout &&
                            fields.select(purpose, {
                              label: bank.target,
                              options: [
                                ...(invoices.length > 1
                                  ? [
                                      {
                                        value: others.several,
                                        label: format.list(Array.map(invoices, ({ number }) => labelOf(number))),
                                      },
                                    ]
                                  : Array.map(invoices, (one) => ({ value: one.id, label: labelOf(one.number) }))),
                                ...pipe(
                                  payable,
                                  Array.filter(
                                    (one) =>
                                      one.number !== null &&
                                      (invoices.length > 1 || !Array.contains(before.invoices, one.id)),
                                  ),
                                  Array.map((one) => ({ value: one.id, label: labelOf(one.number) })),
                                ),
                                { value: others.credit, label: bank.credit },
                                ...(purposeOf(before) === others.noted
                                  ? [{ value: others.noted, label: own.notedOnly }]
                                  : []),
                              ],
                            }),
                        },
                      ),
                      isPayout && fields.checkbox(fields.cell("asCredit"), { label: own.fromCredit, isSwitch: true }),
                      fields.checkbox(fields.cell("notify"), { label: own.mailTo(email) }),
                      CorrectionEffects(h, {
                        props: { id, isPayout, correction: readCorrection(whole.value), email },
                      }),
                      fields.finish(common.save, back, undefined, striking()),
                    );
                  },
                }),
              ),
            ),
        });

      return h.div.children(transaction.isCorrectable && visit.may("billing.refunds") ? correcting() : editing());
    },
  })
  .pipe(
    Component.provide([
      customerQueries,
      ListPurposes.layer,
      EditTransaction.layer,
      CorrectTransaction.layer,
      StrikeTransaction.layer,
    ]),
  );
