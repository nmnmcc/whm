/**
 * A postal address of any country or region. Which of the parts it has, what
 * they are called and in which order they are written depends on the country.
 * No part but the street lines is demanded of everyone: not every place has
 * postcodes or provinces.
 */
import { Schema, Struct } from "effect";

import { CountryCode, Line, OptionalCode, OptionalLine } from "./Text.ts";

export const Address = Schema.Struct({
  country: CountryCode,
  /**
   * The state, province, prefecture or the like. Where the country has a list of them, it is the code of one, as the
   * form of the country's addresses names it; elsewhere it is written freely.
   */
  area: OptionalLine,
  /** The city, town or village. */
  locality: OptionalLine,
  /** The neighbourhood, suburb or district. */
  district: OptionalLine,
  postcode: OptionalCode,
  /** A code that some countries use beside or instead of the postcode, such as CEDEX. */
  sortingCode: OptionalLine,
  lines: Schema.Array(Line).check(Schema.isMinLength(1), Schema.isMaxLength(3)),
});
export type Address = typeof Address.Type;

/** Only a country, and the area of it if that is told. An address of which something is missing is no such thing. */
export const Region = Schema.Struct({
  ...Struct.pick(Address.fields, ["country", "area"]),
  lines: Schema.optionalKey(Schema.Never),
});
export type Region = typeof Region.Type;

/** Where a customer is. Until an address is needed, that is a country, which decides about the currency and the taxes. */
export const Whereabouts = Schema.Union([Region, Address]);
export type Whereabouts = typeof Whereabouts.Type;

/** The whole address, if it is known. */
export const addressIn = (where: Whereabouts | null): Address | null =>
  where === null || where.lines === undefined ? null : where;

/** A part of an address apart from the country and the lines. */
export const Part = Schema.Literals(["area", "locality", "district", "postcode", "sortingCode"]);
export type Part = typeof Part.Type;
