/**
 * Work on several things of a list at once. The list around its rows keeps
 * which of them are chosen, in a bar that is there as long as some are. What
 * is in the bar works on them and tells the list what was refused: that stays
 * chosen, with the reason, and everything else is done.
 */
import { Array, Record, Schema, Struct } from "effect";
import { Component, UiSchema, type View } from "effect/ui";
import { Html, HtmlCommand } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import * as Action from "#components/Action";
import { Button, IconButton, Look } from "#components/Button";
import { Doubt } from "#components/Doubt";
import { explain } from "#components/Failure";
import type { Sender } from "#components/Form";
import { told } from "#components/Toasts";
import type { Wording } from "#components/Words";
import { Refused } from "#domain/Errors";
import type { Need } from "#domain/Permission";
import { Refusals } from "#domain/Several";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { Texts } from "./Texts.ts";

const Ids = Schema.Array(Schema.String);

const Message = UiSchema.TaggedEnum({
  Chose: { ids: Ids },
  /** Something was done to those that are chosen, except to these. */
  Worked: { refused: Refusals(Schema.String) },
  Cleared: {},
  Returned: {},
});
export const { Chose, Worked } = Message;

const Place = Html.ref("Several", "div");

/** The bar has gone, and what had the focus in it. */
const back = HtmlCommand.focus(Place, () => Message.Returned());

/** What is chosen, for the rows of the list, or nothing if nothing can be done to several of them. */
export const Chosen = Component.sharedKey({
  name: "Several",
  schema: Schema.NullOr(Ids),
  message: Message,
  receives: ["Chose", "Worked"],
});

const Scope = Html.component({
  name: "Several",
  props: Schema.Struct({
    /** The rows, by what they are called. What has left the list meanwhile is not meant any more. */
    shown: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String })),
    /** Whether whoever looks can do anything to several of them. */
    isOpen: Schema.Boolean,
  }),
  model: Schema.Struct({ chosen: Ids, refused: Message.cases.Worked.fields.refused }),
  message: Message,
  reads: { texts: Texts },
  shares: {
    key: Chosen,
    value: ({ model, props }) =>
      props.isOpen ? Array.intersection(Array.map(props.shown, Struct.get("id")), model.chosen) : null,
    schema: Schema.NullOr(Ids),
    receives: ["Chose", "Worked"],
  },
}).make({
  init: () => ({ chosen: [], refused: [] }),
  update: ($, message) =>
    Message.match(message, {
      Chose: ({ ids }) => ({ chosen: ids, refused: [] }),
      Worked: ({ refused }) => {
        const next = $.set({ chosen: Array.map(refused, Struct.get("id")), refused });
        return Array.isReadonlyArrayEmpty(refused)
          ? next.run(back).send(ToastProvider, told($.reads.texts.sales.several.done))
          : next;
      },
      Cleared: () => $.set({ chosen: [], refused: [] }).run(back),
      Returned: () => $.model,
    }),
  parts: (p, { chosen, refused }) => ({
    root: p.part("div", (b) => b.ref(Place).attr("tabindex", "-1")),
    chosen: Array.intersection(Array.map(p.props.shown, Struct.get("id")), chosen),
    refused: Array.flatMap(p.props.shown, ({ id, name }) =>
      Array.map(
        Array.filter(refused, (refusal) => refusal.id === id),
        (refusal) => ({ ...refusal, name }),
      ),
    ),
    clear: p.part("button", (b) => b.on("click", Message.Cleared())),
    all: p.part("button", (b) => b.on("click", Message.Chose({ ids: Array.map(p.props.shown, Struct.get("id")) }))),
  }),
});

/**
 * Puts the bar below some rows. On a wide screen as on a narrow one it stays at the lower edge while the list goes by.
 */
export const Several = <
  M,
  A extends { readonly id: string },
  Rows extends View.Children<M>,
  // Where nothing can be done there is nothing that would say what it needs, and without this it would need anything there is.
  const Actions extends View.Children<M> = [],
>(
  h: Html.H<M>,
  words: Wording,
  { sales: { several: own } }: StaffTexts,
  {
    actions,
    name,
    rows,
  }: {
    readonly rows: ReadonlyArray<A>;
    readonly name: (row: A) => string;
    /** What can be done to those that are chosen, or false for whoever may do none of it. */
    readonly actions: ((chosen: ReadonlyArray<A>) => Actions) | false;
  },
  ...children: Rows
) =>
  Scope(h, {
    props: {
      shown: Array.map(rows, (row) => ({ id: row.id, name: name(row) })),
      isOpen: actions !== false && Array.isReadonlyArrayNonEmpty(rows),
    },
    view: ({ all, chosen, clear, refused, root }) => {
      const isOpen = Array.isReadonlyArrayNonEmpty(chosen);
      return root(h.div.class("several")).children(
        ...children,
        h.div
          .key("several")
          .class(isOpen && "chosen")
          .attrs({ role: isOpen ? "group" : undefined, "aria-label": isOpen ? own.deed : undefined })
          .children(
            Array.isReadonlyArrayNonEmpty(refused) &&
              h.div
                .key("refused")
                .class("stack")
                .attr("role", "status")
                .children(
                  h.p(own.refused),
                  h.ul.children(
                    ...Array.map(
                      Record.toEntries(Array.groupBy(refused, (refusal) => explain(new Refused(refusal), words))),
                      ([reason, those]) =>
                        h.li
                          .key(reason)
                          .children(h.strong(words.format.list(Array.map(those, Struct.get("name")))), " – ", reason),
                    ),
                  ),
                ),
            // It is always there, as only what changes in it is read out.
            h.p
              .key("count")
              .attr("role", "status")
              .children(isOpen && own.count(words.format.number(chosen.length))),
            // On a small screen the list has no head with a box for all.
            isOpen &&
              chosen.length < rows.length &&
              h.div
                .key("all")
                .class("chosen-all")
                .children(all(Button(h, { label: own.all }))),
            isOpen &&
              h.div
                .key("actions")
                .class("row")
                .children(
                  ...(actions === false ? [] : actions(Array.filter(rows, ({ id }) => Array.contains(chosen, id)))),
                ),
            isOpen && clear(IconButton(h, { icon: "close", label: own.none })).key("clear"),
          ),
      );
    },
  });

/** A button in the bar that does something at the server. */
export const work = <Id extends string, Args, R>(
  name: string,
  id: Schema.Codec<Id, string>,
  {
    args,
    command,
    needs,
  }: {
    readonly command: Sender<Args, typeof Message.cases.Worked.Type.refused, R>;
    readonly args: (ids: ReadonlyArray<Id>) => Args;
    readonly needs?: Need;
  },
) => {
  const Deed = Action.make(`${name}Button`, Schema.Array(id), { command, args, needs });
  return Html.component({
    name,
    props: Schema.Struct({
      subject: Schema.Array(id),
      label: Schema.String,
      look: Schema.optionalKey(Look),
      doubt: Schema.optionalKey(Doubt),
    }),
    model: Schema.Null,
    message: Message.cases.Worked,
  }).make({
    init: () => null,
    update: ($, worked) => $.send(Chosen, worked),
    view: (h) => Deed(h, { props: h.props, onEmit: { Done: ({ result }) => Message.Worked({ refused: result }) } }),
  });
};
