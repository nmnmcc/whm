/**
 * A field for a text of a mail in which wsctl fills in what it knows. Whoever types a brace, or presses the button in
 * it, chooses what is to be filled in.
 */
import { Array, Option, pipe, Record, Schema, String } from "effect";
import { UiSchema } from "effect/ui";
import { Html, HtmlCommand, HtmlKeyboard } from "effect/ui/html";

import { IconButton } from "#components/Button";
import { About, nameOf, Note, saying } from "#components/Control";
import { explain } from "#components/Failure";
import { inserted, type Selection } from "#components/Insertion";
import { Words } from "#components/Words";
import { Refused } from "#domain/Errors";
import { Language } from "#domain/Language";
import { unknownIn } from "#domain/MailText";
import { lists, Variable } from "#domain/Templates";

/** So many are offered for a name that somebody writes, without hiding the rest. */
const maxOffers = 6;

const entriesOf: Readonly<Record<string, ReadonlyArray<Variable>>> = lists;
const tagOf = (name: string) => `{{${name}}}`;

/** What stands in the text for something. A list says what it has about each of its entries, to be changed from there. */
const markOf = (name: string): string =>
  Option.match(Record.get(entriesOf, name), {
    onNone: () => tagOf(name),
    onSome: (parts) => `{{#${name}}}\n- ${Array.join(Array.map(parts, tagOf), ", ")}\n{{/${name}}}\n`,
  });

/** A name that somebody has begun to write, up to the cursor. */
const beginning = /\{\{?[\w.]*$/u;
const begun = (text: string, { end, start }: Selection): Option.Option<string> =>
  start === end
    ? pipe(
        text,
        String.slice(0, start),
        String.match(beginning),
        Option.map(([all]) => all),
      )
    : Option.none();

const Message = UiSchema.TaggedEnum({
  /** The cursor comes along, as the browser tells where it is only later. */
  Typed: { text: Schema.String, start: Schema.NullOr(Schema.Int), end: Schema.NullOr(Schema.Int) },
  Selected: { start: Schema.Int, end: Schema.Int },
  /** Everything there is, for whoever does not know a name. */
  Asked: {},
  /** Through what is offered, by the arrow keys. */
  Moved: { by: Schema.Int },
  Picked: {},
  Closed: {},
  Placed: {},
});

const Events = UiSchema.TaggedEnum({ Changed: { text: Schema.String } });

const Line = Html.ref("Line", "input");
const Lines = Html.ref("Lines", "textarea");
const Marked = Html.ref("Marked", "li");

const placed = () => Message.Placed();

const Model = Schema.Struct({
  selection: Schema.NullOr(Schema.Struct({ start: Schema.Int, end: Schema.Int })),
  /** What is offered: all of it, what begins like the name before the cursor, or nothing. */
  offers: Schema.Literals(["all", "begun", "none"]),
  /** Which of those on offer is marked. */
  marked: Schema.Int,
});

export const Insertable = Schema.Struct({
  /** As a template names it. */
  name: Schema.String,
  /** In a word or two. */
  label: Schema.String,
  /** What it is in the mail that is shown beside it. */
  value: Schema.String,
});
export type Insertable = typeof Insertable.Type;

const Props = Schema.Struct({
  ...About.fields,
  value: Schema.String,
  /** Whether only programs that read the page out need its name, as others see it above or beside the field. */
  isNamedElsewhere: Schema.optionalKey(Schema.Boolean),
  /** How many lines it has room for. Without them it is one line. */
  rows: Schema.optionalKey(Schema.Int),
  /** What it says if nobody writes anything. */
  placeholder: Schema.optionalKey(Schema.String),
  /** The one that the text is in, so that the browser checks its spelling. */
  language: Language,
  insertable: Schema.Array(Insertable),
  /** All that its mail knows. */
  variables: Schema.Array(Variable),
  /** What its button does. */
  insert: Schema.String,
});

type Shown = Pick<typeof Props.Type, "insertable" | "rows" | "value">;

/** A list takes lines of its own, so there is none for a field of one line. */
const fitting = ({ insertable, rows }: Shown) =>
  rows === undefined ? Array.filter(insertable, ({ name }) => !(name in lists)) : insertable;

/** What begins like the name that somebody has begun to write, in the language of the reader or as it is in the text. */
const offersFor = ({ offers, selection }: typeof Model.Type, props: Shown): ReadonlyArray<Insertable> => {
  if (offers === "all") return fitting(props);
  return offers === "none" || selection === null
    ? []
    : Option.match(begun(props.value, selection), {
        onNone: () => [],
        onSome: (typed) => {
          const sought = String.toLowerCase(String.replaceAll("{", "")(typed));
          return pipe(
            fitting(props),
            Array.filter(
              ({ label, name }) =>
                String.startsWith(sought)(String.toLowerCase(name)) ||
                String.includes(sought)(String.toLowerCase(label)),
            ),
            Array.take(maxOffers),
          );
        },
      });
};

export const MarkedField = Html.component({
  name: "MarkedField",
  props: Props,
  model: Model,
  message: Message,
  events: Events,
  reads: { words: Words },
}).make({
  init: () => ({ selection: null, offers: "begun", marked: 0 }),
  update: ($, message) => {
    const { rows, value } = $.props;
    const { marked, selection } = $.model;
    const offers = offersFor($.model, $.props);
    const isLine = rows === undefined;
    return Message.match(message, {
      Typed: ({ end, start, text }) =>
        $.set({
          selection: start === null || end === null ? selection : { start, end },
          offers: "begun",
          marked: 0,
        }).emit(Events.Changed({ text })),
      Selected: ({ end, start }) => $.set({ ...$.model, selection: { start, end } }),
      Asked: () => {
        const next = $.set({ ...$.model, offers: "all", marked: 0 });
        return isLine ? next.run(HtmlCommand.focus(Line, placed)) : next.run(HtmlCommand.focus(Lines, placed));
      },
      Moved: ({ by }) =>
        $.set({ ...$.model, marked: (marked + by + offers.length) % Math.max(1, offers.length) }).run(
          HtmlCommand.scrollIntoView(Marked, placed, { block: "nearest" }),
        ),
      Picked: () =>
        Option.match(Array.get(offers, marked), {
          onNone: () => $.set($.model),
          onSome: ({ name }) => {
            // Whoever has not been in a line yet goes on at its end.
            const where = selection ?? (isLine ? { start: value.length, end: value.length } : null);
            const typed = where === null ? "" : Option.getOrElse(begun(value, where), () => "");
            const { end, text } = inserted(
              value,
              markOf(name),
              where === null ? null : { start: where.start - typed.length, end: where.end },
            );
            const at = { start: end, end };
            const next = $.set({ selection: at, offers: "none", marked: 0 }).emit(Events.Changed({ text }));
            return isLine
              ? next.run(HtmlCommand.focus(Line, placed), HtmlCommand.select(Line, placed, at))
              : next.run(HtmlCommand.focus(Lines, placed), HtmlCommand.select(Lines, placed, at));
          },
        }),
      Closed: () => $.set({ ...$.model, offers: "none" }),
      Placed: () => $.set($.model),
    });
  },
  view: (h, model) => {
    const {
      id,
      insert,
      insertable,
      isNamedElsewhere = false,
      language,
      placeholder,
      rows,
      value,
      variables,
      ...told
    } = h.props;
    // A slip of the pen is told as soon as it is there.
    const problem =
      told.problem ??
      Option.getOrUndefined(
        Option.map(unknownIn(value, variables), (detail) =>
          explain(new Refused({ rule: "template_variable_unknown", detail }), h.reads.words),
        ),
      );
    const about = { ...told, problem };
    const offers = offersFor(model, h.props);
    const listId = `${id}-offers`;
    const isOpen = Array.isReadonlyArrayNonEmpty(offers);
    const said = {
      ...saying({ ...about, id }),
      name: id,
      lang: language,
      placeholder,
      autocomplete: "off" as const,
      "aria-autocomplete": "list" as const,
      "aria-controls": isOpen ? listId : undefined,
      "aria-activedescendant": isOpen ? `${listId}-${model.marked}` : undefined,
    };
    const keys = HtmlKeyboard.shortcuts(
      isOpen
        ? [
            { key: "ArrowDown", message: Message.Moved({ by: 1 }), whileTyping: true, repeat: true },
            { key: "ArrowUp", message: Message.Moved({ by: -1 }), whileTyping: true, repeat: true },
            { key: "Enter", message: Message.Picked(), whileTyping: true },
            { key: "Tab", message: Message.Picked(), whileTyping: true },
            { key: "Escape", message: Message.Closed(), whileTyping: true },
          ]
        : [],
    );
    const typed = ({ selectionEnd, selectionStart, value: text }: Html.ValuePayload) =>
      Message.Typed({ text, start: selectionStart, end: selectionEnd });
    const selected = ({
      selectionEnd,
      selectionStart,
    }: {
      readonly selectionEnd: number | null;
      readonly selectionStart: number | null;
    }) =>
      selectionStart === null || selectionEnd === null
        ? undefined
        : Message.Selected({ start: selectionStart, end: selectionEnd });
    // Who may not change the text inserts nothing.
    const button =
      Array.isReadonlyArrayNonEmpty(insertable) &&
      IconButton(h, { icon: "add", label: insert, isBare: true, onPress: Message.Asked() });
    return h.div.class("field marked").children(
      h.label
        .class("field-label", isNamedElsewhere && "unseen")
        .attr("for", id)
        .children(...nameOf(h, h.reads.words, about)),
      h.div.class("box", rows !== undefined && "box-lines").children(
        rows === undefined
          ? h.input
              .ref(Line)
              .attrs({ ...said, type: "text" })
              .value(value)
              .on("input", typed)
              .on("selectionchange", selected)
              .on("blur", Message.Closed())
              .on("keydown", keys, { preventDefault: true })
          : h.textarea
              .ref(Lines)
              .attrs({ ...said, rows: `${rows}` })
              .value(value)
              .on("input", typed)
              .on("selectionchange", selected)
              .on("blur", Message.Closed())
              .on("keydown", keys, { preventDefault: true }),
        button,
      ),
      isOpen &&
        h.ul
          .class("offers")
          .id(listId)
          .attrs({ role: "listbox", "aria-label": insert })
          .children(
            ...Array.map(offers, ({ label, name, value: now }, index) => {
              const isMarked = index === model.marked;
              const entry = h.li
                .key(name)
                .id(`${listId}-${index}`)
                .attrs({ role: "option", "aria-selected": isMarked ? "true" : "false" })
                // The cursor stays where it is.
                .on("mousedown", Message.Moved({ by: index - model.marked }), { preventDefault: true })
                .on("click", Message.Picked());
              return (isMarked ? entry.ref(Marked) : entry).children(
                h.strong(label),
                h.span.class("faint small").children(now === "" ? "–" : now),
              );
            }),
          ),
      Note(h, { ...about, id }),
    );
  },
});
