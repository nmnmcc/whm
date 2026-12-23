/** The fields of a fee or a commission, which is a share of something or always the same. */
import { Match } from "effect";
import type { Html } from "effect/ui/html";

import type * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import type { Charge } from "#domain/Charge";
import type { Currency } from "#domain/Money";
import { noNumber } from "#domain/Problem";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import type { Values } from "./SectionForm.ts";

type Written = typeof Charge.Encoded;

/** One that nobody has thought about yet. */
export const blankCharge: Readonly<Record<Written["_tag"], Written>> = {
  Share: { _tag: "Share", rate: noNumber },
  Fixed: { _tag: "Fixed", amount: noNumber },
};

export const ChargeFields = <M>(
  h: Html.H<M>,
  { setup: { settings: own } }: StaffTexts,
  fields: Fields.Fields<M, Values>,
  charge: Form.Cell<Written, Values>,
  currency: Currency,
) =>
  h.div.class("stack").children(
    fields.segments(
      {
        path: `${charge.path}._tag`,
        value: charge.value._tag,
        set: (kind) => charge.set(blankCharge[kind]),
      },
      {
        label: own.kind,
        options: [
          { value: "Share", label: own.share },
          { value: "Fixed", label: own.fixed },
        ],
      },
    ),
    Match.valueTags(charge.value, {
      Share: (share) => fields.rate(Form.at({ ...charge, value: share }, "rate"), { label: own.rate }),
      Fixed: (fixed) => fields.amount(Form.at({ ...charge, value: fixed }, "amount"), currency, { label: own.amount }),
    }),
  );
