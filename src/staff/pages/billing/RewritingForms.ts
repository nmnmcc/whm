/** The forms that write an invoice anew: one that takes its place, and a draft that becomes two. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { addDays, max } from "#domain/CalendarDate";
import { restOf } from "#domain/Corrections";
import { InvoiceId } from "#domain/Ids";
import { InvoiceReplacement, InvoiceSplit, StaffInvoiceView, usualDays } from "#domain/Invoices";

import { commands } from "../../Client.ts";
import { ListProductOffers } from "../../ProductField.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { InvoiceFields } from "./InvoiceFields.ts";

class ReplaceInvoice extends UiHttpApi.CommandService<ReplaceInvoice>()("staff/ReplaceInvoice", {
  ...commands,
  group: "staffBilling",
  endpoint: "replaceInvoice",
}) {}
class SplitInvoice extends UiHttpApi.CommandService<SplitInvoice>()("staff/SplitInvoice", {
  ...commands,
  group: "staffBilling",
  endpoint: "splitInvoice",
}) {}

const ReplaceForm = Form.about("ReplaceInvoiceForm", InvoiceId, {
  input: InvoiceReplacement,
  command: ReplaceInvoice,
  args: (payload, id) => ({ params: { id }, payload }),
});
const SplitForm = Form.about("SplitInvoiceForm", InvoiceId, {
  input: InvoiceSplit,
  command: SplitInvoice,
  args: (payload, id) => ({ params: { id }, payload }),
});

const Written = { Written: { id: InvoiceId } };
const Message = UiSchema.TaggedEnum(Written);
const Events = UiSchema.TaggedEnum(Written);

export const RewritingForms = Html.component({
  name: "RewritingForms",
  props: Schema.Struct({ invoice: StaffInvoiceView, open: Schema.Literals(["replace", "split"]) }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: { Written: ($, { id }) => $.emit(Events.Written({ id })) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, today } = words;
      const { corrections, invoice: own } = texts.billing;
      const { invoice, open } = h.props;
      const { id } = invoice;
      const { currency } = invoice.total;
      const back = StaffRoute.Invoice.href({ params: { id } });
      const onEmit = { Sent: ({ result }: { readonly result: InvoiceId }) => Message.Written({ id: result }) };
      const billed = Array.filter(invoice.lines, ({ standing }) => standing === "billed");

      const replacing = () =>
        ReplaceForm(h, {
          props: {
            subject: id,
            initial: {
              due: max(invoice.dueOn, addDays(today, usualDays)),
              notes: invoice.notes,
              lines: Array.map(billed, (line) => ({
                id: line.id,
                description: line.description,
                amount: restOf(line),
                taxable: line.taxable,
              })),
              reason: "",
            },
          },
          onEmit,
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              h.p(own.replaceHint),
              InvoiceFields(
                h,
                { texts, visit, words },
                form,
                {
                  due: fields.cell("due"),
                  lines: fields.cell("lines"),
                  notes: fields.cell("notes"),
                },
                {
                  currency,
                  language: invoice.language,
                  ...(Array.some(billed, ({ coversTime }) => coversTime) ? { linesHint: own.editHint } : {}),
                },
              ),
              fields.text(fields.cell("reason"), { label: corrections.reason, hint: corrections.reasonHint }),
              fields.finish(own.replace, back),
            );
          },
        });

      const splitting = () =>
        SplitForm(h, {
          props: { subject: id, initial: { lines: [] } },
          onEmit,
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              h.p(own.splitHint),
              fields.checks(fields.cell("lines"), {
                label: own.splitLines,
                options: Array.map(billed, ({ amount, description, id: value }) => ({
                  value,
                  label: `${description} · ${format.money({ amount, currency })}`,
                })),
              }),
              fields.finish(own.split, back),
            );
          },
        });

      return h.section.class("card stack").children(h.h2(own[open]), open === "replace" ? replacing() : splitting());
    },
  })
  .pipe(Component.provide([ReplaceInvoice.layer, SplitInvoice.layer, ListProductOffers.layer]));
