/**
 * The payment methods that providers keep for a customer, as the customer
 * and the staff see them: what each is, and the form in which it is changed.
 */
import { Array, String } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { CalendarDate } from "#domain/CalendarDate";
import { GatewayName, gateways } from "#domain/Modules";
import type { PayMethodEdit, PayMethodView } from "#domain/Payments";
import type { CountryCode } from "#domain/Text";
import { moduleName } from "#localization/Cells";

import { AddressFields } from "./Address.ts";
import type { Fields } from "./Fields.ts";
import type * as Form from "./Form.ts";
import { blankAddress } from "./Profile.ts";
import { Badge } from "./Show.ts";
import { Table } from "./Table.ts";
import type { Wording } from "./Words.ts";

type Content<M> = View.Children<M>[number];

/** Whether a method has ended, which is so after its last month. Months written `YYYY-MM` sort as they follow each other. */
export const hasEnded = ({ expires }: Pick<PayMethodView, "expires">, today: CalendarDate) =>
  expires !== null && expires < String.slice(0, 7)(today);

/** The methods of a customer, beginning with the one that is charged by itself, with what can be done with each. */
export const PayMethodTable = <M, Actions extends Content<M>>(
  h: Html.H<M>,
  words: Wording,
  methods: ReadonlyArray<PayMethodView>,
  { actions, empty }: { readonly empty: string; readonly actions: (method: PayMethodView) => Actions },
) => {
  const { common, document } = words.messages;
  const own = common.payMethods;
  return Table(h, words, {
    rows: methods,
    key: ({ id }) => id,
    empty,
    columns: [
      {
        name: own.method,
        cell: ({ gateway, label, name }) =>
          h.div(
            name === "" ? label : name,
            h.div.class("small faint").children(name === "" ? null : `${label} · `, gateways[gateway].label),
          ),
      },
      {
        name: document.validUntil,
        needsName: true,
        cell: ({ expires }) => (expires === null ? null : words.format.month(CalendarDate.make(`${expires}-01`))),
      },
      {
        name: null,
        cell: (method) =>
          h.div
            .class("row")
            .children(
              method.isDefault && Badge(h, "good", own.isDefault),
              hasEnded(method, words.today) && Badge(h, "bad", own.expired),
              !method.isUsable && Badge(h, "warn", own.unusable),
            ),
      },
      { name: null, cell: actions },
    ],
  });
};

type Edit = typeof PayMethodEdit.Encoded;

/** The months of a card, and the years in which a card that is given today can end. */
const months = Array.map(Array.range(1, 12), (month) => String.padStart(2, "0")(`${month}`));
const yearsFrom = (today: CalendarDate) => {
  const year = Number.parseInt(String.slice(0, 4)(today), 10);
  return Array.map(Array.range(year - 1, year + 20), (each) => `${each}`);
};

/** What the holder can change of a method: what they call it, the end of a card that the bank sent anew, and its address. */
export const PayMethodInputs = <M>(
  h: Html.H<M>,
  words: Wording,
  fields: Fields<M, Edit>,
  { region, back }: { readonly region: CountryCode | null; readonly back: string },
) => {
  const { common, document } = words.messages;
  const own = common.payMethods;
  const expires = fields.cell("expires");
  const address = fields.cell("address");
  const [year, month = ""] = String.split(expires.value ?? "", "-");
  return fields.form(
    fields.text(fields.cell("name"), { label: own.name, hint: own.nameHint }),
    expires.value !== null &&
      fields.group(
        expires.path,
        { label: document.validUntil, hint: own.expiresHint },
        h.div.class("row").children(
          fields.select(
            { path: `${expires.path}-month`, value: month, set: (next) => expires.set(`${year}-${next}`) },
            {
              label: own.month,
              options: Array.map(months, (value) => ({
                value,
                label: words.format.monthOfYear(CalendarDate.make(`2000-${value}-01`)),
              })),
            },
          ),
          fields.select(
            { path: `${expires.path}-year`, value: year, set: (next) => expires.set(`${next}-${month}`) },
            { label: own.year, options: Array.map(yearsFrom(words.today), (value) => ({ value, label: value })) },
          ),
        ),
      ),
    fields.switched(address, { label: own.address, hint: own.addressHint, start: blankAddress(region) }, (cell) =>
      AddressFields(h, words, fields, cell),
    ),
    fields.finish(common.save, back),
  );
};

/** The payment provider through which something is paid and charged, or none for any. */
export const WayField = <M, Whole extends object>(
  fields: Fields<M, Whole>,
  words: Wording,
  cell: Form.Cell<GatewayName | null, Whole>,
) =>
  fields.optionalSelect(cell, {
    label: words.messages.common.payMethods.way,
    none: words.messages.common.payMethods.anyWay,
    hint: words.messages.common.payMethods.wayHint,
    options: Array.map(GatewayName.literals, (value) => ({ value, label: moduleName(value, words.messages) })),
  });
