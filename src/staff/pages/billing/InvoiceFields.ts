/** The fields of an invoice, whether it is new or changes. */
import { Array, pipe, Schema, Struct } from "effect";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import type { Wording } from "#components/Words";
import * as Amount from "#domain/Amount";
import type { InvoiceEdit } from "#domain/Invoices";
import type { Currency } from "#domain/Money";
import { noNumber } from "#domain/Problem";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

type Written = typeof InvoiceEdit.Encoded;

export interface WrittenLine {
  readonly description: string;
  readonly amount: number;
  readonly taxable: boolean;
}
export const blank: WrittenLine = { description: "", amount: noNumber, taxable: true };

/** Lines whose amount is not written yet, or cannot be read, do not count. */
const sumOf = (lines: ReadonlyArray<WrittenLine>) =>
  pipe(lines, Array.map(Struct.get("amount")), Array.filter(Schema.is(Amount.Amount)), Amount.sumAll);

/** The lines of an invoice or of what is added to one, with what they come to. */
export const LineFields = <M, Whole extends object>(
  h: Html.H<M>,
  { texts, words }: { readonly texts: StaffTexts; readonly words: Wording },
  form: Fields.Parts<Whole>,
  lines: Form.Cell<ReadonlyArray<WrittenLine>, Whole>,
  { currency, hint }: { readonly currency: Currency; readonly hint?: string | undefined },
) => {
  const { format, messages } = words;
  const own = texts.billing.lines;
  const fields = Fields.of(h, words, form);
  return h.div.class("stack").children(
    fields.entries(lines, {
      label: own.title,
      add: own.add,
      blank,
      hint,
      entry: (line) =>
        h.div
          .class("stack")
          .children(
            fields.text(Form.at(line, "description"), { label: messages.document.description }),
            fields.amount(Form.at(line, "amount"), currency, { label: messages.document.amount }),
            fields.checkbox(Form.at(line, "taxable"), { label: own.taxable }),
          ),
    }),
    h.div(
      h.p(h.strong(own.sum(format.money({ amount: sumOf(lines.value), currency })))),
      h.p.class("faint small").children(own.taxes),
    ),
  );
};

export const InvoiceFields = <M, Whole extends object>(
  h: Html.H<M>,
  { texts, words }: { readonly texts: StaffTexts; readonly words: Wording },
  form: Fields.Parts<Whole>,
  { due, lines, notes }: { readonly [K in keyof Written]: Form.Cell<Written[K], Whole> },
  {
    currency,
    linesHint,
  }: {
    readonly currency: Currency;
    /** What follows from removing a line. */
    readonly linesHint?: string;
  },
) => {
  const { document } = words.messages;
  const fields = Fields.of(h, words, form);
  return h.div
    .class("stack")
    .children(
      fields.day(due, { label: document.dueOn }),
      LineFields(h, { texts, words }, form, lines, { currency, hint: linesHint }),
      fields.area(notes, { label: document.notes, hint: texts.billing.invoice.notesHint }),
    );
};
