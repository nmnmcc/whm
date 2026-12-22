/** What the payment processors have in common. */
import { Effect, Option, Schema } from "effect";

import { PayableId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import { CountryCode } from "#domain/Text";

import type { Notification, Payable } from "../Gateway.ts";
import { ModuleError, refused, unreachable } from "../ModuleError.ts";

/**
 * Processors keep a word of ours with a payment and bring it back with what
 * they report. That is what it pays. A payment without it is not ours: the
 * operator may use the same account elsewhere.
 */
export const payableIn = Schema.decodeUnknownOption(PayableId);

/** An address that a customer may be sent to. */
export const Page = Schema.URLFromString.check(
  Schema.makeFilter(({ protocol }) => protocol === "https:", { expected: "an address with https" }),
);

/** Reads a name that came from outside. It becomes part of an address, so it must have the shape of a name. */
export const named = <T>(name: Schema.ConstraintCodec<T, string>, text = "") =>
  Schema.decodeEffect(name)(text).pipe(
    Effect.mapError(() => new ModuleError({ reason: "Refused", detail: "The processor does not use such names." })),
  );

/** Reads a notification. */
export const notice =
  <S extends Schema.Constraint>(schema: S) =>
  ({ body }: Pick<Notification, "body">): Effect.Effect<S["Type"], ModuleError, S["DecodingServices"]> =>
    Schema.decodeEffect(Schema.fromJsonString(schema))(body).pipe(
      Effect.mapError(() => new ModuleError({ reason: "Unreachable", detail: "The notification makes no sense." })),
    );

/** What a payment says of where its card is from, as the processor writes the country. Many know none. */
export const cardFrom = (country: string | null | undefined): { readonly cardCountry?: CountryCode } =>
  Option.match(Schema.decodeUnknownOption(CountryCode)(country), {
    onNone: () => ({}),
    onSome: (cardCountry) => ({ cardCountry }),
  });

/** Tells a refusal from a failure that will pass: a conflict with another request, too many of them, or an outage. */
export const failure = (status: number, detail: string): Effect.Effect<never, ModuleError> =>
  status === 409 || status === 424 || status === 429 || status >= 500 ? unreachable(detail) : refused(detail);

/** The language of a page, out of those that a processor has. Traditional characters are written in two ways. */
export const localeOf = <Locale extends string>(
  locales: Readonly<Record<Language, Locale>>,
  { country, language }: Payable["customer"],
): Locale | "zh-HK" => (language === "zh-Hant" && (country === "HK" || country === "MO") ? "zh-HK" : locales[language]);
