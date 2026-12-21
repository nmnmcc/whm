/** Custom fields in forms, each with the control that its kind of value needs, and what is kept of them. */
import { Array, Match, Option, pipe, Predicate, Redacted, Schema, Struct } from "effect";
import type { Html } from "effect/ui/html";

import type { AskedField, Choice, FilledField, Question } from "#domain/CustomFields";
import { CountryCode } from "#domain/Text";
import { countries } from "#localization/Names";

import { PlaceForm } from "./Address.ts";
import type { Fields, Labelled } from "./Fields.ts";
import * as Form from "./Form.ts";
import type { Wording } from "./Words.ts";

type Asked = typeof Question.Encoded;

/** What a choice says to people: its text, or else its value. */
const choiceLabel = (words: Wording, { text, value }: Choice): string =>
  Struct.keys(text).length > 0 ? words.translate(text) : value;

const labelledBy = (words: Wording, { description, name }: AskedField): Labelled => {
  const hint = words.translate(description);
  return { label: words.translate(name), hint: hint === "" ? undefined : hint };
};

/** Nothing chosen is an empty text in what a form holds of a choice. */
const chosen = <Whole>(cell: Form.Cell<string, Whole>): Form.Cell<string | null, Whole> => ({
  path: cell.path,
  value: cell.value === "" ? null : cell.value,
  set: (next) => cell.set(next ?? ""),
});

/** Asks the custom fields of a form, in their order. */
export const QuestionFields = <M, Whole extends object>(
  h: Html.H<M>,
  words: Wording,
  fields: Fields<M, Whole>,
  cell: Form.Cell<ReadonlyArray<Asked>, Whole>,
  asked: ReadonlyArray<AskedField>,
) =>
  Array.flatMap(Form.entriesOf(cell), (each) =>
    pipe(
      Array.findFirst(asked, ({ key }) => key === each.value.key),
      Option.match({
        onNone: () => [],
        onSome: (field) => [QuestionField(h, words, fields, each, field)],
      }),
    ),
  );

/** Asks one custom field with the control of its kind. What is wrong with it is told at the path of its value. */
export const QuestionField = <M, Whole extends object>(
  h: Html.H<M>,
  words: Wording,
  fields: Fields<M, Whole>,
  each: Form.Cell<Asked, Whole>,
  field: AskedField,
) => {
  const labelled = labelledBy(words, field);
  const path = `${each.path}.value`;
  return Match.valueTags(each.value, {
    Tick: (question) =>
      fields.checkbox({ path, value: question.value, set: (value) => each.set({ ...question, value }) }, labelled),
    Secret: (question) =>
      fields.secret(
        {
          path,
          value: Redacted.value(question.value) === "" ? undefined : question.value,
          set: (value) => each.set({ ...question, value: value ?? Redacted.make("") }),
        },
        // That there is one matters more than what it is for.
        { ...labelled, hint: question.isStored ? undefined : labelled.hint, isStored: question.isStored },
      ),
    Text: (question) => {
      const text: Form.Cell<string, Whole> = {
        path,
        value: question.value,
        set: (value) => each.set({ ...question, value }),
      };
      return Match.valueTags(question.shape, {
        Line: () => fields.text(text, labelled),
        Lines: () => fields.area(text, { ...labelled, rows: 3 }),
        Link: () => fields.text(text, { ...labelled, type: "url" }),
        Choice: ({ choices }) =>
          fields.optionalSelect(chosen(text), {
            none: words.messages.common.notGiven,
            ...labelled,
            options: Array.map(choices, (choice) => ({ value: choice.value, label: choiceLabel(words, choice) })),
          }),
        Country: () =>
          PlaceForm(h, {
            props: { country: Option.none(), language: words.language },
            view: ({ codes }) =>
              fields.optionalSelect(chosen(text), {
                none: words.messages.common.notGiven,
                ...labelled,
                options: countries(words.format, codes),
              }),
          }),
      });
    },
  });
};

/** What a form holds of its questions once they are saved: a password that was typed is not kept. */
export const withoutSecrets = (questions: ReadonlyArray<Asked>): ReadonlyArray<Asked> =>
  Array.map(questions, (question) =>
    question._tag === "Secret" ? { ...question, value: Redacted.make("") } : question,
  );

/** What is kept of a field, as people read it. Nothing stands for what is empty. */
export const keptText = (words: Wording, { shape, value }: FilledField): string => {
  const { common } = words.messages;
  if (typeof value === "boolean") return value ? common.yes : "";
  // A password is never shown again: it is only told that there is one.
  if (typeof value === "object") return value.isStored ? "••••••••" : "";
  if (value === "") return "";
  if (shape._tag === "Country" && Schema.is(CountryCode)(value)) return words.format.country(value);
  if (shape._tag === "Choice") {
    return pipe(
      Array.findFirst(shape.choices, (choice) => choice.value === value),
      Option.match({ onNone: () => value, onSome: (choice) => choiceLabel(words, choice) }),
    );
  }
  return value;
};

/** The facts of what is kept of fields, by their names, as `Facts` shows them. */
export const keptFacts = (
  words: Wording,
  filled: ReadonlyArray<FilledField>,
): ReadonlyArray<readonly [name: string, value: string]> =>
  Array.map(filled, (field) => [words.translate(field.name), keptText(words, field)]);

/** The same for staff, with a way to see each password that is stored. */
export const keptFactsWith = <Field extends FilledField, Shown>(
  words: Wording,
  filled: ReadonlyArray<Field>,
  password: (field: Field) => Shown,
): ReadonlyArray<readonly [name: string, value: string | Shown]> =>
  Array.map(filled, (field) => [
    words.translate(field.name),
    Predicate.isObject(field.value) && field.value.isStored ? password(field) : keptText(words, field),
  ]);
