/** The fields of what people say about themselves, which are the same wherever they are filled in. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Html } from "effect/ui/html";

import type { Address } from "#domain/Address";
import { endonyms, Language } from "#domain/Language";
import type { CountryCode, CurrencyCode } from "#domain/Text";
import { timeZones } from "#localization/Names";

import { ListPlaces } from "./Address.ts";
import type { Fields, Labelled } from "./Fields.ts";
import type * as Form from "./Form.ts";
import type { Wording } from "./Words.ts";

/** An address that nobody has written yet. */
export const blankAddress = (country: CountryCode | null): typeof Address.Encoded => ({
  country: country ?? "",
  area: "",
  locality: "",
  district: "",
  postcode: "",
  sortingCode: "",
  lines: [],
});

/** The languages to choose from, each by its own name. */
export const languages = Array.map(Language.literals, (value) => ({ value, label: endonyms[value] }));

export const currencies = (words: Wording, codes: ReadonlyArray<{ readonly code: CurrencyCode }>) =>
  Array.map(codes, ({ code }) => ({ value: code, label: `${words.format.currency(code)} (${code})` }));

const Zones = Html.component({
  name: "Zones",
  props: Schema.Struct({}),
  model: Schema.Null,
  message: Schema.Never,
  queries: { list: { query: ListPlaces, args: () => ({}) } },
}).make({
  init: () => null,
  update: ($) => $.model,
  parts: ({ queries }) =>
    Option.match(AsyncResult.value(queries.list), { onNone: () => [], onSome: ({ timeZones: zones }) => zones }),
});

/** The one that was chosen stays a choice, even before the list is there. */
const zonesWith = (words: Wording, zones: ReadonlyArray<string>, chosen: string | null) =>
  timeZones(words.format, chosen === null || Array.contains(zones, chosen) ? zones : [chosen]);

/** The time zone of something that needs one. */
export const OwnZoneField = <M, Whole extends object>(
  h: Html.H<M>,
  words: Wording,
  fields: Fields<M, Whole>,
  cell: Form.Cell<string, Whole>,
  labelled: Labelled,
) =>
  Zones(h, {
    view: (zones) => fields.select(cell, { ...labelled, options: zonesWith(words, zones, cell.value) }),
  });

/** A time zone, or none for the one that the browser tells. */
export const ZoneField = <M, Whole extends object>(
  h: Html.H<M>,
  words: Wording,
  fields: Fields<M, Whole>,
  cell: Form.Cell<string | null, Whole>,
  texts: { readonly label: string; readonly none: string },
) =>
  Zones(h, {
    view: (zones) =>
      fields.optionalSelect(cell, {
        ...texts,
        options: zonesWith(words, zones, cell.value),
      }),
  });
