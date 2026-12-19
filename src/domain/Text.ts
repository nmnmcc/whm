/** Text as people enter it, with the shape that storing and comparing it needs. */
import { Schema, SchemaTransformation } from "effect";

const folded = SchemaTransformation.composeTransformation(
  SchemaTransformation.trim(),
  SchemaTransformation.toLowerCase(),
);

/** One line that is not empty, such as a name or a subject. */
export const Line = Schema.Trim.check(
  Schema.isNonEmpty(),
  Schema.isMaxLength(500),
  Schema.isPattern(/^[^\p{Cc}]*$/u, { expected: "a single line" }),
);

/** One line that may be left empty. */
export const OptionalLine = Schema.Trim.check(
  Schema.isMaxLength(500),
  Schema.isPattern(/^[^\p{Cc}]*$/u, { expected: "a single line" }),
);

/** Text of several lines that may be left empty. */
export const Notes = Schema.String.check(Schema.isMaxLength(100_000));

/** Text of several lines that is not empty. */
export const Body = Notes.check(Schema.isPattern(/\S/, { expected: "some text" }));

/** An e-mail address in lower case. */
export const Email = Schema.String.pipe(Schema.decode(folded))
  .check(
    Schema.isMaxLength(254),
    Schema.isPattern(/^[^\s@<>",;:\\()[\]]+@[^\s@.]+(\.[^\s@.]+)+$/, { expected: "an e-mail address" }),
  )
  .pipe(Schema.brand("Email"));
export type Email = typeof Email.Type;

/** The last part of a page's address. */
export const Slug = Schema.String.check(
  Schema.isMaxLength(100),
  Schema.isPattern(/^[a-z0-9]+(-[a-z0-9]+)*$/, { expected: "lower-case letters, digits and hyphens" }),
).pipe(Schema.brand("Slug"));
export type Slug = typeof Slug.Type;

/** An ISO 3166 country code. */
export const CountryCode = Schema.String.check(Schema.isPattern(/^[A-Z]{2}$/, { expected: "a country" })).pipe(
  Schema.brand("CountryCode"),
);
export type CountryCode = typeof CountryCode.Type;

/** An ISO 4217 currency code. */
export const CurrencyCode = Schema.String.check(
  Schema.isPattern(/^[A-Z]{3}$/, { expected: "a currency code of three capitals" }),
).pipe(Schema.brand("CurrencyCode"));
export type CurrencyCode = typeof CurrencyCode.Type;

const label = "[a-z0-9_]([a-z0-9-]{0,61}[a-z0-9])?";

/** A host or domain name in lower case, in ASCII form. */
export const HostName = Schema.String.pipe(Schema.decode(folded))
  .check(
    Schema.isMaxLength(253),
    Schema.isPattern(new RegExp(`^${label}(\\.${label})+$`), { expected: "a name such as example.com" }),
  )
  .pipe(Schema.brand("HostName"));
export type HostName = typeof HostName.Type;

/** A domain extension with its dot, such as `.co.uk`. */
export const Extension = Schema.String.check(
  Schema.isPattern(new RegExp(`^(\\.${label})+$`), { expected: "an extension such as .com" }),
).pipe(Schema.brand("Extension"));
export type Extension = typeof Extension.Type;

/** The languages the interface speaks. */
export const Language = Schema.Literals(["en", "zh-CN"]);
export type Language = typeof Language.Type;
