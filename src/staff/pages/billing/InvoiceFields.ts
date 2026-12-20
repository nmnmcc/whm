/** The fields of an invoice, whether it is new or changes. */
import { Array, pipe, Schema, Struct } from "effect";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import type { Wording } from "#components/Words";
import * as Amount from "#domain/Amount";
import type { InvoiceEdit } from "#domain/Invoices";
import type { Language } from "#domain/Language";
import type { Currency } from "#domain/Money";
import { noNumber } from "#domain/Problem";
import type { StaffVisit } from "#domain/Site";
import * as Translated from "#domain/Translated";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { ProductField } from "../../ProductField.ts";

export interface Reads {
  readonly texts: StaffTexts;
  readonly words: Wording;
  readonly visit: Pick<StaffVisit, "taxWrittenLines">;
}

type Written = typeof InvoiceEdit.Encoded;

export interface WrittenLine {
  readonly description: string;
  readonly amount: number;
  readonly taxable: boolean;
}

/** A line as it is before anything is written. Whether it is taxed at first is for the operator to say. */
export const blankLine = (taxable: boolean): WrittenLine => ({ description: "", amount: noNumber, taxable });

/** Lines whose amount is not written yet, or cannot be read, do not count. */
const sumOf = (lines: ReadonlyArray<WrittenLine>) =>
  pipe(lines, Array.map(Struct.get("amount")), Array.filter(Schema.is(Amount.Amount)), Amount.sumAll);

/** The lines of an invoice or of what is added to one, with what they come to. */
export const LineFields = <M, Whole extends object>(
  h: Html.H<M>,
  { texts, visit, words }: Reads,
  form: Fields.Parts<Whole>,
  lines: Form.Cell<ReadonlyArray<WrittenLine>, Whole>,
  {
    currency,
    hint,
    language,
  }: {
    readonly currency: Currency;
    /** The language in which the customer reads the lines. */
    readonly language: Language;
    readonly hint?: string | undefined;
  },
) => {
  const { format, messages } = words;
  const own = texts.billing.lines;
  const fields = Fields.of(h, words, form);
  return h.div.class("stack").children(
    fields.entries(lines, {
      label: own.title,
      add: own.add,
      blank: blankLine(visit.taxWrittenLines),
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
    ProductField(h, { texts, words }, form, currency, ({ name, price, taxable }) => {
      const line = { description: Translated.resolve(name, [language]), amount: price, taxable };
      const written = Array.filter(
        lines.value,
        ({ amount, description }) => description !== "" || !Number.isNaN(amount),
      );
      return lines.set([...written, line]);
    }),
    h.div(
      h.p(h.strong(own.sum(format.money({ amount: sumOf(lines.value), currency })))),
      h.p.class("faint small").children(own.taxes),
    ),
  );
};

export const InvoiceFields = <M, Whole extends object>(
  h: Html.H<M>,
  reads: Reads,
  form: Fields.Parts<Whole>,
  { due, lines, notes }: { readonly [K in keyof Written]: Form.Cell<Written[K], Whole> },
  {
    currency,
    language,
    linesHint,
  }: {
    readonly currency: Currency;
    readonly language: Language;
    /** What follows from removing a line. */
    readonly linesHint?: string;
  },
) => {
  const { texts, words } = reads;
  const { document } = words.messages;
  const fields = Fields.of(h, words, form);
  return h.div
    .class("stack")
    .children(
      fields.day(due, { label: document.dueOn }),
      LineFields(h, reads, form, lines, { currency, hint: linesHint, language }),
      fields.area(notes, { label: document.notes, hint: texts.billing.invoice.notesHint }),
    );
};
