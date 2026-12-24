/**
 * The rules for custom fields that read patterns: what the answers have to be,
 * in the form of whoever fills them in and at the server alike, and which
 * patterns a field can have. The engine for patterns is a tenth of what a page
 * has to load before it does anything. So this module is for the server and for
 * what is loaded with the pages that need it, and the contract of the API does
 * without.
 */
import { Array, Match, Option, pipe, Redacted, Result, Schema, type SchemaAST, type SchemaIssue, Struct } from "effect";
import { RE2JS } from "re2js";

import { answersOf, FieldInput, NewField, Question, type Shape } from "./CustomFields.ts";
import { expects } from "./Problem.ts";
import { Notes, OptionalLine } from "./Text.ts";

/**
 * Patterns are read by RE2, which takes time in proportion to the text that it
 * reads, and at most a moment for each step of the pattern at each character.
 * So a pattern has a number of steps that no value can keep a server busy
 * with: one of 500 characters could have a hundred thousand. The same engine
 * checks in the browser, so both agree.
 */
const mostSteps = 1000;
const compiled = new Map<string, Option.Option<RE2JS>>();

const compile = (source: string): Option.Option<RE2JS> => {
  const known = compiled.get(source);
  if (known !== undefined) return known;
  if (compiled.size >= 200) compiled.clear();
  const made = pipe(
    Result.try(() => RE2JS.compile(source)),
    Option.getSuccess,
    Option.filter((expression) => expression.programSize() <= mostSteps),
  );
  compiled.set(source, made);
  return made;
};

/** Whether a whole text is as a pattern describes it. */
const isMatch = (pattern: string, text: string): boolean =>
  Option.exists(compile(pattern), (expression) => expression.testExact(text));

const readable = Schema.makeFilter(
  (shape: Shape) =>
    !("pattern" in shape) || shape.pattern === null || Option.isSome(compile(shape.pattern))
      ? undefined
      : { path: ["pattern"], issue: "unreadable" },
  expects("pattern"),
);

/** A field whose pattern can be read, if it has one. No other is kept. */
export const SoundField = FieldInput.mapFields(Struct.evolve({ shape: (shape) => shape.check(readable) }), {
  // They compare fields with each other, and none of them has another type now.
  unsafePreserveChecks: true,
}).pipe(Schema.brand("SoundField"));
export type SoundField = typeof SoundField.Type;

/** The same of one that is added. */
export const NewSoundField = NewField.mapFields(Struct.evolve({ shape: (shape) => shape.check(readable) }), {
  unsafePreserveChecks: true,
}).pipe(Schema.brand("SoundField"));

const matching = (pattern: string | null) =>
  Schema.makeFilter(
    (text: string) => text === "" || pattern === null || isMatch(pattern, text),
    expects("field_pattern"),
  );

const isWebAddress = (text: string) => /^https?:\/\//i.test(text) && URL.canParse(text);

/** What the text of a value has to be. Empty is always allowed here, as being required is a rule of its own. */
const textOf = (shape: Exclude<Shape, { readonly _tag: "Tick" }>): Schema.Codec<string> =>
  Match.valueTags(shape, {
    Line: ({ most, pattern }): Schema.Codec<string> => OptionalLine.check(Schema.isMaxLength(most), matching(pattern)),
    Lines: ({ pattern }) => Notes.check(Schema.isMaxLength(10_000), matching(pattern)),
    Password: ({ pattern }) => Schema.String.check(Schema.isMaxLength(500), matching(pattern)),
    Link: () =>
      Schema.String.check(
        Schema.isMaxLength(2000),
        Schema.makeFilter((text: string) => text === "" || isWebAddress(text), expects("web_address")),
      ),
    Choice: ({ choices }) => {
      const values = Array.map(choices, ({ value }) => value);
      return Schema.String.check(
        Schema.makeFilter((text: string) => text === "" || Array.contains(values, text), expects("choice")),
      );
    },
    Country: () => Schema.String.check(Schema.isPattern(/^([A-Z]{2})?$/, expects("country"))),
  });

const filled = Schema.String.check(Schema.isNonEmpty());
/** A box that has to be ticked. */
export const Ticked = Schema.Boolean.check(Schema.makeFilter((isTicked: boolean) => isTicked, expects("confirmed")));

/** The text of a value that another field depends on. */
const textIn = (question: Question): string => (question._tag === "Text" ? question.value : "");

/** Whether a question has to be answered, which may depend on the answers to others. */
const isRequired = (question: Question, questions: ReadonlyArray<Question>): boolean => {
  const { required } = question;
  if (required === "never") return false;
  if (required === "always") return true;
  return pipe(
    Array.findFirst(questions, ({ key }) => key === required.when),
    Option.exists((other) => Array.contains(required.is, textIn(other))),
  );
};

const issueOf = <A>(
  schema: Schema.Codec<A>,
  value: A,
  options: SchemaAST.ParseOptions,
): ReadonlyArray<SchemaIssue.Issue> =>
  Result.match(Schema.decodeResult(schema)(value, options), { onFailure: ({ issue }) => [issue], onSuccess: () => [] });

/** What is wrong with the answer to a question. */
const wrongWith = (
  question: Question,
  questions: ReadonlyArray<Question>,
  options: SchemaAST.ParseOptions,
): ReadonlyArray<SchemaIssue.Issue> => {
  const needed = isRequired(question, questions);
  return Match.valueTags(question, {
    Tick: ({ value }) => (needed ? issueOf(Ticked, value, options) : []),
    Secret: ({ isStored, shape, value }) => {
      const typed = Redacted.value(value);
      // What is wrong with a secret is told without the secret.
      return needed && typed === "" && !isStored
        ? issueOf(filled, "", options)
        : issueOf(textOf(shape), typed, options);
    },
    Text: ({ shape, value }) =>
      needed && value === "" ? issueOf(filled, "", options) : issueOf(textOf(shape), value, options),
  });
};

/** The questions of a form, which have to be answered as their rules say, each at its own place. */
export const Questions = Schema.Array(Question).check(
  // The answers are checked as the whole is, so that a form is told what each of them lacks.
  Schema.makeFilter((questions: ReadonlyArray<Question>, _, options) =>
    Array.flatMap(questions, (question, index) =>
      Array.map(wrongWith(question, questions, options), (issue) => ({ path: [index, "value"], issue })),
    ),
  ),
);

/** What a form holds that sends answers to fields: their questions in their place, which carry the rules. */
export const withQuestions = <Fields extends Schema.Struct.Fields>(fields: Fields) =>
  Schema.Struct({ ...Struct.omit(fields, ["answers"]), questions: Questions });

/** What such a form sends. */
export const withAnswers = <A extends { readonly questions: ReadonlyArray<Question> }>({ questions, ...rest }: A) => ({
  ...rest,
  answers: answersOf(questions),
});
