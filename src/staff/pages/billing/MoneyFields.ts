/** The fields that say how money moved which no processor told of. */
import { Array, Option, pipe, Record, Schema } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type * as Fields from "#components/Fields";
import type * as Form from "#components/Form";
import type { Wording } from "#components/Words";
import * as Amount from "#domain/Amount";
import type { TransactionId } from "#domain/Ids";
import type { Currency } from "#domain/Money";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { gatewayChoices, type Naming } from "#localization/Cells";

import { KnownPayment } from "./KnownPayment.ts";

interface Cells<Whole> {
  readonly paidOn: Form.Cell<string, Whole>;
  readonly gateway: Form.Cell<string, Whole>;
  readonly reference: Form.Cell<string, Whole>;
  /** Is missing where it is final. */
  readonly amount?: Form.Cell<number, Whole>;
  readonly fee: Form.Cell<number, Whole>;
  readonly note: Form.Cell<string, Whole>;
}

const isAmount = Schema.is(Amount.Amount);

/** Money of which no provider told has mostly come to a bank account. Where customers are given none, staff name the way. */
export const usualWay = ({ modules }: Naming): string =>
  pipe(
    Record.toEntries(modules),
    Array.findFirst(([, named]) => named.kind === "gateway" && named.means === "transfer"),
    Option.match({ onNone: () => "", onSome: ([name]) => name }),
  );

/** Stands for a way that staff name themselves. No plugin is called so. */
const otherWay = "–";

/** What a field holds. One that is blank or cannot be read holds nothing yet. */
export const read = (amount: number): Amount.Amount => (isAmount(amount) ? amount : Amount.zero);

/** The button says what is noted, once there is an amount. */
export const recording = (
  { texts, words }: { readonly texts: StaffTexts; readonly words: Wording },
  amount: number,
  currency: Currency,
): string =>
  read(amount) > 0
    ? texts.billing.money.record(words.format.money({ amount: read(amount), currency }))
    : texts.titles.NewTransaction;

export const MoneyFields = <M, Whole extends object, C extends View.Children<M>[number] = false>(
  h: Html.H<M>,
  { texts, words }: { readonly texts: StaffTexts; readonly words: Wording },
  fields: Fields.Fields<M, Whole>,
  { amount, fee, gateway, note, paidOn, reference }: Cells<Whole>,
  {
    currency,
    direction,
    hint,
    itself = null,
    purpose,
  }: {
    readonly currency: Currency;
    readonly direction: "in" | "out";
    /** What there is to know of the amount. */
    readonly hint?: string | undefined;
    /** The money itself, if the books have it already. */
    readonly itself?: TransactionId | null;
    /** The field that says what it is for. */
    readonly purpose?: C;
  },
) => {
  const { document } = words.messages;
  const { billing } = texts;
  const own = billing.invoice;
  const choices = gatewayChoices(words.naming);
  const isKnown = (name: string) => Array.some(choices, ({ value }) => value === name);
  return h.div.class("stack").children(
    h.div.class("columns columns-s").children(
      amount !== undefined && fields.amount(amount, currency, { label: document.amount, hint }),
      purpose,
      fields.day(paidOn, { label: billing.money.days[direction] }),
      fields.select(
        {
          path: "way",
          value: isKnown(gateway.value) ? gateway.value : otherWay,
          set: (way) => gateway.set(way === otherWay ? "" : way),
        },
        {
          label: document.method,
          options: [...choices, { value: otherWay, label: own.otherWay }],
        },
      ),
      !isKnown(gateway.value) && fields.text(gateway, { label: own.nameOfWay }),
      fields.amount(fee, currency, { label: billing.fee }),
    ),
    h.div.children(
      // Cash and cheques have no number.
      fields.text(reference, {
        label: document.reference,
        isDemanded: isKnown(gateway.value),
      }),
      KnownPayment(h, { props: { gateway: gateway.value, reference: reference.value, itself } }),
    ),
    fields.text(note, { label: billing.internalNote }),
  );
};
