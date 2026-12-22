/**
 * What narrows a list down: a field to search in, and a chip for each choice.
 * It stands in the address, so that the result can be linked and reloaded, and
 * takes effect at once.
 */
import { Button } from "@nmnmcc/material/Button";
import { Icon } from "@nmnmcc/material/Icon";
import { IconButton } from "@nmnmcc/material/IconButton";
import { Menu, MenuItem } from "@nmnmcc/material/Menu";
import { Ripple } from "@nmnmcc/material/Ripple";
import { Array, Effect, Option, Schema, Stream, Record } from "effect";
import { Command, Component, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { PatchAddress } from "./Searching.ts";
import { Words } from "./Words.ts";

const about = { label: Schema.String, name: Schema.String, value: Schema.UndefinedOr(Schema.String) };

/** A part of a filter. Its name is the one in the search of the route. */
const Part = Schema.TaggedUnion({
  Text: about,
  /** A field for a day never stays empty if it is known which one counts without a choice. */
  Day: { ...about, usual: Schema.UndefinedOr(Schema.String) },
  Choice: {
    ...about,
    options: Schema.Array(Schema.Struct({ value: Schema.String, label: Schema.String })),
    /** What is shown without a choice, if that is not everything. */
    none: Schema.UndefinedOr(Schema.String),
  },
});
type Part = typeof Part.Type;

interface Named<A extends string> {
  readonly label: string;
  readonly name: string;
  readonly value: A | undefined;
}

export const FilterText = (named: Named<string>): Part => ({ _tag: "Text", ...named });

export const FilterDay = ({ usual, ...named }: Named<string> & { readonly usual?: string }): Part => ({
  _tag: "Day",
  usual,
  ...named,
});

export const FilterChoice = <A extends string>({
  none,
  ...choice
}: Named<A> & {
  readonly options: ReadonlyArray<{ readonly value: A; readonly label: string }>;
  readonly none?: string;
}): Part => ({ _tag: "Choice", none, ...choice });

const Message = UiSchema.TaggedEnum({
  Typed: { name: Schema.String, text: Schema.String },
  /** Nobody typed for a moment. */
  Rested: {},
  Chosen: { name: Schema.String, value: Schema.UndefinedOr(Schema.String) },
  Opened: { name: Schema.NullOr(Schema.String) },
  Emptied: {},
});

/** Without a choice nothing is in the address, so that no choice can ever be called like this. */
const anything = "";

const given = (text: string) => (text === anything ? undefined : text);

/** The entries before the first one shown belong to another list. */
const narrow = (patch: Readonly<Record<string, string | undefined>>) =>
  PatchAddress.make({ patch: { before: undefined, ...patch }, isStep: false }).pipe(Command.asNoop);

const Bar = Html.component({
  name: "Filter",
  props: Schema.Struct({ parts: Schema.Array(Part) }),
  model: Schema.Struct({
    /** What is in a field, and not in the address yet. */
    typed: Schema.NullOr(Schema.Struct({ name: Schema.String, text: Schema.String })),
    /** The choice whose menu is open. */
    open: Schema.NullOr(Schema.String),
  }),
  message: Message,
  reads: { words: Words },
})
  .make({
    init: () => ({ typed: null, open: null }),
    update: ($, message) => {
      return Message.match(message, {
        Typed: (typed) => $.evolve({ typed: () => typed }),
        Rested: () => {
          const { typed } = $.model;
          return typed === null
            ? $.model
            : $.evolve({ typed: () => null }).run(narrow({ [typed.name]: given(typed.text) }));
        },
        Chosen: ({ name, value }) => $.evolve({ open: () => null }).run(narrow({ [name]: value })),
        Opened: ({ name }) => $.evolve({ open: () => name }),
        Emptied: () =>
          $.set({ typed: null, open: null }).run(
            narrow(Record.fromEntries(Array.map($.props.parts, ({ name }) => [name, undefined]))),
          ),
      });
    },
    subscriptions: ({ model: { typed } }) => [
      typed !== null &&
        Subscription.make("resting", [typed.name, typed.text], () =>
          Stream.fromEffect(Effect.as(Effect.sleep("300 millis"), Message.Rested())),
        ),
    ],
    view: (h, { open, typed }) => {
      const { parts } = h.props;
      const { common } = h.reads.words.messages;
      const part = Part.match({
        Text: ({ label, name, value }) => {
          const text = typed?.name === name ? typed.text : (value ?? "");
          return h.label
            .key(name)
            .class("search")
            .children(
              Icon(h, "search"),
              h.input
                .attrs({ type: "search", name, placeholder: label, "aria-label": label, autocomplete: "off" })
                .value(text)
                .on("input", (typing) => Message.Typed({ name, text: typing.value })),
              text !== "" &&
                IconButton(h, {
                  icon: "close",
                  ariaLabel: common.clear,
                  size: "small",
                  onPress: Message.Chosen({ name, value: undefined }),
                }),
            );
        },
        Day: ({ label, name, usual, value }) =>
          h.label
            .key(name)
            .class("day")
            .attr("data-set", value === undefined ? undefined : "")
            .children(
              h.span(label),
              h.input
                .attrs({ type: "date", name })
                .value(value ?? usual ?? "")
                .on("change", (picked) => Message.Chosen({ name, value: given(picked.value) })),
            ),
        Choice: ({ label, name, none, options, value }) => {
          const chosen = Array.findFirst(options, (option) => option.value === value);
          const all = [{ value: anything, label: none ?? common.any }, ...options];
          return Menu(h, {
            key: name,
            props: {
              open: open === name,
              items: Array.map(all, (option) => ({ ...option, checked: option.value === (value ?? anything) })),
            },
            onEmit: (event) =>
              event._tag === "Picked"
                ? Message.Chosen({ name, value: given(event.value) })
                : event._tag === "RequestedOpen"
                  ? Message.Opened({ name })
                  : event._tag === "RequestedClose"
                    ? Message.Opened({ name: null })
                    : undefined,
            view: (menu) =>
              h.div.class("chip-menu").children(
                menu.trigger({
                  element: h.button
                    .class("chip md-interactive")
                    .attrs({ type: "button", title: label, "data-set": Option.isSome(chosen) ? "" : undefined })
                    .children(
                      Ripple(h),
                      h.span(Option.match(chosen, { onNone: () => label, onSome: (option) => option.label })),
                      Icon(h, "arrow_drop_down"),
                    ),
                }),
                menu.positioner(h.div).children(
                  menu.popup(h.div.attr("aria-label", label)).children(
                    menu.radioGroup(h.div).children(
                      Array.map(all, (option) =>
                        menu.radioItem({
                          element: MenuItem(h, { label: option.label }),
                          value: option.value,
                          closeOnClick: true,
                        }),
                      ),
                    ),
                  ),
                ),
              ),
          });
        },
      });
      return h.div
        .class("filter")
        .attr("role", "search")
        .children(
          ...Array.map(parts, part),
          Array.some(parts, ({ value }) => value !== undefined) &&
            Button(h, { label: common.clearAll, color: "text", onPress: Message.Emptied() }),
        );
    },
  })
  .pipe(Component.provide(PatchAddress.layer));

/** Parts that do not apply are left out. */
export const Filter = <M>(h: Html.H<M>, ...parts: ReadonlyArray<Part | false>) =>
  Bar(h, { props: { parts: Array.filter(parts, (part) => part !== false) } });
