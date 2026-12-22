/** The fields that say how money moved which no processor told of. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import type * as Fields from "#components/Fields";
import type * as Form from "#components/Form";
import type { Wording } from "#components/Words";
import { GatewayName } from "#domain/Modules";
import type { Currency } from "#domain/Money";
import { hasReference } from "#domain/Payments";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { moduleName } from "#localization/Cells";

interface Cells<Whole> {
  readonly paidOn: Form.Cell<string, Whole>;
  readonly gateway: Form.Cell<string, Whole>;
  readonly reference: Form.Cell<string, Whole>;
  /** Is missing where it is final. */
  readonly amount?: Form.Cell<number, Whole>;
  readonly fee: Form.Cell<number, Whole>;
  readonly note: Form.Cell<string, Whole>;
}

export const MoneyFields = <M, Whole extends object>(
  h: Html.H<M>,
  { texts, words }: { readonly texts: StaffTexts; readonly words: Wording },
  fields: Fields.Fields<M, Whole>,
  { amount, fee, gateway, note, paidOn, reference }: Cells<Whole>,
  currency: Currency,
) => {
  const { document } = words.messages;
  const { billing } = texts;
  const own = billing.invoice;
  return h.div.class("stack").children(
    fields.day(paidOn, { label: billing.money.paidOn }),
    fields.select(
      { ...gateway, path: "way", value: hasReference(gateway.value) ? gateway.value : "" },
      {
        label: document.method,
        options: [
          ...Array.map(GatewayName.literals, (value) => ({ value, label: moduleName(value, words.messages) })),
          { value: "", label: own.otherWay },
        ],
      },
    ),
    !hasReference(gateway.value) && fields.text(gateway, { label: own.nameOfWay }),
    // Cash and cheques have no number.
    fields.text(reference, {
      label: document.reference,
      hint: hasReference(gateway.value) ? own.referenceHint : own.noReference,
    }),
    amount !== undefined && fields.amount(amount, currency, { label: document.amount }),
    fields.amount(fee, currency, { label: billing.fee, hint: own.feeHint }),
    fields.text(note, { label: billing.internalNote, hint: billing.onlyStaff }),
  );
};
