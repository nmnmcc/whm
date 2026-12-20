/**
 * Text as people enter it, with the shape that storing and comparing it needs.
 *
 * Characters that can be written in two ways are stored in one, so that equal
 * texts are equal. What is a code rather than prose, such as an address of a
 * mailbox or a postcode, may be typed with full-width characters, as keyboards
 * of East Asia do, and means the same.
 */
import { DateTime, Option, pipe, Schema, SchemaTransformation, String } from "effect";

import { expects } from "./Problem.ts";

const cleaned = SchemaTransformation.transform<string, string>({
  decode: (text) => String.trim(String.normalize("NFC")(text)),
  encode: (text) => text,
});

/** The database stores every character but the one with the number zero. */
const wellFormed = Schema.makeFilter(
  (text: string) => text.isWellFormed() && !String.includes("\0")(text),
  expects("readable"),
);
const single = Schema.isPattern(/^[^\p{Cc}\p{Zl}\p{Zp}]*$/u, expects("single_line"));

/** One line that may be left empty. */
export const OptionalLine = Schema.String.pipe(Schema.decode(cleaned)).check(
  wellFormed,
  Schema.isMaxLength(500),
  single,
);

/** One line that is not empty, such as a name or a subject. */
export const Line = OptionalLine.check(Schema.isNonEmpty());

const half = (text: string): string => String.trim(String.normalize("NFKC")(text));

/** What is a code rather than prose, however wide its characters were typed. */
export const Code = Schema.String.pipe(
  Schema.decode(SchemaTransformation.transform<string, string>({ decode: half, encode: (text) => text })),
);

/** A code such as a postcode or a tax number, which may be left empty. */
export const OptionalCode = Code.check(wellFormed, Schema.isMaxLength(100), single);

const folded = SchemaTransformation.transform<string, string>({
  decode: (text) => String.toLowerCase(half(text)),
  encode: (text) => text,
});

/** Text of several lines that may be left empty. */
export const Notes = Schema.String.check(wellFormed, Schema.isMaxLength(100_000));

/** Text of several lines that is not empty. */
export const Body = Notes.check(Schema.isPattern(/\S/, expects("some_text")));

/** An e-mail address in lower case. */
export const Email = Schema.String.pipe(Schema.decode(folded))
  .check(Schema.isMaxLength(254), Schema.isPattern(/^[^\s@<>",;:\\()[\]]+@[^\s@.]+(\.[^\s@.]+)+$/, expects("email")))
  .pipe(Schema.brand("Email"));
export type Email = typeof Email.Type;

/** A word by which people find things again, in any script. */
export const Tag = Schema.String.pipe(Schema.decode(folded))
  .check(Schema.isMaxLength(40), Schema.isPattern(/^[^\s,;、]+$/, expects("word")))
  .pipe(Schema.brand("Tag"));
export type Tag = typeof Tag.Type;

export const Tags = Schema.Array(Tag).check(Schema.isMaxLength(20), Schema.isUnique());

/** The last part of a page's address, in any script. */
export const Slug = Schema.String.pipe(Schema.decode(folded))
  .check(Schema.isMaxLength(100), Schema.isPattern(/^[\p{L}\p{M}\p{N}]+(-[\p{L}\p{M}\p{N}]+)*$/u, expects("slug")))
  .pipe(Schema.brand("Slug"));
export type Slug = typeof Slug.Type;

/** What a name makes of the address of its page, in which only letters and digits can stand. */
export const slugOf = (name: string): string =>
  pipe(
    String.toLowerCase(half(name)),
    String.replaceAll(/[^\p{L}\p{M}\p{N}]+/gu, "-"),
    String.slice(0, 100),
    String.replaceAll(/^-|-$/g, ""),
  );

/** The address of a page that people follow. Only the web is meant, as an address can also hold a script. */
export const WebAddress = Schema.String.check(
  Schema.makeFilter((text) => /^https?:\/\//i.test(text) && URL.canParse(text), expects("web_address")),
).pipe(Schema.decodeTo(Schema.URLFromString));

/** An ISO 3166 code of a country or region. */
export const CountryCode = Schema.String.check(Schema.isPattern(/^[A-Z]{2}$/, expects("country"))).pipe(
  Schema.brand("CountryCode"),
);
export type CountryCode = typeof CountryCode.Type;

/** An ISO 4217 currency code. */
export const CurrencyCode = Schema.String.check(Schema.isPattern(/^[A-Z]{3}$/, expects("currency"))).pipe(
  Schema.brand("CurrencyCode"),
);
export type CurrencyCode = typeof CurrencyCode.Type;

const label = "[a-z0-9_]([a-z0-9-]{0,61}[a-z0-9])?";

/**
 * The form in which the domain name system knows a name, which may have been
 * typed in any script: `bücher.example` is `xn--bcher-kva.example`.
 */
export const toAscii = (text: string): string => {
  const name = pipe(half(text), String.replace(/[。｡]/g, "."));
  return /^[\p{ASCII}]*$/u.test(name) ? String.toLowerCase(name) : (URL.parse(`http://${name}`)?.hostname ?? name);
};

/** A host or domain name in lower case, in ASCII form. */
export const HostName = Schema.String.pipe(
  Schema.decode(SchemaTransformation.transform<string, string>({ decode: toAscii, encode: (text) => text })),
)
  .check(Schema.isMaxLength(253), Schema.isPattern(new RegExp(`^${label}(\\.${label})+$`), expects("host")))
  .pipe(Schema.brand("HostName"));
export type HostName = typeof HostName.Type;

/** A domain extension with its dot, such as `.co.uk`, in ASCII form. It may be typed without the dot. */
export const Extension = Schema.String.pipe(
  Schema.decode(
    SchemaTransformation.transform<string, string>({
      decode: (text) => `.${toAscii(pipe(half(text), String.replace(/^[.。｡]/, "")))}`,
      encode: (text) => text,
    }),
  ),
)
  .check(Schema.isPattern(new RegExp(`^(\\.${label})+$`), expects("extension")))
  .pipe(Schema.brand("Extension"));
export type Extension = typeof Extension.Type;

/** The extension of a name that can be registered: what follows its first label. */
export const extensionOf = (name: HostName): Option.Option<Extension> =>
  pipe(
    String.indexOf(".")(name),
    Option.map((dot) => String.slice(dot)(name)),
    Option.flatMap(Schema.decodeOption(Extension)),
  );

/** A time zone by its name in the IANA database, such as `Asia/Kolkata`. */
export const ZoneName = Schema.String.check(
  Schema.makeFilter((name) => Option.isSome(DateTime.zoneMakeNamed(name)), expects("zone")),
);
