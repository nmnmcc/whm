/** What a product costs, and when that is paid. */
import { Array, Match } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import type { Wording } from "#components/Words";
import type { CurrencyView } from "#domain/Currencies";
import type { Payment } from "#domain/Products";
import { type DaysAhead, earliest } from "#domain/Renewals";
import { Quantities } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { DaysAheadFields } from "../DaysAheadFields.ts";
import type { Marks, Values } from "./Drafts.ts";
import { OnetimeFields, RecurringFields } from "./PriceFields.ts";

const blankPayments = {
  Free: { _tag: "Free" },
  Onetime: { _tag: "Onetime", prices: [] },
  Recurring: { _tag: "Recurring", prices: [], billingDay: null, chargeNextDays: 0, periods: null, renewAhead: null },
} as const satisfies { readonly [Tag in Payment["_tag"]]: typeof Payment.Encoded & { readonly _tag: Tag } };

export const PaymentInputs = <M, Outcome extends View.Children<M>[number]>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  form: Fields.Parts<Values>,
  currencies: ReadonlyArray<CurrencyView>,
  marks: Marks<M>,
  /** What comes of it, which stands beside how it is billed. */
  outcome: Outcome,
) => {
  const fields = Fields.of(h, words, form);
  const { vocabulary } = words.messages;
  const { catalog: common } = texts;
  const own = common.products;
  const { whole } = form;
  const { payment, place } = whole.value;

  /** The prices of the kind of payment that is chosen. */
  const prices = Match.valueTags(payment, {
    Free: () => null,
    Onetime: (onetime) =>
      OnetimeFields(
        h,
        words,
        texts,
        form,
        {
          path: "payment.prices",
          value: onetime.prices,
          set: (next) => ({ ...whole.value, payment: { ...onetime, prices: next } }),
        },
        currencies,
      ),
    Recurring: (recurring) =>
      RecurringFields(
        h,
        words,
        texts,
        form,
        {
          path: "payment.prices",
          value: recurring.prices,
          set: (next) => ({ ...whole.value, payment: { ...recurring, prices: next } }),
        },
        currencies,
      ),
  });

  /** A product whose customers can renew it as early as it says, or else as the settings say. */
  const renewing = (
    recurring: Extract<Values["payment"], { readonly _tag: "Recurring" }>,
    renewAhead: DaysAhead | null,
  ): Values => ({ ...whole.value, payment: { ...recurring, renewAhead } });

  return [
    prices,
    h.div.class("parts").children(
      fields.group(
        "billing",
        { label: own.billing },
        fields.select(
          {
            path: "payment",
            value: payment._tag,
            set: (tag) => ({ ...whole.value, payment: blankPayments[tag] }),
          },
          {
            label: own.payType,
            options: [
              { value: "Recurring", label: vocabulary.payType.recurring },
              { value: "Onetime", label: vocabulary.payType.onetime },
              { value: "Free", label: vocabulary.payType.free },
            ],
          },
        ),
        payment._tag === "Recurring" &&
          fields.optionalInteger(
            {
              path: "payment.periods",
              value: payment.periods,
              set: (periods) => ({ ...whole.value, payment: { ...payment, periods } }),
            },
            { label: own.periods, none: own.endless },
          ),
        payment._tag === "Recurring" &&
          place !== null &&
          fields.optionalInteger(
            {
              path: "payment.billingDay",
              value: payment.billingDay,
              set: (billingDay) => ({ ...whole.value, payment: { ...payment, billingDay } }),
            },
            { label: own.billingDay, hint: own.billingDayHint, none: own.dayOfOrder },
          ),
        payment._tag === "Recurring" &&
          place !== null &&
          payment.billingDay !== null &&
          fields.integer(
            {
              path: "payment.chargeNextDays",
              value: payment.chargeNextDays,
              set: (chargeNextDays) => ({ ...whole.value, payment: { ...payment, chargeNextDays } }),
            },
            { label: own.chargeNextDays, unit: own.days },
          ),
        fields.select(fields.cell("quantities"), {
          label: own.quantities,
          options: Array.map(Quantities.literals, (value) => ({ value, label: vocabulary.quantities[value] })),
        }),
        fields.checkbox(fields.cell("taxable"), { label: common.taxable }),
        payment._tag === "Recurring" &&
          fields.checkbox(
            {
              path: "payment.renewAhead",
              value: payment.renewAhead !== null,
              set: (isOwn) => renewing(payment, isOwn ? earliest : null),
            },
            { label: own.renewAhead },
          ),
        payment._tag === "Recurring" &&
          payment.renewAhead !== null &&
          DaysAheadFields(
            words,
            fields,
            {
              path: "payment.renewAhead",
              value: payment.renewAhead,
              set: (days) => renewing(payment, days),
            },
            {
              label: own.renewAheadDays,
              hint: own.renewAheadDaysHint,
              unit: (days) => texts.setup.settings.units.days(words.format.count(days)),
            },
          ),
        marks(["payment", "quantities", "taxable"]),
      ),
      outcome,
    ),
  ] as const;
};
