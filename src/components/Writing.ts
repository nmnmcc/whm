/** The field for a text with Markdown: buttons for its marks and for texts that are ready, and how it will look. */
import { Button } from "@nmnmcc/material/Button";
import { Icon } from "@nmnmcc/material/Icon";
import { IconButton } from "@nmnmcc/material/IconButton";
import { Ripple } from "@nmnmcc/material/Ripple";
import { Array, Schema, String } from "effect";
import { UiSchema, type View } from "effect/ui";
import { Html, HtmlCommand } from "effect/ui/html";

import { isLatestFirst, type ReplyView } from "#domain/Support";

import type * as Fields from "./Fields.ts";
import type * as Form from "./Form.ts";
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

/** What is known of a text while somebody writes it, besides the text. */
const Pen = Html.component({
  name: "Pen",
  model: Schema.Struct({
    selection: Schema.NullOr(Span),
    /** The list of texts that is open. */
    open: Schema.NullOr(Schema.String),
    /** A part of the name of the text that they look for in it. */
    sought: Schema.String,
    /** Whether it is shown as it will look. */
    isShown: Schema.Boolean,
  }),
  message: Message,
}).make({
  init: () => ({ selection: null, open: null, sought: "", isShown: false }),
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
        // The key that sends a form is not meant for the one around it.
        .on("keydown", ({ key }) => (key === "Enter" ? Message.Placed() : undefined), { preventDefault: true }),
    ),
    looks: p.part("button", (b) =>
      b.attrs({ type: "button", "aria-pressed": isShown ? "true" : "false" }).on("click", Message.Looked()),
    ),
  }),
});

/** Texts that can be put into the one that somebody is writing. */
export interface Ready {
  readonly title: string;
  readonly texts: ReadonlyArray<{
    readonly id: string;
    readonly name: string;
    /** What shows which one it is, if the name does not. */
    readonly glimpse?: string;
    readonly text: string;
  }>;
}

/** What was said in a ticket, the latest first, to be answered part by part. */
export const quotesIn = <A extends ReplyView>(
  { format, messages }: Wording,
  replies: ReadonlyArray<A>,
  nameOf: (reply: A) => string,
): Ready => ({
  title: messages.common.writing.quoteFrom,
  texts: Array.map(isLatestFirst(replies) ? replies : Array.reverse(replies), (reply) => ({
    id: reply.id,
    name: `${nameOf(reply)} · ${format.instant(reply.createdAt)}`,
    glimpse: beginningOf(reply.message),
    text: quoted(reply.message),
  })),
});

/** As many are found without looking for them. */
const few = 5;

/** The marks are those that people know from other programs. Each has a button. */
export const Writing = <M, Whole extends object, C extends View.Content<M, any>>(
  h: Html.H<M>,
  words: Wording,
  form: Fields.Parts<Whole>,
  cell: Form.Cell<string, Whole>,
  {
    field,
    isOwn,
    label,
    lang,
    ready,
  }: {
    readonly label: string;
    /** Draws the field itself around its control. */
    readonly field: (control: Html.H<M>["textarea"]) => C;
    readonly isOwn: boolean;
    readonly lang: string | undefined;
    readonly ready: ReadonlyArray<Ready>;
  },
) => {
  const own = words.messages.common.writing;
  const { value } = cell;
  return Pen(h, {
    // A form can have several, such as one in each language.
    key: cell.path,
    view: ({ changes, isShown, looks, open, opens, seeks, selection, sought, text }) => {
      const mark = (icon: string, name: string, change: (text: string, selection: Selection | null) => Inserted) => {
        const next = change(value, selection);
        return changes(
          form.changes(IconButton(h, { icon, ariaLabel: name, size: "small" }), cell.set(next.text)),
          next,
        ).attr("title", name);
      };
      return h.div.class("stack").children(
        h.div.class("row-apart").children(
          h.label
            .class("writing-label")
            .attr("for", form.id(cell.path))
            .children(label, form.isRequired(cell, "") && "*"),
          h.div
            .class("marks")
            .attrs({ role: "group", "aria-label": own.marks })
            .children(
              mark("format_bold", own.bold, around("**")),
              mark("format_italic", own.italic, around("*")),
              mark("code", own.code, asCode),
              mark("link", own.link, around("[", "](https://)")),
              mark("format_list_bulleted", own.list, before("- ")),
              mark("format_quote", own.quote, before("> ")),
              looks(Button(h, { label: own.preview, size: "extraSmall", color: "text" })),
            ),
        ),
        Array.some(ready, ({ texts }) => Array.isReadonlyArrayNonEmpty(texts)) &&
          h.div
            .class("row")
            .children(
              ...Array.map(ready, ({ texts, title }) =>
                Array.isReadonlyArrayEmpty(texts)
                  ? null
                  : opens(
                      h.button.class("chip md-interactive").children(Ripple(h), title, Icon(h, "arrow_drop_down")),
                      title,
                    ),
              ),
            ),
        ...Array.map(ready, ({ texts, title }) =>
          open === title
            ? h.div
                .key(title)
                .class("card stack")
                .children(
                  texts.length > few &&
                    h.label
                      .class("search")
                      .children(
                        Icon(h, "search"),
                        seeks(h.input.attrs({ "aria-label": own.seek, placeholder: own.seek })),
                      ),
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
                              changes(
                                form.changes(
                                  Button(h, { label: name, color: "text", size: "small" }),
                                  cell.set(next.text),
                                ),
                                next,
                              ),
                              glimpse !== undefined && h.div.class("glimpse faint small").children(glimpse),
                            );
                        },
                      ),
                    ),
                )
            : null,
        ),
        field(text(h.textarea.attr("lang", lang))),
        isShown &&
          h.section
            .class("card")
            .attrs({ "aria-label": own.preview, lang })
            .children(isOwn ? Prose(h, value) : Unlinked(h, value)),
      );
    },
  });
};
