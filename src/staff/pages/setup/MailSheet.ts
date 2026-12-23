/**
 * A mail to write: its subject and its text, and above them all that can be
 * put into them by a press. Whoever types a brace chooses from the same.
 */
import { Array, Option, pipe, Record, Schema, String } from "effect";
import { UiSchema } from "effect/ui";
import { Html, HtmlCommand, HtmlKeyboard } from "effect/ui/html";

import { Button } from "#components/Button";
import { nameOf } from "#components/Control";
import { inserted, type Selection } from "#components/Insertion";
import { Words } from "#components/Words";
import { Language } from "#domain/Language";
import { Draft } from "#domain/Message";
import { lists, Variable } from "#domain/Templates";

const Part = Schema.Literals(["subject", "body"]);
type Part = typeof Part.Type;
const Written = Schema.toEncoded(Draft);

/** So many fit below the line that one writes without hiding the rest. */
const maxOffers = 6;

const entriesOf: Readonly<Record<string, ReadonlyArray<Variable>>> = lists;
const tagOf = (variable: Variable) => `{{${variable}}}`;

/** What stands in the text for something. A list says what it has about each of its entries, to be changed from there. */
const markOf = (variable: Variable): string =>
  Option.match(Record.get(entriesOf, variable), {
    onNone: () => tagOf(variable),
    onSome: (names) => `{{#${variable}}}\n- ${Array.join(Array.map(names, tagOf), ", ")}\n{{/${variable}}}\n`,
  });

/** A name that somebody has begun to write, up to the cursor. */
const beginning = /\{\{?(?<name>\w*)$/u;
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
  Typed: { part: Part, text: Schema.String, start: Schema.NullOr(Schema.Int), end: Schema.NullOr(Schema.Int) },
  Selected: { part: Part, start: Schema.Int, end: Schema.Int },
  /** Through what is offered, by the arrow keys. */
  Moved: { by: Schema.Int },
  Picked: {},
  Pressed: { value: Schema.String },
  Closed: {},
  Placed: {},
});

const Events = UiSchema.TaggedEnum({ Changed: { draft: Written } });

const Subject = Html.ref("Subject", "input");
const Body = Html.ref("Body", "textarea");

const placed = () => Message.Placed();

const Model = Schema.Struct({
  /** Where one writes, or wrote before one went to the chips. */
  part: Part,
  selection: Schema.NullOr(Schema.Struct({ start: Schema.Int, end: Schema.Int })),
  /** Which of those on offer is marked. */
  marked: Schema.Int,
  /** Whether somebody does not want the offers for the name that they write. */
  isClosed: Schema.Boolean,
});

const Insertable = Schema.Struct({
  variable: Variable,
  /** In a word or two. */
  label: Schema.String,
  about: Schema.String,
});
type Insertable = typeof Insertable.Type;

/** Whether a part may not be blank, and what is wrong with it. */
const Says = Schema.Struct({ isRequired: Schema.Boolean, problem: Schema.NullOr(Schema.String) });

const Props = Schema.Struct({
  draft: Written,
  insertable: Schema.Array(Insertable),
  /** The one that the text is in, so that the browser checks its spelling. */
  language: Language,
  /** The name of the draft within its form. */
  path: Schema.String,
  says: Schema.Struct({ subject: Says, body: Says }),
  labels: Schema.Struct({
    subject: Schema.String,
    text: Schema.String,
    insert: Schema.String,
    insertHint: Schema.String,
  }),
});

/** What begins like the name that somebody has begun to write, in the language of the reader or as it is in the text. */
const offersFor = (
  { part, selection, isClosed }: typeof Model.Type,
  { draft, insertable }: Pick<typeof Props.Type, "draft" | "insertable">,
): ReadonlyArray<Insertable> =>
  selection === null || isClosed
    ? []
    : Option.match(begun(draft[part], selection), {
        onNone: () => [],
        onSome: (typed) => {
          const name = String.toLowerCase(String.replaceAll("{", "")(typed));
          return pipe(
            insertable,
            Array.filter(
              ({ label, variable }) =>
                String.startsWith(name)(String.toLowerCase(variable)) ||
                String.includes(name)(String.toLowerCase(label)),
            ),
            Array.take(maxOffers),
          );
        },
      });

export const MailSheet = Html.component({
  name: "MailSheet",
  props: Props,
  model: Model,
  message: Message,
  events: Events,
  reads: { words: Words },
}).make({
  init: () => ({ part: "body", selection: null, marked: 0, isClosed: false }),
  update: ($, message) => {
    const { draft, insertable } = $.props;
    const { part, selection } = $.model;
    const offers = offersFor($.model, $.props);
    const insert = (variable: Variable, where: Selection | null) => {
      const { end, text } = inserted(draft[part], markOf(variable), where);
      const next = $.set({ ...$.model, selection: { start: end, end }, marked: 0 }).emit(
        Events.Changed({ draft: { ...draft, [part]: text } }),
      );
      return part === "subject"
        ? next.run(HtmlCommand.focus(Subject, placed), HtmlCommand.select(Subject, placed, { start: end, end }))
        : next.run(HtmlCommand.focus(Body, placed), HtmlCommand.select(Body, placed, { start: end, end }));
    };
    return Message.match(message, {
      Typed: ({ end, part: where, start, text }) =>
        $.set({
          ...$.model,
          part: where,
          selection: start === null || end === null ? $.model.selection : { start, end },
          marked: 0,
          isClosed: false,
        }).emit(Events.Changed({ draft: { ...draft, [where]: text } })),
      Selected: ({ end, part: where, start }) => ({ ...$.model, part: where, selection: { start, end } }),
      Moved: ({ by }) => ({
        ...$.model,
        marked: ($.model.marked + by + offers.length) % Math.max(1, offers.length),
      }),
      Picked: () =>
        selection === null
          ? $.model
          : Option.match(Option.all([Array.get(offers, $.model.marked), begun(draft[part], selection)]), {
              onNone: () => $.model,
              onSome: ([{ variable }, typed]) =>
                insert(variable, { start: selection.start - typed.length, end: selection.end }),
            }),
      Pressed: ({ value }) =>
        Option.match(
          Array.findFirst(insertable, ({ variable }) => variable === value),
          { onNone: () => $.model, onSome: ({ variable }) => insert(variable, selection) },
        ),
      Closed: () => ({ ...$.model, isClosed: true }),
      Placed: () => $.model,
    });
  },
  view: (h, model) => {
    const { draft, insertable, labels: own, language, path, says } = h.props;
    const offers = offersFor(model, h.props);
    const listId = `${path}-offers`;
    const noteId = `${path}-note`;
    const isOpen = Array.isReadonlyArrayNonEmpty(offers);

    /** What both fields say of themselves. */
    const common = (part: Part) => ({
      name: `${path}.${part}`,
      lang: language,
      autocomplete: "off" as const,
      required: says[part].isRequired ? "" : undefined,
      "aria-invalid": says[part].problem === null ? undefined : ("true" as const),
      "aria-describedby": noteId,
      "aria-autocomplete": "list" as const,
      "aria-controls": isOpen && model.part === part ? listId : undefined,
      "aria-activedescendant": isOpen && model.part === part ? `${listId}-${model.marked}` : undefined,
    });
    const named = (label: string, part: Part) => nameOf(h, h.reads.words, { label, isRequired: says[part].isRequired });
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
    const selected =
      (part: Part) =>
      ({
        selectionEnd,
        selectionStart,
      }: {
        readonly selectionEnd: number | null;
        readonly selectionStart: number | null;
      }) =>
        selectionStart === null || selectionEnd === null
          ? undefined
          : Message.Selected({ part, start: selectionStart, end: selectionEnd });

    const typed =
      (part: Part) =>
      ({ selectionEnd, selectionStart, value }: Html.ValuePayload) =>
        Message.Typed({ part, text: value, start: selectionStart, end: selectionEnd });

    const wrong = Array.filter([says.subject.problem, says.body.problem], (problem) => problem !== null);
    return h.div.class("stack").children(
      Array.isReadonlyArrayNonEmpty(insertable) &&
        h.div
          .class("insertions")
          .attrs({ role: "group", "aria-label": own.insert })
          .children(
            ...Array.map(insertable, ({ label, variable }) =>
              Button(h, { label, icon: "add", look: "text", onPress: Message.Pressed({ value: variable }) }).key(
                variable,
              ),
            ),
          ),
      h.div.class("letter").children(
        h.label.class("letter-subject").children(
          h.span(...named(own.subject, "subject")),
          h.input
            .ref(Subject)
            .attrs({ ...common("subject"), type: "text" })
            .value(draft.subject)
            .on("input", typed("subject"))
            .on("selectionchange", selected("subject"))
            .on("keydown", keys, { preventDefault: true }),
        ),
        h.label.children(
          h.span.class("unseen").children(...named(own.text, "body")),
          h.textarea
            .ref(Body)
            .attrs({ ...common("body"), placeholder: own.text, rows: "14" })
            .value(draft.body)
            .on("input", typed("body"))
            .on("selectionchange", selected("body"))
            .on("keydown", keys, { preventDefault: true }),
        ),
        isOpen &&
          h.ul
            .class("offers", model.part === "subject" && "offers-above")
            .id(listId)
            .attrs({ role: "listbox", "aria-label": own.insert })
            .children(
              ...Array.map(offers, ({ about, label, variable }, index) =>
                h.li
                  .key(variable)
                  .id(`${listId}-${index}`)
                  .attrs({ role: "option", "aria-selected": index === model.marked ? "true" : "false" })
                  // The cursor stays where it is.
                  .on("mousedown", Message.Moved({ by: index - model.marked }), { preventDefault: true })
                  .on("click", Message.Picked())
                  .children(h.strong(label), h.span.class("faint small").children(about)),
              ),
            ),
      ),
      h.div
        .id(noteId)
        .class("small")
        .children(
          ...(Array.isReadonlyArrayNonEmpty(wrong)
            ? Array.map(wrong, (problem, index) => h.p.key(`${index}`).class("group-problem").children(problem))
            : [h.p.key("hint").class("faint").children(own.insertHint)]),
        ),
    );
  },
});
