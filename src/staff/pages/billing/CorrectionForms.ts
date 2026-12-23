/** The forms for what corrects an invoice that was issued: credit notes and debit notes. */
import { Array, Option, pipe, Result, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { addDays, max } from "#domain/CalendarDate";
import { CreditNoteInput, DebitNoteInput, restOf } from "#domain/Corrections";
import { InvoiceId } from "#domain/Ids";
import { StaffInvoiceView, usualDays } from "#domain/Invoices";

import { commands } from "../../Client.ts";
import { ListProductOffers } from "../../ProductField.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { blankLine, LineFields } from "./InvoiceFields.ts";
import { TimeField } from "./TimeField.ts";

class AddCreditNote extends UiHttpApi.CommandService<AddCreditNote>()("staff/AddCreditNote", {
  ...commands,
  group: "staffBilling",
  endpoint: "addCreditNote",
}) {}
class AddDebitNote extends UiHttpApi.CommandService<AddDebitNote>()("staff/AddDebitNote", {
  ...commands,
  group: "staffBilling",
  endpoint: "addDebitNote",
}) {}

const CreditForm = Form.about("CreditNoteForm", InvoiceId, {
  input: CreditNoteInput,
  command: AddCreditNote,
  args: (payload, id) => ({ params: { id }, payload }),
});
const DebitForm = Form.about("DebitNoteForm", InvoiceId, {
  input: DebitNoteInput,
  command: AddDebitNote,
  args: (payload, id) => ({ params: { id }, payload }),
});

const Message = UiSchema.TaggedEnum({ Finished: {} });
const Events = UiSchema.TaggedEnum({ Finished: {} });

export const CorrectionForms = Html.component({
  name: "CorrectionForms",
  props: Schema.Struct({ invoice: StaffInvoiceView, open: Schema.Literals(["credit", "debit"]) }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: { Finished: ($) => $.emit(Events.Finished()) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages, today } = words;
      const { document } = messages;
      const own = texts.billing.corrections;
      const { invoice, open } = h.props;
      const { id } = invoice;
      const { currency } = invoice.total;
      const back = StaffRoute.Invoice.href({ params: { id } });
      const onEmit = { Sent: () => Message.Finished() };
      const reason = { label: own.reason, hint: own.reasonHint };

      const crediting = () => {
        const billed = pipe(
          invoice.lines,
          Array.map((line) => ({ ...line, rest: restOf(line) })),
          Array.filter(({ rest }) => rest !== 0),
        );
        /** A line of the invoice as it is taken back, whole unless staff say less. */
        const whole = ({ id: line, rest }: (typeof billed)[number]) => ({ id: line, amount: rest });
        return CreditForm(h, {
          props: {
            subject: id,
            initial: {
              lines: billed.length === 1 ? Array.map(billed, whole) : [],
              reason: "",
              time: Array.some(billed, ({ coversTime }) => coversTime) ? "rebilled" : null,
              notify: true,
            },
          },
          onEmit,
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const lines = fields.cell("lines");
            const chosen = Array.filterMap(Form.entriesOf(lines), (cell) =>
              pipe(
                Array.findFirst(billed, (line) => line.id === cell.value.id),
                Option.map((line) => ({ cell, line })),
                Result.fromOption(() => undefined),
              ),
            );
            return fields.form(
              h.p(own.creditHint),
              fields.checks(
                {
                  path: lines.path,
                  value: Array.map(chosen, ({ line }) => line.id),
                  set: (ids) =>
                    lines.set([
                      ...Array.filter(lines.value, (each) => Array.contains(ids, each.id)),
                      ...pipe(
                        billed,
                        Array.filter(
                          (line) => ids.includes(line.id) && !Array.some(chosen, (each) => each.line === line),
                        ),
                        Array.map(whole),
                      ),
                    ]),
                },
                {
                  label: own.lines,
                  options: Array.map(billed, ({ description, id: value, rest }) => ({
                    value,
                    label: `${description} · ${format.money({ amount: rest, currency })}`,
                  })),
                },
              ),
              // What a line is for can be longer than a field is wide, so it stands above the field.
              ...Array.map(chosen, ({ cell, line }) =>
                fields
                  .group(
                    cell.path,
                    { label: line.description },
                    fields.amount(Form.at(cell, "amount"), currency, { label: document.amount }),
                  )
                  .key(line.id),
              ),
              fields.text(fields.cell("reason"), reason),
              Array.some(chosen, ({ cell, line }) => line.coversTime && cell.value.amount === line.rest) &&
                TimeField(fields, texts, fields.cell("time"), { label: own.time }),
              fields.checkbox(fields.cell("notify"), { label: own.notify }),
              fields.finish(own.credit, back),
            );
          },
        });
      };

      const debiting = () =>
        DebitForm(h, {
          props: {
            subject: id,
            initial: {
              lines: [blankLine(visit.taxWrittenLines)],
              reason: "",
              due: max(invoice.dueOn, addDays(today, usualDays)),
              notify: true,
            },
          },
          onEmit,
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              h.p(own.debitHint),
              LineFields(h, { texts, visit, words }, form, fields.cell("lines"), {
                currency,
                language: invoice.language,
              }),
              fields.text(fields.cell("reason"), reason),
              fields.day(fields.cell("due"), { label: document.dueOn }),
              fields.checkbox(fields.cell("notify"), { label: own.notify }),
              fields.finish(own.debit, back),
            );
          },
        });

      return h.section
        .class("card stack")
        .children(h.h2(open === "credit" ? own.credit : own.debit), open === "credit" ? crediting() : debiting());
    },
  })
  .pipe(Component.provide([AddCreditNote.layer, AddDebitNote.layer, ListProductOffers.layer]));
