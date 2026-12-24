/** The field for a text with Markdown: buttons for its marks and for texts that are ready, and how it will look. */
import { Array, Schema, String } from "effect";
import { Component, UiSchema, type View } from "effect/ui";
import { Html, HtmlCommand } from "effect/ui/html";

import { isLatestFirst, type ReplyView } from "#domain/Support";

import { Button } from "./Button.ts";
import { type About, nameOf, Note } from "./Control.ts";
import type * as Fields from "./Fields.ts";
import type * as Form from "./Form.ts";
import { Icon, type IconName } from "./Icon.ts";
import { around, asCode, before, type Inserted, inserted, quoted, type Selection } from "./Insertion.ts";
import { beginningOf, Prose, Unlinked } from "./Prose.ts";
import type { Wording } from "./Words.ts";

const Span = Schema.Struct({ start: Schema.Int, end: Schema.Int });

const Message = UiSchema.TaggedEnum({
  Opened: { name: Schema.String },
  Selected: { selection: Span },
  Changed: { selection: Span },
  Sought: { name: Schema.String },
  Placed: {},
  Looked: {},
});

const Text = Html.ref("Text", "textarea");

const Place = Schema.Struct({
  selection: Schema.NullOr(Span),
});

/**
 * Where somebody is in the text that they write. A component among the tools reads it to put something in there, and
 * tells it with `Changed` where they go on.
 */
export const Caret = Component.sharedKey({ name: "Pen", schema: Place, message: Message, receives: ["Changed"] });
export const Changed = Message.Changed;

/** What is known of a text while somebody writes it, besides the text. */
const Pen = Html.component({
  name: "Pen",
  props: Schema.Struct({
    /** Whether somebody has just asked for the field, and writes in it at once. */
    isAwaited: Schema.Boolean,
  }),
  model: Schema.Struct({
    ...Place.fields,
    /** The list of texts that is open. */
    open: Schema.NullOr(Schema.String),
    /** A part of the name of the text that they look for in it. */
    sought: Schema.String,
    /** Whether it is shown as it will look. */
    isShown: Schema.Boolean,
  }),
  message: Message,
  shares: { key: Caret, value: ({ model: { selection } }) => ({ selection }), schema: Place, receives: ["Changed"] },
}).make({
  init: ($) => {
    const first = $.set({ selection: null, open: null, sought: "", isShown: false });
    return $.props.isAwaited ? first.run(HtmlCommand.focus(Text, () => Message.Placed())) : first;
  },
  update: {
    Opened: ($, { name }) => ({ ...$.model, open: $.model.open === name ? null : name, sought: "" }),
    Sought: ($, { name }) => ({ ...$.model, sought: name }),
    Selected: ($, { selection }) => ({ ...$.model, selection }),
    // One goes on writing where the change was.
    Changed: ($, { selection }) =>
      $.set({ ...$.model, open: null, selection }).run(
        HtmlCommand.focus(Text, () => Message.Placed()),
        HtmlCommand.select(Text, () => Message.Placed(), selection),
      ),
    Placed: ($) => $.model,
    Looked: ($) => ({ ...$.model, isShown: !$.model.isShown }),
  },
  parts: (p, { isShown, open, selection, sought }) => ({
    isShown,
    open,
    selection,
    sought: String.toLowerCase(sought),
    text: p.part("textarea", (b) =>
      b
        .ref(Text)
        .on("selectionchange", ({ selectionEnd, selectionStart }) =>
          selectionStart === null || selectionEnd === null
            ? undefined
            : Message.Selected({ selection: { start: selectionStart, end: selectionEnd } }),
        ),
    ),
    changes: p.part("button", (b, { end, start }: Selection) =>
      b.on("click", Message.Changed({ selection: { start, end } })),
    ),
    opens: p.part("button", (b, name: string) =>
      b
        .attrs({ type: "button", "aria-expanded": open === name ? "true" : "false" })
        .on("click", Message.Opened({ name })),
    ),
    seeks: p.part("input", (b) =>
      b
        .attr("type", "search")
        .value(sought)
        .on("input", ({ value }) => Message.Sought({ name: value }))
        // Enter alone is not meant for the form around it.
        .on("keydown", ({ ctrl, key, meta }) => (key === "Enter" && !ctrl && !meta ? Message.Placed() : undefined), {
          preventDefault: true,
        }),
    ),
    looks: p.part("button", (b) =>
      b.attrs({ type: "button", "aria-pressed": isShown ? "true" : "false" }).on("click", Message.Looked()),
    ),
  }),
});

/** Texts that can be put into the one that somebody is writing. */
export interface Ready {
  readonly title: string;
  readonly icon?: IconName;
  readonly texts: ReadonlyArray<{
    readonly id: string;
    readonly name: string;
    /** What shows which one it is, if the name does not. */
    readonly glimpse?: string;
    readonly text: string;
  }>;
}

/** What was said in a ticket, the latest first, to be answered part by part. */
export const quotesIn = <A extends Pick<ReplyView, "createdAt" | "message"> & { readonly id: string }>(
  { format, messages }: Wording,
  replies: ReadonlyArray<A>,
  authorOf: (reply: A) => string,
): Ready => ({
  title: messages.common.writing.quoteFrom,
  icon: "copy",
  texts: Array.map(isLatestFirst(replies) ? replies : Array.reverse(replies), (reply) => ({
    id: reply.id,
    name: `${authorOf(reply)} · ${format.instant(reply.createdAt)}`,
    glimpse: beginningOf(reply.message),
    text: quoted(reply.message),
  })),
});

/** What a message has below its text. The page puts it in order, and more beside it. */
export interface Tools<M> {
  /** The buttons that open the lists of texts. */
  readonly lists: ReadonlyArray<Form.Drawn<M>>;
  /** Shows how the text will look. */
  readonly preview: Form.Drawn<M>;
}

/** As many are found without looking for them. */
const few = 5;

/** The marks are those that people know from other programs. Each has a button. */
export const Writing = <M, Whole extends object, C extends View.Content<M, any>, T extends View.Content<M, any>>(
  h: Html.H<M>,
  words: Wording,
  form: Fields.Parts<Whole>,
  cell: Form.Cell<string, Whole>,
  {
    about,
    below = null,
    field,
    isAwaited,
    isOwn,
    lang,
    ready,
    tools,
  }: {
    /** Whether somebody has just asked for the field, and writes in it at once. */
    readonly isAwaited: boolean;
    readonly about: About;
    /** Draws the field itself around its control. */
    readonly field: (control: Html.H<M>["textarea"]) => C;
    readonly isOwn: boolean;
    readonly lang: string | undefined;
    readonly ready: ReadonlyArray<Ready>;
    /** The tools of a message, which stand below it and leave its name to what is above. Without them, all is above. */
    readonly tools?: ((tools: Tools<M>) => ReadonlyArray<T | null>) | undefined;
    /** What stands between the text and its tools. */
    readonly below?: Form.Drawn<M> | null;
  },
) => {
  const own = words.messages.common.writing;
  const { value } = cell;
  const offered = Array.filter(ready, ({ texts }) => Array.isReadonlyArrayNonEmpty(texts));
  return Pen(h, {
    // A form can have several, such as one in each language.
    key: cell.path,
    props: { isAwaited },
    view: ({ changes, isShown, looks, open, opens, seeks, selection, sought, text }) => {
      const mark = (sign: string, name: string, change: (text: string, selection: Selection | null) => Inserted) => {
        const next = change(value, selection);
        return changes(
          form.changes(
            h.button.class("mark").attrs({ type: "button", "aria-label": name, title: name }).children(sign),
            cell.set(next.text),
          ),
          next,
        );
      };
      const marks = [
        mark("B", own.bold, around("**")),
        mark("I", own.italic, around("*")),
        mark("</>", own.code, asCode),
        mark("[ ]", own.link, around("[", "](https://)")),
        mark("•", own.list, before("- ")),
        mark(">", own.quote, before("> ")),
      ];
      const label = (look: string) =>
        h.label
          .class(look)
          .attr("for", form.id(cell.path))
          .children(...nameOf(h, words, about));
      const group = h.div.class("marks").attrs({ role: "group", "aria-label": own.marks });
      const list = ({ texts, title }: Ready) =>
        h.div
          .key(title)
          .class("card stack")
          .children(
            texts.length > few &&
              h.label
                .class("box")
                .children(seeks(h.input.attrs({ "aria-label": own.seek, placeholder: own.seek })), Icon(h, "search")),
            h.ul
              .class("stack choices")
              .attr("aria-label", title)
              .children(
                ...Array.map(
                  Array.filter(texts, ({ name }) => String.includes(sought)(String.toLowerCase(name))),
                  ({ glimpse, id, name, text: addition }) => {
                    const next = inserted(value, addition, selection);
                    return h.li
                      .key(id)
                      .children(
                        changes(form.changes(Button(h, { label: name, look: "text" }), cell.set(next.text)), next),
                        glimpse !== undefined && h.div.class("glimpse faint small").children(glimpse),
                      );
                  },
                ),
              ),
          );
      const opened = Array.map(offered, (each) => (open === each.title ? list(each) : null));
      const written = [field(text(h.textarea.attr("lang", lang))), Note(h, about)];
      return h.div.class("field").children(
        ...(tools === undefined
          ? [
              h.div
                .class("row-apart")
                .children(
                  label("field-label"),
                  group.children(...marks, looks(Button(h, { label: own.preview, look: "text" }))),
                ),
              Array.isReadonlyArrayNonEmpty(offered) &&
                h.div
                  .class("row")
                  .children(
                    ...Array.map(offered, ({ title }) =>
                      opens(h.button.class("button").children(title, Icon(h, "down")), title),
                    ),
                  ),
              ...opened,
              ...written,
            ]
          : [
              label("unseen"),
              ...written,
              below,
              h.div.class("row-apart").children(
                h.div.class("tools").children(
                  ...tools({
                    lists: Array.map(offered, ({ icon, title }) =>
                      opens(h.button.class("tool").children(icon !== undefined && Icon(h, icon), title), title),
                    ),
                    preview: looks(h.button.class("tool").children(Icon(h, "eye"), own.preview)),
                  }),
                ),
                group.children(...marks),
              ),
              ...opened,
            ]),
        isShown &&
          h.section
            .class("card")
            .attrs({ "aria-label": own.preview, lang })
            .children(isOwn ? Prose(h, value) : Unlinked(h, value)),
      );
    },
  });
};
