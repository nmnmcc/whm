/**
 * What a registry asks of a domain beside its contacts, such as the legal form
 * of the registrant or why they may have a name below the extension. The
 * registrar says what is asked for each of its extensions, and what is filled
 * in is kept with the domain. They are custom fields, so the same rules hold
 * in every form and at the server.
 */
import { Array, Option, Record, Redacted, Schema } from "effect";

import {
  AskedField,
  FieldKey,
  type Kept,
  type Printed,
  printedOf,
  type Question,
  questionOf,
  Shape,
} from "./CustomFields.ts";

/** What a registry may ask. None of it is a secret, as registries publish much of what they are given. */
export const RegistryShape = Schema.Union([
  Shape.cases.Line,
  Shape.cases.Choice,
  Shape.cases.Tick,
  Shape.cases.Country,
]);
export type RegistryShape = typeof RegistryShape.Type;

export const RegistryField = Schema.Struct({
  ...AskedField.fields,
  shape: RegistryShape,
  /** Whether a change reaches the registry while the domain is registered. Otherwise it keeps what it was told first. */
  isChangeable: Schema.Boolean,
});
export type RegistryField = typeof RegistryField.Type;

/**
 * What was filled in for a domain, by the keys of the fields. Nothing is kept
 * of an empty text, but a tick is kept either way: some registries take a no
 * as an answer, and what is not kept stays as the registry has it.
 */
export const RegistryValues = Schema.Record(FieldKey, Schema.Union([Schema.String, Schema.Boolean]));
export type RegistryValues = typeof RegistryValues.Type;

/** A field with what a domain has of it. */
export const FilledRegistryField = Schema.Struct({
  ...RegistryField.fields,
  value: Schema.Union([Schema.String, Schema.Boolean]),
});
export type FilledRegistryField = typeof FilledRegistryField.Type;

type Given = string | boolean | Redacted.Redacted;

const keptOf = (given: Given | undefined): Kept | undefined =>
  Redacted.isRedacted(given) ? Redacted.value(given) : given;

/** What a form asks of the fields, with what was filled in already, whether it was kept or only answered. */
export const questionsWith = (
  fields: ReadonlyArray<AskedField>,
  given: Readonly<Record<string, Given>>,
): ReadonlyArray<Question> => Array.map(fields, (field) => questionOf(field, keptOf(given[field.key])));

/** What is kept of the answers to the questions. */
export const valuesOf = (questions: ReadonlyArray<Question>): RegistryValues =>
  Record.fromEntries(
    Array.flatMap(questions, (question): ReadonlyArray<readonly [FieldKey, string | boolean]> =>
      question._tag === "Secret" || question.value === "" ? [] : [[question.key, question.value]],
    ),
  );

/** What people read of answers that are not kept with anything yet. A password is not among it. */
export const answersIn = (
  fields: ReadonlyArray<AskedField>,
  given: Readonly<Record<string, Given>> = {},
): ReadonlyArray<Printed> => {
  const values = valuesOf(questionsWith(fields, given));
  return Array.getSomes(
    Array.map(fields, (field) => Option.flatMap(Record.get(values, field.key), (value) => printedOf(field, value))),
  );
};

/** The fields with the values of a domain. */
export const filledWith = (
  fields: ReadonlyArray<RegistryField>,
  values: RegistryValues,
): ReadonlyArray<FilledRegistryField> =>
  Array.map(fields, (field) => ({ ...field, value: values[field.key] ?? (field.shape._tag === "Tick" ? false : "") }));
