/** The fields that say how money moved which no processor told of. */
import { Array, Option, pipe, Record } from "effect";
import type { Html } from "effect/ui/html";

import type * as Fields from "#components/Fields";
import type * as Form from "#components/Form";
import type { Wording } from "#components/Words";
import type { Currency } from "#domain/Money";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { gatewayChoices, type Naming } from "#localization/Cells";

interface Cells<Whole> {
  readonly paidOn: Form.Cell<string, Whole>;
  readonly gateway: Form.Cell<string, Whole>;
  readonly reference: Form.Cell<string, Whole>;
  /** Is missing where it is final. */
  readonly amount?: Form.Cell<number, Whole>;
  readonly fee: Form.Cell<number, Whole>;
  readonly note: Form.Cell<string, Whole>;
}

/** Money of which no provider told has mostly come to a bank account. Where customers are given none, staff name the way. */
export const usualWay = ({ modules }: Naming): string =>
  pipe(
    Record.toEntries(modules),
    Array.findFirst(([, named]) => named.kind === "gateway" && named.means === "transfer"),
    Option.match({ onNone: () => "", onSome: ([name]) => name }),
  );

export const MoneyFields = <M, Whole extends object>(
  h: Html.H<M>,
  { texts, words }: { readonly texts: StaffTexts; readonly words: Wording },
  fields: Fields.Fields<M, Whole>,
  { amount, fee, gateway, note, paidOn, reference }: Cells<Whole>,
  {
    currency,
    direction,
    hint,
  }: {
    readonly currency: Currency;
    readonly direction: "in" | "out";
    /** What there is to know of the amount. */
    readonly hint?: string | undefined;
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
      fields.day(paidOn, { label: billing.money.days[direction] }),
      fields.select(
        { ...gateway, path: "way", value: isKnown(gateway.value) ? gateway.value : "" },
        {
          label: document.method,
          options: [...choices, { value: "", label: own.otherWay }],
        },
      ),
      !isKnown(gateway.value) && fields.text(gateway, { label: own.nameOfWay }),
      fields.amount(fee, currency, { label: billing.fee }),
    ),
    // Cash and cheques have no number.
    fields.text(reference, {
      label: document.reference,
      isDemanded: isKnown(gateway.value),
    }),
    fields.text(note, { label: billing.internalNote }),
  );
};
