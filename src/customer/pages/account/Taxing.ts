/** The taxes of an account as they follow from where its customer is, while that is filled in. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Part } from "#components/Record";
import { Settled } from "#components/Settled";
import { Rows } from "#components/Table";
import { type Wording, Words } from "#components/Words";
import { Residence, type Taxing } from "#domain/Residence";
import { read } from "#domain/TaxId";
import { CountryCode } from "#domain/Text";

import { queries } from "../../Client.ts";
import { Texts } from "../../Texts.ts";

class CompareTaxes extends UiHttpApi.QueryService<CompareTaxes>()("customer/CompareTaxes", {
  ...queries,
  group: "account",
  endpoint: "taxes",
}) {}

const country = Schema.decodeOption(CountryCode);

/** Where somebody says that they are. A tax ID counts once it can be one, and not with each of its digits. */
export const residenceOf = (
  address: { readonly country: string; readonly area: string } | null,
  taxId: string,
): Option.Option<Residence> =>
  Option.map(country(address?.country ?? ""), (code) => ({
    country: code,
    ...(address === null || address.area === "" ? {} : { area: address.area }),
    ...Option.match(read(taxId), { onNone: () => ({}), onSome: ({ text }) => ({ taxId: text }) }),
  }));

/** Each tax with its rate. One of nothing is there for its name alone, such as that the buyer owes it. */
const levelsOf = ({ format, translate }: Wording, { levels }: Taxing) =>
  format.list(
    Array.map(levels, ({ name, rate }) => (rate === 0 ? translate(name) : `${translate(name)} ${format.rate(rate)}`)),
  );

const asked = {
  taxes: { query: CompareTaxes, args: ({ props }: { readonly props: Residence }) => ({ query: props }) },
};

/** The taxes that somebody pays there, among the fields that decide about it. */
export const TaxField = Html.component({
  name: "TaxField",
  props: Residence,
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: asked,
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { byPlace, title } = texts.account.taxes;
      const known = AsyncResult.value(h.queries.taxes);
      return Settled(h, words, {
        name: "taxes",
        label: title,
        value: Option.match(known, { onNone: () => "", onSome: ({ after }) => levelsOf(words, after) }),
        unit: byPlace,
      });
    },
  })
  .pipe(Component.provide(CompareTaxes.layer));

/** What is different there from how it is now. Invoices that were issued stay as they are. */
export const TaxChange = Html.component({
  name: "TaxChange",
  props: Residence,
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: asked,
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { taxes: own } = texts.account;
      const { format, messages } = words;
      return Part(
        h,
        { title: messages.common.effects },
        Loaded(h, words, h.queries.taxes, ({ after, before, nextInvoiceOn }) =>
          Rows(h, words, {
            isFixed: true,
            rows: [
              { name: own.title, was: levelsOf(words, before), is: levelsOf(words, after) },
              ...(before.month === null || after.month === null
                ? []
                : [
                    { name: own.month, was: format.money(before.month.taxes), is: format.money(after.month.taxes) },
                    { name: own.total, was: format.money(before.month.total), is: format.money(after.month.total) },
                  ]),
              ...(nextInvoiceOn === null ? [] : [{ name: own.first, was: "", is: format.day(nextInvoiceOn) }]),
            ],
            key: ({ name }) => name,
            columns: [
              { name: null, cell: ({ name }) => name },
              { name: own.was, isNumber: true, cell: ({ was }) => was || "–" },
              { name: own.now, isNumber: true, cell: ({ is }) => is || "–" },
            ],
          }),
        ),
      );
    },
  })
  .pipe(Component.provide(CompareTaxes.layer));
