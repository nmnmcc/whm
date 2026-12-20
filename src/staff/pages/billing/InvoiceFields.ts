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
import type { StaffVisit } from "#domain/Site";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

interface Reads {
  readonly texts: StaffTexts;
  readonly words: Wording;
  readonly visit: Pick<StaffVisit, "taxWrittenLines">;
}

type Written = typeof InvoiceEdit.Encoded;

export const blankLine = (taxable: boolean): Written["lines"][number] => ({
  description: "",
  amount: noNumber,
  taxable,
});

/** Lines whose amount is not written yet, or cannot be read, do not count. */
const sumOf = (lines: Written["lines"]) =>
  pipe(lines, Array.map(Struct.get("amount")), Array.filter(Schema.is(Amount.Amount)), Amount.sumAll);

export const InvoiceFields = <M>(
  h: Html.H<M>,
  { texts, visit, words }: Reads,
  form: Fields.Parts<Written>,
  {
    currency,
    linesHint,
  }: {
    readonly currency: Currency;
    /** What follows from removing a line. */
    readonly linesHint?: string;
  },
) => {
  const { format, messages } = words;
  const { document } = messages;
  const { invoice: own, lines: ownLines } = texts.billing;
  const fields = Fields.of(h, words, form);
  const lines = fields.cell("lines");
  return h.div.class("stack").children(
    fields.day(fields.cell("due"), { label: document.dueOn }),
    fields.entries(lines, {
      label: ownLines.title,
      add: ownLines.add,
      blank: blankLine(visit.taxWrittenLines),
      ...(linesHint === undefined ? {} : { hint: linesHint }),
      entry: (line) =>
        h.div
          .class("stack")
          .children(
            fields.text(Form.at(line, "description"), { label: document.description }),
            fields.amount(Form.at(line, "amount"), currency, { label: document.amount }),
            fields.checkbox(Form.at(line, "taxable"), { label: ownLines.taxable }),
          ),
    }),
    h.div(
      h.p(h.strong(ownLines.sum(format.money({ amount: sumOf(lines.value), currency })))),
      h.p.class("faint small").children(ownLines.taxes),
    ),
    fields.area(fields.cell("notes"), { label: document.notes, hint: own.notesHint }),
  );
};
