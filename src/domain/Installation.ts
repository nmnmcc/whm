/** What wsctl must know before anybody can use it. */
import { Schema } from "effect";

import { Language } from "./Language.ts";
import { NewPassword } from "./Password.ts";
import { CountryCode, CurrencyCode, Email, Line, ZoneName } from "./Text.ts";

export const Installation = Schema.Struct({
  companyName: Line,
  /** Where the company is, which decides how its address is written. */
  companyCountry: Schema.NullOr(CountryCode),
  /** The language of the operator, which visitors get if wsctl does not speak theirs. */
  language: Language,
  /** Decides when a day begins. */
  timeZone: ZoneName,
  /** The currency in which the operator thinks. */
  currency: CurrencyCode,
  /** The first administrator, who may do everything. */
  admin: Schema.Struct({ name: Line, email: Email, password: NewPassword }),
});
export type Installation = typeof Installation.Type;
