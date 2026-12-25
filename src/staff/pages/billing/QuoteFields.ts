/** The fields of a quote, whether it is new or changes. What the lines cost shows while one writes them. */
import { Array, Option, pipe, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { Html } from "effect/ui/html";

import { AddressFields, blankAddress } from "#components/Address";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { currencies, languages } from "#components/Profile";
import type { Wording } from "#components/Words";
import * as Amount from "#domain/Amount";
import type { Language } from "#domain/Language";
import type { Currency } from "#domain/Money";
import { noNumber } from "#domain/Problem";
import { amountOf, type QuoteInput, QuoteLine } from "#domain/Quotes";
import type { StaffVisit } from "#domain/Site";
import * as Translated from "#domain/Translated";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { ChosenCustomer, CustomerField } from "../../CustomerField.ts";
import { ProductField } from "../../ProductField.ts";

interface Reads {
  readonly texts: StaffTexts;
  readonly words: Wording;
  readonly visit: Pick<StaffVisit, "reading" | "site" | "taxWrittenLines">;
}

type Written = typeof QuoteInput.Encoded;
type Recipient = Written["recipient"];
type Prospect = Extract<Recipient, { readonly _tag: "Prospect" }>;

export const blankLine = (taxable: boolean): Written["lines"][number] => ({
  description: "",
  details: "",
  quantity: 1,
  unitPrice: noNumber,
  discount: 0,
  taxable,
});

/** What a line costs as soon as its numbers are there. */
const costOf = (line: Written["lines"][number]) =>
  Option.map(
    Schema.decodeOption(Schema.Struct(Struct.pick(QuoteLine.fields, ["discount", "quantity", "unitPrice"])))(line),
    amountOf,
  );

export const QuoteFields = <M>(h: Html.H<M>, { texts, visit, words }: Reads, form: Fields.Parts<Written>) => {
  const { format, language, messages } = words;
  const { document } = messages;
  const { billing, customers } = texts;
  const { lines: ownLines, quote: own } = billing;
  const labels = customers.fields;
  const { site } = visit;
  const fields = Fields.of(h, words, form);
  const recipient = fields.cell("recipient");
  const lines = fields.cell("lines");
  const deposit = fields.cell("deposit");
  /** What a quote says of a service holds for its customer alone, and is paid at once. */
  const isOfChange = Array.some(lines.value, ({ isChange }) => isChange === true);

  const nobody = (tag: Recipient["_tag"]): Recipient =>
    tag === "Customer"
      ? { _tag: "Customer", id: "" }
      : {
          _tag: "Prospect",
          prospect: { name: "", company: "", email: "", address: null, taxId: "", language },
          currency: site.currencies[0]?.code ?? "",
        };
  const kind: Form.Cell<Recipient["_tag"], Written> = {
    path: "kind",
    value: recipient.value._tag,
    set: (tag) => recipient.set(nobody(tag)),
  };

  const prospectFields = (cell: Form.Cell<Prospect, Written>) => {
    const prospect = Form.at(cell, "prospect");
    const address = Form.at(prospect, "address");
    return h.div.class("stack").children(
      fields.text(Form.at(prospect, "name"), { label: labels.name }),
      fields.text(Form.at(prospect, "company"), { label: labels.company }),
      fields.text(Form.at(prospect, "email"), { label: messages.entrance.signIn.email, type: "email" }),
      fields.checkbox(
        {
          path: "hasAddress",
          value: address.value !== null,
          set: (isKnown) => address.set(isKnown ? blankAddress(visit.reading.region) : null),
        },
        { label: own.withAddress },
      ),
      address.value !== null && AddressFields(h, words, fields, { ...address, value: address.value }),
      fields.text(Form.at(prospect, "taxId"), { label: labels.taxId }),
      fields.select(Form.at(prospect, "language"), {
        label: labels.language,
        options: languages,
      }),
      fields.select(Form.at(cell, "currency"), {
        label: labels.currency,
        options: currencies(words, site.currencies),
      }),
    );
  };

  /** The rest can only be written once it is known in which currency. */
  const offer = ({ currency, language: reader }: { readonly currency: Currency; readonly language: Language }) => {
    const money = (amount: Amount.Amount) => format.money({ amount, currency });
    const costs = Array.map(lines.value, costOf);
    return h.div.class("stack").children(
      fields.text(fields.cell("subject"), { label: own.subject }),
      fields.day(fields.cell("validUntil"), { label: document.validUntil }),
      fields.area(fields.cell("introduction"), { label: own.introduction }),
      fields.entries(lines, {
        label: ownLines.title,
        add: ownLines.add,
        isLasting: ({ isChange }) => isChange === true,
        blank: blankLine(visit.taxWrittenLines),
        entry: (line) =>
          h.div.class("stack").children(
            fields.text(Form.at(line, "description"), { label: document.description }),
            fields.area(Form.at(line, "details"), { label: own.details }),
            h.div
              .class("row")
              .children(
                fields.integer(Form.at(line, "quantity"), { label: document.quantity }),
                fields.amount(Form.at(line, "unitPrice"), currency, { label: document.unitPrice }),
                fields.rate(Form.at(line, "discount"), { label: document.discount }),
              ),
            fields.checkbox(Form.at(line, "taxable"), { label: ownLines.taxable }),
            Option.match(costOf(line.value), {
              onNone: () => null,
              onSome: (cost) => h.p(ownLines.cost(money(cost))),
            }),
          ),
      }),
      ProductField(h, { texts, words }, form, currency, ({ description, name, price, taxable }) => {
        const line = {
          ...blankLine(taxable),
          description: Translated.resolve(name, [reader]),
          details: Translated.resolve(description, [reader]),
          unitPrice: price,
          taxable,
        };
        const written = Array.filter(
          lines.value,
          ({ description: text, unitPrice }) => text !== "" || !Number.isNaN(unitPrice),
        );
        return lines.set([...written, line]);
      }),
      h.p(h.strong(ownLines.sum(money(pipe(costs, Array.getSomes, Amount.sumAll))))),
      !isOfChange &&
        fields.checkbox(
          {
            path: "hasDeposit",
            value: deposit.value !== null,
            set: (isAsked) => deposit.set(isAsked ? { share: noNumber, restAfter: noNumber } : null),
          },
          { label: own.withDeposit },
        ),
      deposit.value !== null &&
        h.div.class("row").children(
          fields.rate(Form.at({ ...deposit, value: deposit.value }, "share"), { label: own.deposit }),
          fields.integer(Form.at({ ...deposit, value: deposit.value }, "restAfter"), {
            label: own.restAfter,
          }),
        ),
      fields.entries(fields.cell("steps"), {
        label: document.steps,
        add: own.addStep,
        blank: { name: "", begins: "", takes: "" },
        isOrdered: true,
        entry: (step) =>
          h.div
            .class("stack")
            .children(
              fields.text(Form.at(step, "name"), { label: document.step }),
              h.div
                .class("row")
                .children(
                  fields.text(Form.at(step, "begins"), { label: document.begins }),
                  fields.text(Form.at(step, "takes"), { label: document.takes }),
                ),
            ),
      }),
      fields.area(fields.cell("notes"), { label: document.notes }),
      fields.area(fields.cell("staffNotes"), { label: own.staffNotes }),
    );
  };

  const { value } = recipient;
  return h.div.class("stack").children(
    !isOfChange &&
      fields.select(kind, {
        label: own.kind,
        options: [
          { value: "Customer", label: own.customer },
          { value: "Prospect", label: own.prospect },
        ],
      }),
    value._tag === "Prospect"
      ? prospectFields({ ...recipient, value })
      : !isOfChange &&
          CustomerField(h, { texts, words }, form, Form.at({ ...recipient, value }, "id"), {
            label: texts.titles.Customer,
          }),
    ChosenCustomer(h, {
      props: { chosen: value._tag === "Customer" ? value.id : "" },
      view: ({ card }) =>
        pipe(
          value._tag === "Customer"
            ? AsyncResult.value(card)
            : Option.map(
                Array.findFirst(site.currencies, ({ code }) => code === value.currency),
                (currency) => ({ currency, language: value.prospect.language }),
              ),
          Option.match({ onNone: () => h.p.class("faint").children(own.chooseFirst), onSome: offer }),
        ),
    }),
  );
};
