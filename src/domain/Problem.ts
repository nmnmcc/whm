/**
 * What is wrong with something that was filled in. The checks of the schemas
 * say it in a form that every language can put into words, so that the rules
 * for a form are written down once.
 */
import { Array, Match, Option, pipe, Redacted, Schema, type SchemaAST, type SchemaIssue } from "effect";

/** Shapes that a check expects, with the words for programs that call the API. */
const shapes = {
  area_with_country: "a country for the area",
  cart_filled: "something to order",
  cart_small: "at most 50 items",
  country: "a country",
  currency: "a currency code of three capitals",
  date: "a date written YYYY-MM-DD",
  email: "an e-mail address",
  end_after_start: "an end after the beginning",
  extension: "a domain extension such as .com",
  file_extension: "a file extension such as .pdf",
  host: "a name such as example.com",
  maximum_after_minimum: "a maximum that is not less than the minimum",
  not_zero: "an amount other than zero",
  phone: "a telephone number that begins with + and the country calling code",
  promotion_code: "letters, digits, hyphens and underscores",
  readable: "well-formed text",
  share: "a share of at most all",
  single_line: "a single line",
  slug: "letters, digits and hyphens",
  some_language: "a text in at least one language",
  some_text: "some text",
  termination_after_suspension: "a termination that follows a suspension",
  totp_code: "a code of six digits",
  totp_secret: "a secret that whm proposed",
  unique: "each only once",
  zone: "the name of a time zone",
} as const;
export type Shape = keyof typeof shapes;

export type Problem =
  | { readonly _tag: "Missing" }
  | { readonly _tag: "TooShort"; readonly least: number }
  | { readonly _tag: "TooLong"; readonly most: number }
  | { readonly _tag: "TooFew"; readonly least: number }
  | { readonly _tag: "TooMany"; readonly most: number }
  | { readonly _tag: "TooSmall"; readonly least: number }
  | { readonly _tag: "OutOfRange"; readonly least: number; readonly most: number }
  | { readonly _tag: "NotPositive" }
  | { readonly _tag: "NotWhole" }
  | { readonly _tag: "Misshapen"; readonly shape: Shape }
  /** It is nothing that could be meant here. */
  | { readonly _tag: "Unknown" };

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

/** Checks a secret from outside: what is wrong within one is never told. */
export const secretly = (isRight: (text: string) => boolean, annotations: Schema.Annotations.Filter) =>
  Schema.makeFilter((secret: Redacted.Redacted) => isRight(Redacted.value(secret)), annotations);

const missing: Problem = { _tag: "Missing" };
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

/** Nothing was filled in: an empty text, or no number in the field for one. */
const isBlank = (input: unknown): boolean =>
  input === "" ||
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

const collect = (issue: SchemaIssue.Issue, path: string): ReadonlyArray<readonly [string, Problem]> => {
  if ("input" in issue && isBlank(issue.input)) return [[path, missing]];
  switch (issue._tag) {
    case "Pointer":
      return collect(issue.issue, Array.join(Array.map(path === "" ? issue.path : [path, ...issue.path], String), "."));
    case "Composite":
      return Array.flatMap(issue.issues, (each) => collect(each, path));
    case "AnyOf":
      // What fits none of several forms is told what keeps it from the first that says so.
      return pipe(
        Array.flatMap(issue.issues, (each) => collect(each, path)),
        Array.head,
        Option.match({ onNone: () => [[path, unknown]], onSome: Array.of }),
      );
    case "Encoding":
      return collect(issue.issue, path);
    case "Filter":
      return [
        [
          path,
          pipe(
            ofCheck(issue.filter),
            Option.map((problem) => (Array.isArray(issue.input) ? ofList(problem) : problem)),
            Option.getOrElse(() => unknown),
          ),
        ],
      ];
    case "MissingKey":
      return [[path, missing]];
    default:
      return [[path, unknown]];
  }
};

export const ofIssue = (issue: SchemaIssue.Issue): Problems => new Map(Array.reverse(collect(issue, "")));
