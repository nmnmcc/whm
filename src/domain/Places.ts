/** How places write their addresses, as a form needs to know it. */
import { Schema } from "effect";

import { Part } from "./Address.ts";
import { CountryCode } from "./Text.ts";

/** What a part of an address is called somewhere, in the words of CLDR and of Google's address data. */
export const PartName = Schema.Literals([
  "area",
  "city",
  "county",
  "department",
  "district",
  "do_si",
  "eircode",
  "emirate",
  "island",
  "neighborhood",
  "oblast",
  "parish",
  "pin",
  "post_town",
  "postal",
  "prefecture",
  "province",
  "region",
  "sorting_code",
  "state",
  "suburb",
  "townland",
  "village_township",
  "zip",
]);
export type PartName = typeof PartName.Type;

/** The address form of a country. */
export const Place = Schema.Struct({
  /** The parts in the order in which people there write them. The others are not in use. */
  parts: Schema.Array(
    Schema.Union([
      Schema.Struct({ part: Schema.Literal("lines") }),
      Schema.Struct({ part: Part, name: PartName, isUsual: Schema.Boolean }),
    ]),
  ),
  /** The areas to choose from. Without any they are written freely. */
  areas: Schema.Array(Schema.Struct({ code: Schema.String, name: Schema.String })),
});
export type Place = typeof Place.Type;

export const PlaceList = Schema.Struct({
  countries: Schema.Array(CountryCode),
  timeZones: Schema.Array(Schema.String),
});
