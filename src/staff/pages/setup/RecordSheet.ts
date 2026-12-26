/**
 * A mail of wsctl to change: its subject and title, the values that it says, each with its name, the button that leads
 * on, and texts around them. What comes of it is one text, as any other template has.
 */
import { Array, Option, pipe, Predicate, Schema, String, Struct } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Button, IconButton } from "#components/Button";
import { BareSelect, Note } from "#components/Control";
import { Sorting } from "#components/Sorting";
import { Words } from "#components/Words";
import { Language } from "#domain/Language";
import { NamedValue, putTogether, Section, takenApart } from "#domain/MailText";
import { Draft } from "#domain/Message";
import { Variable } from "#domain/Templates";

import { Insertable, MarkedField } from "./MarkedField.ts";

const Written = Schema.toEncoded(Draft);

/** A value in its place, which it keeps while others come and go. */
const Row = Schema.Struct({ id: Schema.Int, ...NamedValue.fields });
type Row = typeof Row.Type;

const Part = Schema.TaggedUnion({
  Values: { id: Schema.Int, rows: Schema.Array(Row) },
  Text: { id: Schema.Int, text: Schema.String },
  Link: { id: Schema.Int },
});
type Part = typeof Part.Type;

/** What somebody has begun to fill in is not in the text yet, so that this has its own memory of the mail. */
const Model = Schema.Struct({
  title: Schema.String,
  parts: Schema.Array(Part),
  /** The number that the next part or value gets. */
  next: Schema.Int,
});
type Model = typeof Model.Type;

const Filled = Schema.Literals(["name", "value"]);

const Message = UiSchema.TaggedEnum({
  /** From elsewhere, such as when somebody goes back to the text of before. */
  Rewritten: {},
  SubjectWritten: { text: Schema.String },
  TitleWritten: { text: Schema.String },
  TextWritten: { part: Schema.Int, text: Schema.String },
  ValueWritten: { part: Schema.Int, row: Schema.Int, field: Filled, text: Schema.String },
  /** Whether a value is there at all times, or only if there is something to say. */
  Shown: { part: Schema.Int, row: Schema.Int, isAlways: Schema.Boolean },
  Moved: { part: Schema.Int, from: Schema.Int, to: Schema.Int },
  RowAdded: { part: Schema.Int },
  RowRemoved: { part: Schema.Int, row: Schema.Int },
  Added: { kind: Schema.Literals(["Values", "Text", "Link"]) },
  Removed: { part: Schema.Int },
});

const Events = UiSchema.TaggedEnum({ Changed: { draft: Written } });

const isBlank = (text: string) => String.trim(text) === "";

const blank: NamedValue = { name: "", value: "", needs: null };

const begin = (text: string): Model => {
  const { sections, title } = takenApart(text);
  const [next, parts] = Array.mapAccum(sections, 0, (id, section): readonly [number, Part] =>
    Section.match(section, {
      Values: ({ values }): readonly [number, Part] => [
        id + 1 + values.length,
        Part.cases.Values.make({ id, rows: Array.map(values, (value, index) => ({ ...value, id: id + 1 + index })) }),
      ],
      Text: ({ text: said }): readonly [number, Part] => [id + 1, Part.cases.Text.make({ id, text: said })],
      Link: (): readonly [number, Part] => [id + 1, Part.cases.Link.make({ id })],
    }),
  );
  return { title, parts, next };
};

const sectionOf = (part: Part): Section =>
  part._tag === "Values" ? { _tag: "Values", values: Array.map(part.rows, Struct.omit(["id"])) } : part;

const textOf = ({ parts, title }: Model, language: Language): string =>
  putTogether({ title, sections: Array.map(parts, sectionOf) }, language);

/** The first variable that a value says, for want of which it can be left out. */
const saidIn = (value: string): string | null =>
  pipe(
    Option.fromNullishOr(/\{\{([\w.]+)\}\}/u.exec(value)),
    Option.flatMapNullishOr(([, name]) => name),
    Option.getOrNull,
  );

/** What it is called on the page, in the language of the reader. */
const Label = Schema.Literals([
  "addValue",
  "always",
  "button",
  "ifGiven",
  "insert",
  "shown",
  "subject",
  "text",
  "title",
  "value",
  "valueName",
  "values",
]);

export const RecordSheet = Html.component({
  name: "RecordSheet",
  props: Schema.Struct({
    draft: Written,
    insertable: Schema.Array(Insertable),
    language: Language,
    /** All that this mail knows. */
    variables: Schema.Array(Variable),
    labels: Schema.Record(Label, Schema.String),
    /** The names of both texts within their form. */
    paths: Schema.Struct({ subject: Schema.String, body: Schema.String }),
    /** What the button says that leads on, if there is a page to lead to. */
    button: Schema.NullOr(Schema.String),
    /** What is wrong with each part. */
    problems: Schema.Struct({ subject: Schema.NullOr(Schema.String), body: Schema.NullOr(Schema.String) }),
    /** Who may not change it only reads it. */
    maySend: Schema.Boolean,
  }),
  model: Model,
  message: Message,
  events: Events,
  reads: { words: Words },
}).make({
  init: ({ props: { draft } }) => begin(draft.body),
  onPropsChange: ({ draft }, previous) => (draft.body === previous.draft.body ? undefined : Message.Rewritten()),
  update: ($, message) => {
    const { draft, language } = $.props;
    const { next, parts, title } = $.model;
    const tell = (model: Model, subject = draft.subject) =>
      $.set(model).emit(Events.Changed({ draft: { subject, body: textOf(model, language) } }));
    const change = (id: number, how: (part: Part) => Part) =>
      tell({ ...$.model, parts: Array.map(parts, (part) => (part.id === id ? how(part) : part)) });
    const inRows = (id: number, how: (rows: ReadonlyArray<Row>) => ReadonlyArray<Row>) =>
      change(id, (part) => (part._tag === "Values" ? { ...part, rows: how(part.rows) } : part));
    const inRow = (id: number, row: number, how: (row: Row) => Row) =>
      inRows(
        id,
        Array.map((each) => (each.id === row ? how(each) : each)),
      );
    return Message.match(message, {
      Rewritten: () => $.set(textOf($.model, language) === draft.body ? $.model : begin(draft.body)),
      SubjectWritten: ({ text }) => tell($.model, text),
      TitleWritten: ({ text }) => tell({ ...$.model, title: text }),
      TextWritten: ({ part: id, text }) => change(id, (part) => (part._tag === "Text" ? { ...part, text } : part)),
      ValueWritten: ({ field, part, row, text }) => inRow(part, row, (each) => ({ ...each, [field]: text })),
      Shown: ({ isAlways, part, row }) =>
        inRow(part, row, (each) => ({ ...each, needs: isAlways ? null : (each.needs ?? saidIn(each.value)) })),
      Moved: ({ from, part, to }) =>
        inRows(part, (rows) =>
          Option.match(Array.get(rows, from), {
            onNone: () => rows,
            onSome: (row) => Option.getOrElse(Array.insertAt(Array.remove(rows, from), to, row), () => rows),
          }),
        ),
      RowAdded: ({ part: id }) =>
        tell({
          ...$.model,
          next: next + 1,
          parts: Array.map(parts, (part) =>
            part.id === id && part._tag === "Values" ? { ...part, rows: [...part.rows, { ...blank, id: next }] } : part,
          ),
        }),
      RowRemoved: ({ part, row }) =>
        inRows(
          part,
          Array.filter(({ id }) => id !== row),
        ),
      Added: ({ kind }) => {
        const added = {
          Values: () => Part.cases.Values.make({ id: next, rows: [{ ...blank, id: next + 1 }] }),
          Text: () => Part.cases.Text.make({ id: next, text: "" }),
          Link: () => Part.cases.Link.make({ id: next }),
        }[kind]();
        // The way on stays the last.
        const isBefore = kind !== "Link" && parts.at(-1)?._tag === "Link";
        return tell({
          title,
          next: next + 2,
          parts: isBefore ? [...Array.dropRight(parts, 1), added, ...Array.takeRight(parts, 1)] : [...parts, added],
        });
      },
      Removed: ({ part: id }) => tell({ ...$.model, parts: Array.filter(parts, (part) => part.id !== id) }),
    });
  },
  view: (h, { parts, title }) => {
    const { button, draft, insertable, labels: own, language, maySend, paths, problems, variables } = h.props;
    const { words } = h.reads;
    const { common } = words.messages;
    const marked = { language, insertable, variables, insert: own.insert };
    const has = (kind: Part["_tag"]) => Array.some(parts, ({ _tag }) => _tag === kind);

    const valuesOf = (part: Extract<Part, { readonly _tag: "Values" }>) =>
      h.section
        .key(`${part.id}`)
        .class("stack")
        .children(
          h.div
            .class("row-apart")
            .children(
              h.h2(own.values),
              maySend && Button(h, { label: own.addValue, look: "text", onPress: Message.RowAdded({ part: part.id }) }),
            ),
          Array.isReadonlyArrayNonEmpty(part.rows) &&
            h.div
              .class("mail-value mail-value-head faint small")
              .attr("aria-hidden", "true")
              .children(h.span(own.valueName), h.span(own.value), h.span(own.shown)),
          Sorting(h, words, {
            rows: Array.map(part.rows, ({ id, name }) => ({ id: `${id}`, name: name === "" ? own.addValue : name })),
            moved: (from, to) => Message.Moved({ part: part.id, from, to }),
            row: (index) => {
              const row = part.rows[index];
              if (row === undefined) return null;
              const at = { part: part.id, row: row.id };
              const id = `${paths.body}-${row.id}`;
              const isAlways = row.needs === null;
              // A row that is wholly blank is left out. Whoever has filled in one half of it is told of the other.
              const isRequired = !isBlank(row.name) || !isBlank(row.value);
              const missing = (text: string, other: string) =>
                isBlank(text) && !isBlank(other)
                  ? { problem: common.problem(words.format).Missing({ _tag: "Missing" }) }
                  : {};
              return h.div.class("mail-value").children(
                MarkedField(h, {
                  key: `name ${row.id}`,
                  props: {
                    ...marked,
                    id: `${id}-name`,
                    label: own.valueName,
                    isNamedElsewhere: true,
                    isRequired,
                    ...missing(row.name, row.value),
                    value: row.name,
                    insertable: [],
                  },
                  onEmit: { Changed: ({ text }) => Message.ValueWritten({ ...at, field: "name", text }) },
                }),
                MarkedField(h, {
                  key: `value ${row.id}`,
                  props: {
                    ...marked,
                    id: `${id}-value`,
                    label: own.value,
                    isNamedElsewhere: true,
                    isRequired,
                    ...missing(row.value, row.name),
                    value: row.value,
                  },
                  onEmit: { Changed: ({ text }) => Message.ValueWritten({ ...at, field: "value", text }) },
                }),
                BareSelect(h, {
                  id: `${id}-shown`,
                  name: `${id}-shown`,
                  label: own.shown,
                  isRequired: true,
                  value: isAlways ? "always" : "given",
                  options: [
                    { value: "always", label: own.always },
                    // There has to be something that can be missing.
                    ...(isAlways && Predicate.isNull(saidIn(row.value))
                      ? []
                      : [{ value: "given" as const, label: own.ifGiven }]),
                  ],
                  onPick: (chosen) => Message.Shown({ ...at, isAlways: chosen === "always" }),
                }),
                maySend &&
                  IconButton(h, {
                    icon: "close",
                    label: common.about(common.remove, row.name === "" ? own.addValue : row.name),
                    isBare: true,
                    onPress: Message.RowRemoved(at),
                  }),
              );
            },
          }),
        );

    return h.div.class("form").children(
      h.section.class("stack").children(
        MarkedField(h, {
          key: "subject",
          props: {
            ...marked,
            id: paths.subject,
            label: own.subject,
            isRequired: true,
            value: draft.subject,
            problem: problems.subject ?? undefined,
          },
          onEmit: { Changed: ({ text }) => Message.SubjectWritten({ text }) },
        }),
        MarkedField(h, {
          key: "title",
          props: {
            ...marked,
            id: `${paths.body}-title`,
            label: own.title,
            isRequired: false,
            placeholder: draft.subject,
            value: title,
          },
          onEmit: { Changed: ({ text }) => Message.TitleWritten({ text }) },
        }),
      ),
      ...Array.map(
        parts,
        Part.match({
          Values: valuesOf,
          Text: ({ id, text }) =>
            h.section
              .key(`${id}`)
              .class("stack")
              .children(
                MarkedField(h, {
                  props: {
                    ...marked,
                    id: `${paths.body}-${id}`,
                    label: own.text,
                    isRequired: false,
                    rows: 4,
                    value: text,
                  },
                  onEmit: { Changed: (changed) => Message.TextWritten({ part: id, text: changed.text }) },
                }),
              ),
          Link: ({ id }) =>
            h.section
              .key(`${id}`)
              .class("stack")
              .children(
                h.div
                  .class("row-apart")
                  .children(
                    h.h2(own.button),
                    maySend &&
                      Button(h, { label: common.remove, look: "text", onPress: Message.Removed({ part: id }) }),
                  ),
                h.p.attr("lang", language).children(button),
              ),
        }),
      ),
      maySend &&
        h.div.class("stack").children(
          h.div.class("row").children(
            !has("Values") &&
              Button(h, {
                label: own.values,
                icon: "add",
                look: "text",
                onPress: Message.Added({ kind: "Values" }),
              }),
            Button(h, { label: own.text, icon: "add", look: "text", onPress: Message.Added({ kind: "Text" }) }),
            !has("Link") &&
              button !== null &&
              Button(h, { label: own.button, icon: "add", look: "text", onPress: Message.Added({ kind: "Link" }) }),
          ),
        ),
      problems.body !== null && Note(h, { id: paths.body, problem: problems.body }),
    );
  },
});
