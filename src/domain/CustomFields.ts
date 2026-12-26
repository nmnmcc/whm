/**
 * Custom fields: what the operator asks of customers besides their profile,
 * at the order of a product and in the tickets of a department, and what a
 * registry asks for a domain. A field says what its value has to be, and the
 * same checks hold in the form of whoever fills it in and at the server.
 */
import { Array, Match, Option, pipe, Predicate, Record, Redacted, Schema, String, Struct } from "effect";

import { DepartmentId, FieldId, ProductId } from "./Ids.ts";
import { expects, fitting } from "./Problem.ts";
import { CountryCode, Line } from "./Text.ts";
import { inEach, TranslatedLine, TranslatedNotes } from "./Translated.ts";
import { normalized } from "./Unicode.ts";

const longestKey = 40;
const keyed = Schema.String.check(
  Schema.isPattern(new RegExp(`^[a-z][a-z0-9_]{0,${longestKey - 1}}$`), expects("field_key")),
);

/** How a field is named in placeholders, for modules and in the API, such as `tax_office`. */
export const FieldKey = keyed.pipe(Schema.brand("FieldKey"));
export type FieldKey = typeof FieldKey.Type;

/** A key like another one that none of the `taken` is, such as `server_2`. */
export const otherKey = (key: FieldKey, taken: ReadonlyArray<string>, number = 2): FieldKey => {
  const end = `_${number}`;
  const next = FieldKey.make(`${String.takeLeft(key, longestKey - end.length)}${end}`);
  return Array.contains(taken, next) ? otherKey(key, taken, number + 1) : next;
};

/**
 * A regular expression in the syntax of RE2, which a whole value has to match. One that cannot be read is refused when
 * the field is saved.
 */
export const Pattern = Schema.String.check(Schema.isNonEmpty(), Schema.isMaxLength(500));

/** A choice: what is kept, as modules and registries know it, and what people read if that is something else. */
export const Choice = Schema.Struct({ value: Line, text: inEach(Line) });
export type Choice = typeof Choice.Type;

const Choices = Schema.NonEmptyArray(Choice).check(
  Schema.makeFilter(
    (choices: ReadonlyArray<Choice>) =>
      Array.dedupe(Array.map(choices, ({ value }) => value)).length === choices.length,
    expects("unique"),
  ),
);

/** How long a line can be at most. */
export const longest = 500;

/** What a value is, and what it has to be. */
export const Shape = Schema.TaggedUnion({
  /** One line, as long as `most` characters at most, and as its pattern says if it has one. */
  Line: { most: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: longest })), pattern: Schema.NullOr(Pattern) },
  /** Several lines. */
  Lines: { pattern: Schema.NullOr(Pattern) },
  /** The address of a page on the web. */
  Link: {},
  /** A secret, which is sealed, and never shown again. */
  Password: { pattern: Schema.NullOr(Pattern) },
  /** One of the choices. */
  Choice: { choices: Choices },
  /** Yes or no. */
  Tick: {},
  /** A country, by its code. */
  Country: {},
});
export type Shape = typeof Shape.Type;

/** Whether a field has to be filled in. */
export const Requirement = Schema.Union([
  Schema.Literals(["never", "always"]),
  /** As soon as another field has one of these values, as a registry asks for the number of a company only of companies. */
  Schema.Struct({ when: FieldKey, is: Schema.NonEmptyArray(Schema.String) }),
]);
export type Requirement = typeof Requirement.Type;

const textual = Schema.Union([
  Shape.cases.Line,
  Shape.cases.Lines,
  Shape.cases.Link,
  Shape.cases.Choice,
  Shape.cases.Country,
]);

const asked = { key: FieldKey, required: Requirement };

/** What a form holds of a field: its rules, and what was filled in. */
export const Question = Schema.TaggedUnion({
  Text: { ...asked, shape: textual, value: Schema.String },
  Tick: { ...asked, value: Schema.Boolean },
  /** A password that was typed, which is nothing as long as the one that is stored shall stay. */
  Secret: { ...asked, shape: Shape.cases.Password, value: Schema.Redacted(Schema.String), isStored: Schema.Boolean },
});
export type Question = typeof Question.Type;

/**
 * The answers that a form sends, by the keys of their fields. Every text is a
 * secret until the server knows which fields are passwords. An empty text
 * removes a value; a password that is left out stays as it is.
 */
export const Answers = Schema.Record(keyed, Schema.Union([Schema.Boolean, Schema.Redacted(Schema.String)]));
export type Answers = typeof Answers.Type;

/** What a form sends of the questions that were answered. */
export const answersOf = (questions: ReadonlyArray<Question>): Answers =>
  Record.fromEntries(
    Array.flatMap(questions, (question) =>
      Match.valueTags(question, {
        Tick: ({ key, value }): ReadonlyArray<readonly [string, boolean | Redacted.Redacted]> => [[key, value]],
        Secret: ({ key, value }) => (Redacted.value(value) === "" ? [] : [[key, value] as const]),
        Text: ({ key, value }) => [[key, Redacted.make(value)] as const],
      }),
    ),
  );

/** Whose fields they are. */
export const FieldOwner = Schema.TaggedUnion({
  /** Every customer has them. */
  Customers: {},
  /** Asked when the product is ordered, and kept with the service. */
  Product: { productId: ProductId },
  /** Asked when a ticket is opened there, and kept with the ticket. */
  Department: { departmentId: DepartmentId },
});
export type FieldOwner = typeof FieldOwner.Type;

/** What staff can change of a field. Its key and its owner stay, as programs and texts name it by them. */
export const FieldInput = Schema.Struct({
  name: TranslatedLine,
  /** What helps to fill it in, shown below it. */
  description: TranslatedNotes,
  shape: Shape,
  /** Only staff see and change it. */
  staffOnly: Schema.Boolean,
  /** Customers cannot leave it empty. Staff can, as they may not know it yet. */
  required: Schema.Boolean,
  /** Asked when customers sign up or order, and not only later. Every field of a department is asked with a ticket. */
  asked: Schema.Boolean,
  /** Printed on invoices, with the customer or with the line of the service. */
  onInvoice: Schema.Boolean,
  /** The answer to how a customer has found the operator, which the report of customers counts. */
  origin: Schema.Boolean,
  /** One that is off is asked and shown nowhere. What was filled in is kept, and is there again once it is on. */
  enabled: Schema.Boolean,
}).check(
  fitting("required", "seen_by_customers", ({ required, staffOnly }) => !(required && staffOnly)),
  // What is printed on invoices or counted in a report is shown, and a password never is.
  fitting("onInvoice", "shown_not_secret", ({ onInvoice, shape }) => !onInvoice || shape._tag !== "Password"),
  fitting("origin", "shown_not_secret", ({ origin, shape }) => !origin || shape._tag !== "Password"),
);
export type FieldInput = typeof FieldInput.Type;

/** A field that is added. It stands behind the others of its owner. */
export const NewField = FieldInput.mapFields(Struct.assign({ key: FieldKey, owner: FieldOwner }), {
  // They compare fields with each other that are the same here.
  unsafePreserveChecks: true,
});
export type NewField = typeof NewField.Type;

/** A field as staff see it, with how much it is used. */
export const FieldView = Schema.Struct({
  ...NewField.fields,
  id: FieldId,
  /** The name of the product or of the department. */
  ownerName: Schema.NullOr(TranslatedLine),
  /** How many customers, services or tickets have a value of it. As long as there is one, the kind of the field stays. */
  filled: Schema.Int,
  /** How many there are in all that could have one. */
  among: Schema.Int,
  /** How many have each of the choices, by its value. One that nobody has is not there. */
  chosen: Schema.Record(Schema.String, Schema.Int),
});
export type FieldView = typeof FieldView.Type;

/** The key that a name makes, as far as it is written in Latin letters. */
export const keyOf = (name: string): string =>
  pipe(
    normalized("NFKD")(name),
    // A letter such as ß is only in capitals one that is there without an accent.
    String.toUpperCase,
    String.toLowerCase,
    String.replaceAll(/\p{M}+/gu, ""),
    String.replaceAll(/[^a-z0-9]+/g, "_"),
    String.replaceAll(/^[0-9_]+/g, ""),
    String.slice(0, 40),
    String.replaceAll(/_$/g, ""),
  );

/** A field as those see it who fill it in. */
export const AskedField = Schema.Struct({
  key: FieldKey,
  name: TranslatedLine,
  description: TranslatedNotes,
  shape: Shape,
  required: Requirement,
});
export type AskedField = typeof AskedField.Type;

/** What is kept of a field. A password is never shown again: it is only told that there is one. */
export const Kept = Schema.Union([Schema.String, Schema.Boolean, Schema.Struct({ isStored: Schema.Boolean })]);
export type Kept = typeof Kept.Type;

/** A field with what is kept of it. */
export const FilledField = Schema.Struct({ ...AskedField.fields, value: Kept });
export type FilledField = typeof FilledField.Type;

/**
 * What people read of a value, whatever their language: what was written, one
 * of the choices with its texts, a country, or that a box is ticked.
 */
export const Shown = Schema.TaggedUnion({
  Written: { text: Schema.String },
  Chosen: Choice.fields,
  Country: { country: CountryCode },
  Ticked: {},
});
export type Shown = typeof Shown.Type;

/** A field as an invoice prints it: its name and its value, in every language in which the operator wrote them. */
export const Printed = Schema.Struct({ name: TranslatedLine, value: Shown });
export type Printed = typeof Printed.Type;

/** What people read of a value that is kept. What is empty and a box that is not ticked are nothing to read. */
export const shownOf = (shape: Shape, value: string | boolean): Option.Option<Shown> => {
  if (value === "" || value === false) return Option.none();
  if (value === true) return Option.some({ _tag: "Ticked" });
  if (shape._tag === "Country" && Schema.is(CountryCode)(value)) {
    return Option.some({ _tag: "Country", country: value });
  }
  if (shape._tag === "Choice") {
    const choice = Array.findFirst(shape.choices, (each) => each.value === value);
    // A choice that is gone since is known by its value.
    return Option.some({ _tag: "Chosen", value, text: Option.isSome(choice) ? choice.value.text : {} });
  }
  return Option.some({ _tag: "Written", text: value });
};

/** A field as it is printed with a value of it, if there is anything to read of that. */
export const printedOf = ({ name, shape }: Pick<AskedField, "name" | "shape">, value: string | boolean) =>
  Option.map(shownOf(shape, value), (shown): Printed => ({ name, value: shown }));

/** What a form asks of a field, with what is kept of it already. */
export const questionOf = ({ key, required, shape }: AskedField, kept?: Kept): Question => {
  if (shape._tag === "Tick") return { _tag: "Tick", key, required, value: kept === true };
  if (shape._tag === "Password") {
    const isStored = Predicate.isObject(kept) && kept.isStored;
    return { _tag: "Secret", key, required, shape, value: Redacted.make(""), isStored };
  }
  return { _tag: "Text", key, required, shape, value: Predicate.isString(kept) ? kept : "" };
};

/** The questions that a form asks of fields, with what is kept of them already. */
export const questionsOf = (fields: ReadonlyArray<FilledField>): ReadonlyArray<Question> =>
  Array.map(fields, (field) => questionOf(field, field.value));

/**
 * Values that the address of a page gives, each as `key:value`, such as
 * `tax_office:Berlin`, so that a link can fill in what its reader is known
 * to answer. A box is ticked by any value. A password is never taken from an
 * address, which others read.
 */
export const Given = Schema.String.check(Schema.isMaxLength(longest + 41));

/** The questions that a form asks of fields that are new, with what the address of the page gives. */
export const givenTo = (fields: ReadonlyArray<AskedField>, given: ReadonlyArray<string>): ReadonlyArray<Question> =>
  Array.map(fields, (field) => {
    const prefix = `${field.key}:`;
    const value = Array.findFirst(given, String.startsWith(prefix)).pipe(Option.map(String.slice(prefix.length)));
    return questionOf(field, field.shape._tag === "Tick" ? Option.isSome(value) : Option.getOrElse(value, () => ""));
  });
