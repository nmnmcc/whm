/**
 * The payment methods that providers keep for a customer, as the customer
 * and the staff see them: what each is, and the form in which it is changed.
 */
import { Array, Order, String } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { CalendarDate } from "#domain/CalendarDate";
import type { GatewayName } from "#domain/Modules";
import { hasEnded, type PayMethodEdit, type PayMethodView } from "#domain/Payments";
import type { CountryCode } from "#domain/Text";
import { gatewayChoices, moduleName } from "#localization/Cells";

import { AddressFields } from "./Address.ts";
import type { Fields } from "./Fields.ts";
import type * as Form from "./Form.ts";
import { blankAddress } from "./Profile.ts";
import { Day, Status } from "./Show.ts";
import { Table } from "./Table.ts";
import type { Wording } from "./Words.ts";

type Content<M> = View.Children<M>[number];

/** The methods of a customer as they are charged, with the place of each in that order and with what can be done with it. */
export const PayMethodTable = <M, Place extends Content<M>, Actions extends Content<M>>(
  h: Html.H<M>,
  words: Wording,
  {
    actions,
    methods,
    place,
  }: {
    readonly methods: Array.NonEmptyReadonlyArray<PayMethodView>;
    readonly place: (method: PayMethodView) => Place;
    readonly actions: (method: PayMethodView) => Actions;
  },
) => {
  const { common, document } = words.messages;
  const own = common.payMethods;
  return Table(h, words, {
    rows: methods,
    key: ({ id }) => id,
    columns: [
      {
        name: own.method,
        cell: ({ gateway, label }) =>
          h.div(label, h.div.class("small faint").children(moduleName(gateway, words.naming))),
      },
      { name: common.places.name, cell: place },
      { name: own.name, cell: ({ name }) => name },
      {
        name: document.validUntil,
        cell: ({ expires }) => (expires === null ? null : words.format.month(CalendarDate.make(`${expires}-01`))),
      },
      { name: own.added, cell: ({ keptAt }) => Day(h, words, words.format.dayOf(keptAt)) },
      {
        name: own.state,
        cell: (method) =>
          hasEnded(method, words.today)
            ? Status(h, "bad", own.expired)
            : method.isUsable
              ? Status(h, "good", own.valid)
              : Status(h, "warn", own.unusable),
      },
      { name: null, cell: actions },
    ],
  });
};

type Edit = typeof PayMethodEdit.Encoded;

/** The months of a card, and the years in which one can end, with the one that it has now. */
const months = Array.map(Array.range(1, 12), (month) => String.padStart(2, "0")(`${month}`));
const yearsWith = (now: string, today: CalendarDate) => {
  const year = Number.parseInt(String.slice(0, 4)(today), 10);
  const usual = Array.map(Array.range(year - 1, year + 20), (each) => `${each}`);
  return Array.sort(Array.dedupe([now, ...usual]), Order.String);
};

/** The address to which a method belongs, if that is not the one of the account. */
export const OwnAddress = <M, Whole extends object>(
  h: Html.H<M>,
  words: Wording,
  fields: Fields<M, Whole>,
  cell: Form.Cell<typeof PayMethodEdit.Encoded.address, Whole>,
  region: CountryCode | null,
) =>
  fields.switched(cell, { label: words.messages.common.payMethods.address, start: blankAddress(region) }, (address) =>
    AddressFields(h, words, fields, address),
  );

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
    fields.text(fields.cell("name"), { label: own.name }),
    expires.value !== null &&
      fields.group(
        expires.path,
        { label: document.validUntil },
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
            { label: own.year, options: Array.map(yearsWith(year, words.today), (value) => ({ value, label: value })) },
          ),
        ),
      ),
    OwnAddress(h, words, fields, address, region),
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
    options: gatewayChoices(words.naming),
  });
