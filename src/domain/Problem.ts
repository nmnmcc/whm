/**
 * What is wrong with something that was filled in. The checks of the schemas
 * say it in a form that every language can put into words, so that the rules
 * for a form are written down once.
 */
import { Array, Match, Option, pipe, Redacted, Schema, SchemaAST, type SchemaIssue, Struct } from "effect";

/** Shapes that a check expects, with the words for programs that call the API. */
const shapes = {
  account_number: "an account number of 4 to 8 digits",
  alias_alone: "an alias (CNAME) without other records for the same name",
  affiliate_code: "3 to 20 characters, only a to z and digits",
  area_with_country: "a country for the area",
  cart_filled: "something to order",
  erased_after: "a day that is not before the account closes",
  cart_small: "at most 200 domains, and 50 other things",
  clock_time: "a time written HH:MM",
  confirmed: "a confirmation",
  color: "a colour such as #0a6549",
  country: "a country",
  currency: "a currency code of three capitals",
  data_parts: "names of parts of the data of a customer, between commas",
  date: "a date written YYYY-MM-DD",
  document_name: "a name with {{number}}, and otherwise only {{title}}, {{date}} and {{company}}",
  email: "an e-mail address",
  end_after_start: "an end after the beginning",
  bucket: "the name of a bucket, of letters, digits, dots, hyphens and underscores",
  extension: "a domain extension such as .com",
  choice: "one of the choices",
  field_key: "a name of small letters, digits and underscores that begins with a letter, such as tax_office",
  field_pattern: "a value as the description of the field asks for",
  pattern: "a regular expression in the syntax of RE2, without back-references and look-around",
  seen_by_customers: "a field that customers see, as only they are asked to fill it in",
  shown_not_secret: "a field other than a password, as passwords are never shown",
  file_extension: "a file extension such as .pdf",
  file_size: "a file that is not larger than what is accepted",
  file_type: "a file of a type that is accepted",
  host: "a name such as example.com",
  iban: "an IBAN with the right check digits",
  idn_language: "a language only for a new name in other letters than a to z",
  host_key: "a fingerprint such as SHA256: followed by 43 characters of Base64",
  certificate_fingerprint: "a SHA-256 fingerprint of 32 pairs of hexadecimal digits with colons between them",
  key_digest: "a digest of 20 to 64 bytes, each as two digits from 0 to 9 and A to F",
  ip_address: "an IP address such as 203.0.113.10",
  ipv4_address: "an IPv4 address such as 203.0.113.10",
  ipv6_address: "an IPv6 address such as 2001:db8::10",
  mail_read: "an account from which mails can be read",
  mail_sent: "an account through which mails can be sent",
  mailbox: "what stands before the @ of an e-mail address, or *",
  mailbox_name: "what stands before the @ of an e-mail address",
  registry_tag: "a tag such as EXAMPLE-TAG",
  secure_address: "a web address that begins with https://",
  measurement_id: "an ID such as G-ABC123DEF4",
  month: "a month such as 2027-04",
  maximum_after_minimum: "a maximum that is not less than the minimum",
  network: "an IP address or a network such as 203.0.113.0/24",
  not_zero: "an amount other than zero",
  number_format: "{NUMBER} once, and nothing in braces but {YEAR}, {MONTH} and {DAY}",
  number_formats: "another format than other documents have",
  number_pattern: "letters, digits and hyphens with {{number}} or {{code}}",
  once_at_a_server: "an event at a server that does not repeat, as customers read of nothing else",
  one_day: "an end at most a day after the beginning",
  number_period: "{YEAR} if numbers begin anew, and {MONTH} if they do so each month",
  one_file: "a single file",
  phone: "a telephone number as it is dialled in the country of the address, or with + and the country calling code",
  promotion_code: "letters, digits, hyphens and underscores",
  readable: "well-formed text",
  recovery_code: "a recovery code",
  return_address: "an https address without #, or one with http on the same computer",
  rising_steps: "steps of which the first begins at 0 and each other one beyond the one before",
  same_length: "account numbers that all have the same length",
  script: "code without <script> around it",
  second_code: "a code of six digits or a recovery code",
  share: "a share of at most all",
  single_line: "a single line",
  ssh_key: "a public SSH key of the kind ssh-ed25519, or ssh-rsa with 2048 bits or more",
  statement_columns: "a column with the day, and one with the amount, or two with what came and what went",
  six_weeks: "a span of at most six weeks",
  slug: "letters, digits and hyphens",
  some_action: "at least one thing to do",
  some_language: "a text in at least one language",
  some_product: "at least one product or add-on",
  some_recipient: "at least one recipient",
  some_report: "at least one report or export",
  some_text: "some text",
  termination_after_suspension: "a termination that follows a suspension",
  terms_accepted: "that the terms are accepted",
  ticket_number: "the number of a ticket, as its mails have it",
  totp_code: "a code of six digits",
  totp_secret: "a secret that wsctl proposed",
  two_decimals: "a number with at most two decimals",
  unique: "each only once",
  whole_account: "the whole account, as some of the permissions are about all of it",
  whole_member_state: "a member state of the European Union, without an area",
  web_address: "a web address such as https://example.com",
  word: "a single word",
  leitweg_id: "a Leitweg-ID with right check digits, such as 04011000-1234512345-06",
  bic: "a BIC of 8 or 11 letters and digits",
  peppol_id: "a Peppol ID of the account for Peppol",
  buyer_reference: "a Leitweg-ID or a buyer reference",
  year: "a year such as 2027",
  zone: "the name of a time zone",
} as const;
export const Shape = Schema.Literals(Struct.keys(shapes));
export type Shape = typeof Shape.Type;

export const Problem = Schema.TaggedUnion({
  Missing: {},
  TooShort: { least: Schema.Finite },
  TooLong: { most: Schema.Finite },
  TooFew: { least: Schema.Finite },
  TooMany: { most: Schema.Finite },
  TooSmall: { least: Schema.Finite },
  OutOfRange: { least: Schema.Finite, most: Schema.Finite },
  NotPositive: {},
  NotWhole: {},
  /** What was written where a number belongs is none. */
  NotNumber: {},
  Misshapen: { shape: Shape },
  /** It is nothing that could be meant here. */
  Unknown: {},
});
export type Problem = typeof Problem.Type;

declare module "effect/Schema" {
  namespace Annotations {
    interface Filter {
      readonly problem?: Problem | undefined;
    }
  }
}

/** Names the shape that a check expects. */
export const expects = (shape: Shape) =>
  ({ expected: shapes[shape], problem: { _tag: "Misshapen", shape } }) satisfies Schema.Annotations.Filter;

/** Checks fields that have to fit each other, and tells what is wrong at the one that people would change. */
export const fitting = <A extends object>(field: keyof A & string, shape: Shape, isRight: (value: A) => boolean) =>
  Schema.makeFilter((value: A) => isRight(value) || { path: [field], issue: shapes[shape] }, expects(shape));

/** Checks a secret from outside: what is wrong within one is never told. */
export const secretly = (isRight: (text: string) => boolean, annotations: Schema.Annotations.Filter) =>
  Schema.makeFilter((secret: Redacted.Redacted) => isRight(Redacted.value(secret)), annotations);

const missing: Problem = { _tag: "Missing" };
const notNumber: Problem = { _tag: "NotNumber" };
const unknown: Problem = { _tag: "Unknown" };

/** The checks of Effect itself, by the name and the limits that they keep. */
const Known = Schema.Union([
  Schema.Struct({
    id: Schema.Literal("effect/schema/isMinLength"),
    payload: Schema.Struct({ minLength: Schema.Finite }),
  }),
  Schema.Struct({
    id: Schema.Literal("effect/schema/isMaxLength"),
    payload: Schema.Struct({ maxLength: Schema.Finite }),
  }),
  Schema.Struct({
    id: Schema.Literal("effect/schema/isBetween"),
    payload: Schema.Struct({ minimum: Schema.Finite, maximum: Schema.Finite }),
  }),
  Schema.Struct({
    id: Schema.Literal("effect/schema/isGreaterThanOrEqualTo"),
    payload: Schema.Struct({ minimum: Schema.Finite }),
  }),
  Schema.Struct({ id: Schema.Literal("effect/schema/isGreaterThan"), payload: Schema.Unknown }),
  Schema.Struct({ id: Schema.Literal("effect/schema/isInt"), payload: Schema.Unknown }),
  Schema.Struct({ id: Schema.Literal("effect/schema/isFinite"), payload: Schema.Unknown }),
  Schema.Struct({ id: Schema.Literal("effect/schema/isUnique"), payload: Schema.Unknown }),
]);

/** What it means that something does not pass a check. Without a name for it, nobody can be told. */
export const ofCheck = ({ annotations }: SchemaAST.Filter<unknown>): Option.Option<Problem> =>
  Option.orElse(Option.fromUndefinedOr(annotations?.problem), () =>
    Option.map(
      Schema.decodeUnknownOption(Known)(annotations?.representation),
      Match.type<typeof Known.Type>().pipe(
        Match.withReturnType<Problem>(),
        Match.discriminatorsExhaustive("id")({
          "effect/schema/isMinLength": ({ payload }) => ({ _tag: "TooShort", least: payload.minLength }),
          "effect/schema/isMaxLength": ({ payload }) => ({ _tag: "TooLong", most: payload.maxLength }),
          "effect/schema/isBetween": ({ payload }) => ({
            _tag: "OutOfRange",
            least: payload.minimum,
            most: payload.maximum,
          }),
          "effect/schema/isGreaterThanOrEqualTo": ({ payload }) => ({ _tag: "TooSmall", least: payload.minimum }),
          "effect/schema/isGreaterThan": () => ({ _tag: "NotPositive" }),
          "effect/schema/isFinite": () => ({ _tag: "NotWhole" }),
          "effect/schema/isInt": () => ({ _tag: "NotWhole" }),
          "effect/schema/isUnique": () => ({ _tag: "Misshapen", shape: "unique" }),
        }),
      ),
    ),
  );

/** Stand for a number in a form as long as none was written, or something that does not read as one. No schema lets them pass. */
export const noNumber = Number.NaN;
export const unreadableNumber = Number.POSITIVE_INFINITY;

/** Nothing was filled in or chosen. */
const isBlank = (input: unknown): boolean =>
  input === "" ||
  input === null ||
  (typeof input === "number" && Number.isNaN(input)) ||
  (Redacted.isRedacted(input) && Redacted.value(input) === "");

/** The same checks keep the limits of a text and of a list, which are not told in the same words. */
const ofList = (problem: Problem): Problem =>
  problem._tag === "TooShort"
    ? problem.least === 1
      ? missing
      : { _tag: "TooFew", least: problem.least }
    : problem._tag === "TooLong"
      ? { _tag: "TooMany", most: problem.most }
      : problem;

/** The problems of a value by the paths to its parts, such as `address.lines.0`. The first one of a part counts. */
export type Problems = ReadonlyMap<string, Problem>;

const within = (path: string, keys: ReadonlyArray<PropertyKey>): string =>
  Array.join(Array.map(path === "" ? keys : [path, ...keys], String), ".");

/** A check of several parts together may say which of them are wrong. */
const placesOf = (issue: SchemaIssue.Issue, path: string): ReadonlyArray<string> =>
  issue._tag === "Pointer"
    ? [within(path, issue.path)]
    : issue._tag === "Composite"
      ? Array.flatMap(issue.issues, (each) => placesOf(each, path))
      : [path];

/** Whether a form has no place for something that is there, so that it cannot be the one that is meant. */
const isAnother = (issue: SchemaIssue.Issue): boolean =>
  issue._tag === "Pointer"
    ? isAnother(issue.issue)
    : issue._tag === "Composite"
      ? Array.some(issue.issues, isAnother)
      : issue._tag === "InvalidType" && SchemaAST.isNever(issue.ast);

const collect = (issue: SchemaIssue.Issue, path: string): ReadonlyArray<readonly [string, Problem]> => {
  if ("input" in issue && isBlank(issue.input)) return [[path, missing]];
  if ("input" in issue && issue.input === unreadableNumber) return [[path, notNumber]];
  switch (issue._tag) {
    case "Pointer":
      return collect(issue.issue, within(path, issue.path));
    case "Composite":
      return Array.flatMap(issue.issues, (each) => collect(each, path));
    case "AnyOf": {
      const forms = Array.filter(issue.issues, (each) => !isAnother(each));
      const problems = Array.flatMap(forms, (each) => collect(each, path));
      // If it is clear which form is meant, such as by its name, everything that is wrong with it counts.
      if (forms.length === 1) return problems;
      // What fits none of several forms is told what keeps it from the first that says so.
      return pipe(Array.head(problems), Option.match({ onNone: () => [[path, unknown]], onSome: Array.of }));
    }
    case "Encoding":
      return collect(issue.issue, path);
    case "Filter":
      return Option.match(ofCheck(issue.filter), {
        // A check of several parts that has no name of its own tells what is wrong with each of them.
        onNone: () => collect(issue.issue, path),
        onSome: (found) => {
          const problem = Array.isArray(issue.input) ? ofList(found) : found;
          return Array.map(placesOf(issue.issue, path), (place) => [place, problem]);
        },
      });
    case "MissingKey":
      return [[path, missing]];
    default:
      return [[path, unknown]];
  }
};

export const ofIssue = (issue: SchemaIssue.Issue): Problems => new Map(Array.reverse(collect(issue, "")));
