/**
 * What modules read of wsctl and write back: languages, countries, addresses,
 * days, texts in several languages, and the forms of names and addresses.
 *
 * @since 0.1.0
 */
export type { Address } from "#domain/Address";
export { CalendarDate } from "#domain/CalendarDate";
export { Language } from "#domain/Language";
export { CountryCode, CurrencyCode, Email } from "#domain/Text";
export type { InEach, Translated } from "#domain/Translated";
