/** Custom fields in forms, each with the control that its kind of value needs, and what is kept of them. */
import { Array, Match, Option, pipe, Predicate, Redacted } from "effect";
import type { Html } from "effect/ui/html";

import { type AskedField, type FilledField, type Question, shownOf } from "#domain/CustomFields";
import { countries } from "#localization/Names";
import { choiceLabel, shownText } from "#localization/Shown";

import { PlaceForm } from "./Address.ts";
import type { Fields, Labelled } from "./Fields.ts";
import * as Form from "./Form.ts";
import type { Wording } from "./Words.ts";

type Asked = typeof Question.Encoded;

const labelledBy = (words: Wording, { description, name, required }: AskedField): Labelled => {
  const hint = words.translate(description);
  return { label: words.translate(name), hint: hint === "" ? undefined : hint, isDemanded: required === "always" };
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
  // A password is never shown again: it is only told that there is one.
  if (Predicate.isObject(value)) return value.isStored ? "••••••••" : "";
  return Option.match(shownOf(shape, value), { onNone: () => "", onSome: (shown) => shownText(words, shown) });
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

/**
 * The same facts for a part of a page that is about nothing else. `Facts` leaves out what is empty, but here it has to be
 * told that nobody has filled in a field, or else a part with none filled in would stand there without a word.
 */
export const withGaps = <Shown>(
  { messages: { common } }: Wording,
  facts: ReadonlyArray<readonly [name: string, value: string | Shown]>,
): ReadonlyArray<readonly [name: string, value: string | Shown]> =>
  Array.map(facts, ([name, value]) => [name, value === "" ? common.notGiven : value]);
