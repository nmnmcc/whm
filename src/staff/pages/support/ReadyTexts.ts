/**
 * What staff put into an answer without writing it: canned replies, as they read in this ticket, and links to articles of
 * the help. They see what it is before it stands in the answer.
 */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html, HtmlCommand } from "effect/ui/html";
import { ListNavigation } from "effect/ui/kit";

import { Button } from "#components/Button";
import { Icon } from "#components/Icon";
import { inserted } from "#components/Insertion";
import { foreign } from "#components/Prose";
import { Words } from "#components/Words";
import { Caret, Changed } from "#components/Writing";
import { CannedReplyId, TicketId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import type { FilledPart } from "#domain/Placeholders";
import type { ReadyTexts as Found } from "#domain/Support";

import { queries } from "../../Client.ts";

class FindReadyTexts extends UiHttpApi.QueryService<FindReadyTexts>()("staff/FindReadyTexts", {
  ...queries,
  group: "staffTickets",
  endpoint: "readyTexts",
}) {}

const Entry = Html.ref("ReadyEntry", "button");

interface Offer {
  readonly id: string;
  readonly name: string;
  readonly category: string;
  /** The languages of the name and of the text, where they are not that of the page. */
  readonly nameIn: Language | undefined;
  readonly textIn: Language | undefined;
  readonly parts: ReadonlyArray<FilledPart>;
  /** What stands in the message once it is chosen. */
  readonly addition: string;
  readonly cannedId: CannedReplyId | null;
}

/** The text with what was chosen in it, and the canned reply that it was. */
export const chosen = { text: Schema.String, cannedId: Schema.NullOr(CannedReplyId) };

const Message = UiSchema.TaggedEnum({
  Opened: {},
  Closed: {},
  Typed: { text: Schema.String },
  Shown: { id: Schema.String },
  Inserted: { ...chosen, end: Schema.Int },
  /** The message has changed, as by what was put into it. */
  Rewritten: {},
  /** A key that had nothing to do. It is not meant for the form around the search. */
  Held: {},
});
const Events = UiSchema.TaggedEnum({ Inserted: chosen });

/** A button that opens the search, within a form for a message. */
export const ReadyTexts = Html.component({
  name: "ReadyTexts",
  props: Schema.Struct({
    ticketId: TicketId,
    /** What stands in the message so far. */
    text: Schema.String,
    /** What the button is for. It comes first, and the other after it. */
    first: Schema.Literals(["replies", "articles"]),
    names: Schema.Struct({ replies: Schema.String, articles: Schema.String }),
  }),
  model: Schema.Struct({
    isOpen: Schema.Boolean,
    search: Schema.String,
    /** The entry that they chose to look at. Until then it is the first. */
    shown: Schema.NullOr(Schema.String),
    /** Where one goes on writing as soon as what was chosen stands in the message. */
    end: Schema.NullOr(Schema.Int),
  }),
  message: Message,
  events: Events,
  reads: { words: Words, caret: { provider: Caret, optional: true } },
  queries: {
    found: {
      query: FindReadyTexts,
      args: ({ model: { isOpen, search }, props: { ticketId } }) =>
        isOpen ? { params: { id: ticketId }, query: search === "" ? {} : { search } } : undefined,
      debounce: "150 millis",
    },
  },
})
  .make({
    init: () => ({ isOpen: false, search: "", shown: null, end: null }),
    onPropsChange: ({ text }, previous) => (text === previous.text ? undefined : Message.Rewritten()),
    update: {
      Opened: () => ({ isOpen: true, search: "", shown: null, end: null }),
      Closed: ($) => ({ ...$.model, isOpen: false }),
      Typed: ($, { text }) => ({ ...$.model, search: text, shown: null }),
      Shown: ($, { id }) =>
        $.set({ ...$.model, shown: id }).run(
          HtmlCommand.scrollIntoView(Entry.at(id), () => Message.Held(), { block: "nearest" }),
        ),
      Inserted: ($, { cannedId, end, text }) =>
        $.set({ ...$.model, isOpen: false, end }).emit(Events.Inserted({ text, cannedId })),
      Rewritten: ($) => {
        const { end } = $.model;
        return end === null
          ? $.model
          : $.set({ ...$.model, end: null }).send(Caret, Changed({ selection: { start: end, end } }));
      },
      Held: ($) => $.model,
    },
    view: (h, { isOpen, search, shown }) => {
      const { caret, words } = h.reads;
      const { common } = words.messages;
      const { first, names, text } = h.props;
      const { found } = h.queries;
      const { articles, replies } = Option.getOrElse(AsyncResult.value(found), (): Found => ({
        replies: [],
        articles: [],
      }));
      const groups = {
        replies: Array.map(replies, ({ category, id, language, name, parts }): Offer => ({
          id,
          name,
          category,
          nameIn: undefined,
          textIn: foreign(words, { language }),
          parts,
          addition: Array.join(Array.map(parts, Struct.get("text")), ""),
          cannedId: id,
        })),
        articles: Array.map(articles, ({ beginning, category, id, link, title }): Offer => ({
          id,
          name: title.text,
          category: category.text,
          nameIn: foreign(words, title),
          textIn: foreign(words, title),
          parts: [{ text: beginning, isFact: false }],
          addition: link,
          cannedId: null,
        })),
      };
      const kinds = first === "replies" ? (["replies", "articles"] as const) : (["articles", "replies"] as const);
      const put = ({ addition, cannedId }: Offer) => {
        const next = inserted(text, addition, caret?.selection ?? null);
        return Message.Inserted({ text: next.text, end: next.end, cannedId });
      };
      const entries = Array.flatMap(kinds, (kind) => groups[kind]);
      const at = Option.getOrElse(
        Array.findFirstIndex(entries, ({ id }) => id === shown),
        () => 0,
      );
      const current = entries[at];
      const beside = (direction: 1 | -1) =>
        Option.match(Array.get(entries, ListNavigation.step(at, entries.length - 1, direction)), {
          onNone: () => Message.Held(),
          onSome: ({ id }) => Message.Shown({ id }),
        });
      const idOf = (id: string) => h.id(`ready-${id}`);
      const title = names[first];
      return h.div.class("as-is").children(
        h.button
          .class("tool")
          .attr("type", "button")
          .on("click", Message.Opened())
          .children(Icon(h, first === "replies" ? "book" : "link"), title),
        h.dialog
          .class("panel palette palette-wide")
          .attr("aria-label", title)
          .modal(isOpen)
          .on("cancel", Message.Closed())
          .children(
            isOpen &&
              h.div.class("ready").children(
                h.div
                  .class("ready-search")
                  .on(
                    "keydown",
                    ({ composing, key }) =>
                      composing
                        ? undefined
                        : key === "ArrowDown"
                          ? beside(1)
                          : key === "ArrowUp"
                            ? beside(-1)
                            : key === "Enter"
                              ? // Until the answer to the last letter is there, it could be another entry than the one meant.
                                current === undefined || found.waiting
                                ? Message.Held()
                                : put(current)
                              : undefined,
                    { preventDefault: true },
                  )
                  .children(
                    h.div.class("palette-head").children(
                      Icon(h, "search"),
                      h.input
                        .attrs({
                          role: "combobox",
                          inputmode: "search",
                          autofocus: "",
                          autocomplete: "off",
                          "aria-label": title,
                          "aria-expanded": "true",
                          "aria-controls": h.id("ready"),
                          "aria-activedescendant": current === undefined ? undefined : idOf(current.id),
                        })
                        .value(search)
                        .on("input", ({ value }) => Message.Typed({ text: value })),
                      h.button
                        .class("tag")
                        .attrs({ type: "button", title: common.close })
                        .on("click", Message.Closed())
                        .children("Esc"),
                    ),
                    h.div
                      .class("palette-list")
                      .id(h.id("ready"))
                      .attrs({ role: "listbox", "aria-label": title })
                      .children(
                        ...Array.map(kinds, (kind) =>
                          Array.isReadonlyArrayEmpty(groups[kind])
                            ? null
                            : h.div
                                .key(kind)
                                .attrs({ role: "group", "aria-label": names[kind] })
                                .children(
                                  h.div.class("menu-title").attr("aria-hidden", "true").children(names[kind]),
                                  ...Array.map(groups[kind], ({ category, id, name, nameIn }) =>
                                    h.button
                                      .key(id)
                                      .ref(Entry.at(id))
                                      .class("palette-entry")
                                      .id(idOf(id))
                                      .attrs({
                                        type: "button",
                                        role: "option",
                                        tabindex: "-1",
                                        "aria-selected": id === current?.id ? "true" : "false",
                                        "data-highlighted": id === current?.id ? "" : undefined,
                                      })
                                      .on("click", Message.Shown({ id }))
                                      .children(
                                        h.span.class("palette-name").attr("lang", nameIn).children(name),
                                        h.span.class("palette-about").children(category),
                                      ),
                                  ),
                                ),
                        ),
                      ),
                  ),
                h.div
                  .class("ready-shown stack")
                  .attr("role", "status")
                  .children(
                    current === undefined
                      ? found.waiting
                        ? common.loading
                        : common.notFound
                      : h.h2.attr("lang", current.nameIn).children(current.name),
                    current !== undefined &&
                      h.p
                        .class("ready-text")
                        .attr("lang", current.textIn)
                        .children(
                          ...Array.map(current.parts, ({ isFact, text: part }, index) =>
                            isFact ? h.mark.key(`${index}`).children(part) : part,
                          ),
                        ),
                    current !== undefined &&
                      h.div
                        .class("row")
                        .children(
                          h.button
                            .class("button button-main")
                            .attr("type", "button")
                            .on("click", put(current))
                            .children(common.writing.insert),
                          Button(h, { label: common.cancel, onPress: Message.Closed() }),
                        ),
                  ),
              ),
          ),
      );
    },
  })
  .pipe(Component.provide([FindReadyTexts.layer]));
