/**
 * A postal address of any country or region. Which of the parts it has, what
 * they are called and in which order they are written depends on the country.
 * No part but the street lines is demanded of everyone: not every place has
 * postcodes or provinces.
 */
import { Schema } from "effect";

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

/** A part of an address apart from the country and the lines. */
export const Part = Schema.Literals(["area", "locality", "district", "postcode", "sortingCode"]);
export type Part = typeof Part.Type;
