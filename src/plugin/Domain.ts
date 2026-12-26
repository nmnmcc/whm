/**
 * What modules read of wsctl and write back: languages, countries, addresses,
 * days, texts in several languages, and the forms of names and addresses.
 *
 * @since 0.1.0
 */
export type { Address } from "#domain/Address";
export { CalendarDate } from "#domain/CalendarDate";
export * as Days from "#domain/CalendarDate";
export type { ServiceId } from "#domain/Ids";
export { Language } from "#domain/Language";
export * as Phone from "#domain/Phone";
export { nameOf, namesOf } from "#domain/Registrant";
export { SshKey } from "#domain/SshKey";
export { CountryCode, CurrencyCode, Email, HostName } from "#domain/Text";
export type { InEach, Translated } from "#domain/Translated";
