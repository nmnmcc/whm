/**
 * A field in which one types a part of a name and takes one of those that are
 * found for it. The browser has no control for a list that comes from
 * elsewhere, so this one is of the kit, which knows the keys and what is said
 * of it to those who do not see it.
 */
import { Array, Option, Predicate, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Combobox } from "effect/ui/kit";

import { About, Field, saying } from "./Control.ts";
import { Icon } from "./Icon.ts";
import { Words } from "./Words.ts";

export const Offer = Schema.Struct({
  value: Schema.String,
  label: Schema.String,
  /** What tells those of the same name apart. */
  detail: Schema.optionalKey(Schema.String),
  /** It is found, so that nobody goes on looking for it, but cannot be taken. */
  disabled: Schema.optionalKey(Schema.Boolean),
});
export type Offer = typeof Offer.Type;

const Message = UiSchema.TaggedEnum({
  Opened: {},
  Closed: {},
  Typed: { text: Schema.String },
  Picked: { value: Schema.String },
});

const Events = UiSchema.TaggedEnum({
  Picked: { value: Schema.String },
  /** Somebody looks for something that may not be among the options yet. */
  Typed: { text: Schema.String },
});

export const Lookup = Html.component({
  name: "Lookup",
  props: Schema.Struct({
    about: About,
    /** What was found for the text, or the one that is chosen as long as nobody types. */
    options: Schema.Array(Offer),
    /** Nothing is chosen as long as there is none. */
    value: Schema.NullOr(Schema.String),
    /** What stands there as long as nothing is found. */
    empty: Schema.String,
  }),
  model: Schema.Struct({
    isOpen: Schema.Boolean,
    /** What someone looks for. Otherwise the name of what is chosen stands there. */
    typed: Schema.NullOr(Schema.String),
  }),
  message: Message,
  events: Events,
  reads: { words: Words },
}).make({
  init: () => ({ isOpen: false, typed: null }),
  update: {
    Opened: ($) => $.evolve({ isOpen: () => true }),
    Closed: () => ({ isOpen: false, typed: null }),
    Typed: ($, { text }) => $.set({ isOpen: true, typed: text }).emit(Events.Typed({ text })),
    Picked: ($, { value }) => $.set({ isOpen: false, typed: null }).emit(Events.Picked({ value })),
  },
  view: (h, { isOpen, typed }) => {
    const { about, empty, options, value } = h.props;
    const { words } = h.reads;
    const chosen = Array.findFirst(options, (option) => option.value === value);
    const details = new Map(Array.map(options, ({ detail, value: own }) => [own, detail] as const));
    return Combobox(h, {
      props: {
        open: isOpen,
        value: Option.isSome(chosen) ? value : null,
        items: options,
        required: about.isRequired,
        inputValue: typed ?? Option.match(chosen, { onNone: () => "", onSome: ({ label }) => label }),
        locale: words.language,
        autoHighlight: true,
        // It may match the text in something that its name does not say, such as an address.
        filter: "none",
      },
      onEmit: {
        RequestedOpen: () => Message.Opened(),
        RequestedClose: () => Message.Closed(),
        Picked: (picked) => (Predicate.isString(picked.value) ? Message.Picked({ value: picked.value }) : undefined),
        RequestedInputValue: ({ inputValue, reason }) =>
          reason === "input-change" || reason === "input-clear" ? Message.Typed({ text: inputValue }) : undefined,
        Highlighted: () => undefined,
        Settled: () => undefined,
      },
      view: (combobox) =>
        Field(
          h,
          words,
          about,
          combobox.inputGroup(h.div.class("box")).children(
            combobox.input(h.input.attrs({ ...saying(about), spellcheck: "false" })),
            Icon(h, "search"),
            combobox.positioner(h.div.class("lookup")).children(
              combobox.popup(h.div.class("lookup-list")).children(
                combobox.empty(h.div.class("field-hint")).children(empty),
                combobox.list(h.div).children(
                  ...Array.map(combobox.items, ({ label, value: own }) => {
                    const detail = details.get(own);
                    return combobox
                      .item({ element: h.div, value: own })
                      .class("menu-entry")
                      .children(
                        h.span
                          .class("menu-text")
                          .children(label, detail !== undefined && h.span.class("field-hint").children(detail)),
                      );
                  }),
                ),
              ),
            ),
          ),
        ),
    });
  },
});
