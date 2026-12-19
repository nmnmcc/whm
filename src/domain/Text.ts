/**
 * Text as people enter it, with the shape that storing and comparing it needs.
 *
 * Characters that can be written in two ways are stored in one, so that equal
 * texts are equal. What is a code rather than prose, such as an address of a
 * mailbox or a postcode, may be typed with full-width characters, as keyboards
 * of East Asia do, and means the same.
 */
import { pipe, Schema, SchemaTransformation, String } from "effect";

const cleaned = SchemaTransformation.transform<string, string>({
  decode: (text) => String.trim(String.normalize("NFC")(text)),
  encode: (text) => text,
});

const wellFormed = Schema.makeFilter((text: string) => text.isWellFormed(), { expected: "well-formed text" });
const single = Schema.isPattern(/^[^\p{Cc}\p{Zl}\p{Zp}]*$/u, { expected: "a single line" });

/** One line that may be left empty. */
export const OptionalLine = Schema.String.pipe(Schema.decode(cleaned)).check(
  wellFormed,
  Schema.isMaxLength(500),
  single,
);

/** One line that is not empty, such as a name or a subject. */
export const Line = OptionalLine.check(Schema.isNonEmpty());

const half = (text: string): string => String.trim(String.normalize("NFKC")(text));

/** A code such as a postcode or a tax number, which may be left empty. */
export const OptionalCode = Schema.String.pipe(
  Schema.decode(SchemaTransformation.transform<string, string>({ decode: half, encode: (text) => text })),
).check(wellFormed, Schema.isMaxLength(100), single);

const folded = SchemaTransformation.transform<string, string>({
  decode: (text) => String.toLowerCase(half(text)),
  encode: (text) => text,
});

/** Text of several lines that may be left empty. */
export const Notes = Schema.String.check(wellFormed, Schema.isMaxLength(100_000));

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

/** The last part of a page's address, in any script. */
export const Slug = Schema.String.pipe(Schema.decode(folded))
  .check(
    Schema.isMaxLength(100),
    Schema.isPattern(/^[\p{L}\p{M}\p{N}]+(-[\p{L}\p{M}\p{N}]+)*$/u, { expected: "letters, digits and hyphens" }),
  )
  .pipe(Schema.brand("Slug"));
export type Slug = typeof Slug.Type;

/** An ISO 3166 code of a country or region. */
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

/**
 * The form in which the domain name system knows a name, which may have been
 * typed in any script: `bücher.example` is `xn--bcher-kva.example`.
 */
const toAscii = (text: string): string => {
  const name = pipe(half(text), String.replace(/[。｡]/g, "."));
  return /^[\p{ASCII}]*$/u.test(name) ? String.toLowerCase(name) : (URL.parse(`http://${name}`)?.hostname ?? name);
};

/** A host or domain name in lower case, in ASCII form. */
export const HostName = Schema.String.pipe(
  Schema.decode(SchemaTransformation.transform<string, string>({ decode: toAscii, encode: (text) => text })),
)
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
