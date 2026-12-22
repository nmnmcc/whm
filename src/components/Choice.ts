/**
 * A choice of one from a list: a field that opens a menu. In a long list one
 * looks by typing. The library has no such field, so it is drawn here with the
 * same parts and measures as a text field.
 */
import { Icon } from "@nmnmcc/material/Icon";
import { Ripple } from "@nmnmcc/material/Ripple";
import { Array, Option, Predicate, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Combobox, Field, Select } from "effect/ui/kit";

import { Words } from "./Words.ts";

export const Offer = Schema.Struct({
  value: Schema.String,
  label: Schema.String,
  /** What tells those of the same name apart. */
  detail: Schema.optionalKey(Schema.String),
});
export type Offer = typeof Offer.Type;

/** From here on it is quicker to type a few letters than to look through the list. */
const manyOptions = 10;

const Message = UiSchema.TaggedEnum({
  Opened: {},
  Closed: {},
  Settled: { isOpen: Schema.Boolean },
  Typed: { text: Schema.String },
  Picked: { value: Schema.String },
});

const Events = UiSchema.TaggedEnum({
  Picked: { value: Schema.String },
  /** Somebody looks for something that may not be among the options yet. */
  Typed: { text: Schema.String },
});

const picked = ({ value }: { readonly value: string | ReadonlyArray<string> | null }) =>
  Predicate.isString(value) ? Message.Picked({ value }) : undefined;

export const Choice = Html.component({
  name: "Choice",
  props: Schema.Struct({
    label: Schema.String,
    options: Schema.Array(Offer),
    /** Nothing is chosen as long as there is none. */
    value: Schema.NullOr(Schema.String),
    hint: Schema.optionalKey(Schema.UndefinedOr(Schema.String)),
    problem: Schema.optionalKey(Schema.UndefinedOr(Schema.String)),
    isRequired: Schema.optionalKey(Schema.Boolean),
    /** If the options are only what was found for the text: what stands there as long as that is nothing. */
    empty: Schema.optionalKey(Schema.String),
    /** What the browser may fill in. */
    autocomplete: Schema.optionalKey(Schema.UndefinedOr(Schema.String)),
  }),
  model: Schema.Struct({
    isOpen: Schema.Boolean,
    /** The options are in the page only while they can be seen, as there may be hundreds in each of many fields. */
    isDrawn: Schema.Boolean,
    /** What someone looks for. Otherwise the name of the choice stands there. */
    typed: Schema.NullOr(Schema.String),
  }),
  message: Message,
  events: Events,
  reads: { words: Words },
}).make({
  init: () => ({ isOpen: false, isDrawn: false, typed: null }),
  update: {
    Opened: ($) => $.evolve({ isOpen: () => true, isDrawn: () => true }),
    Closed: ($) => $.evolve({ isOpen: () => false, typed: () => null }),
    Settled: ($, { isOpen }) => $.evolve({ isDrawn: () => isOpen }),
    Typed: ($, { text }) => $.set({ isOpen: true, isDrawn: true, typed: text }).emit(Events.Typed({ text })),
    Picked: ($, { value }) => $.evolve({ isOpen: () => false, typed: () => null }).emit(Events.Picked({ value })),
  },
  view: (h, { isDrawn, isOpen, typed }) => {
    const { autocomplete, empty, hint, isRequired = false, label, options, problem, value } = h.props;
    const { common } = h.reads.words.messages;
    const chosen = Array.findFirst(options, (option) => option.value === value);
    const name = Option.match(chosen, { onNone: () => "", onSome: (option) => option.label });

    const shared = {
      open: isOpen,
      value: Option.isSome(chosen) ? value : null,
      items: options,
      required: isRequired,
      autoComplete: autocomplete,
    };
    const title = () => [label, isRequired && h.span.attr("aria-hidden", "true").children("*")] as const;
    const outline = h.fieldset
      .class("choice-outline")
      .attr("aria-hidden", "true")
      .children(h.legend(h.span(...title())));
    const arrow = Icon(h, "arrow_drop_down").class("choice-arrow");
    const details = new Map(Array.map(options, ({ detail, value: own }) => [own, detail] as const));
    const entry = (
      item: Html.Element<typeof Message.Type, never, Html.EventsOf<"div">, HTMLDivElement, "div">,
      { label: called, value: own }: Offer,
    ) => {
      const detail = details.get(own);
      return item
        .class("choice-option md-interactive")
        .children(
          Ripple(h),
          h.span.children(called, detail !== undefined && h.span.class("choice-detail").children(detail)),
          Icon(h, "check"),
        );
    };

    return Field(h, {
      props: {
        invalid: problem !== undefined,
        filled: Option.isSome(chosen),
        described: problem === undefined && hint !== undefined,
      },
      view: (field) => {
        const notes = [
          problem === undefined
            ? hint !== undefined && field.description(h.p.class("choice-note")).children(hint)
            : field.error(h.p.class("choice-note"))?.children(problem),
        ] as const;
        const root = field.root(field.focusWithin(h.div.class("choice").attr("data-open", isOpen ? "" : undefined)));

        if (empty === undefined && options.length < manyOptions) {
          return Select(h, {
            props: { ...shared, alignItemWithTrigger: false },
            onEmit: {
              RequestedOpen: () => Message.Opened(),
              RequestedClose: () => Message.Closed(),
              Picked: picked,
              Settled: ({ open }) => Message.Settled({ isOpen: open }),
            },
            view: (select) =>
              root.children(
                h.div
                  .class("choice-field")
                  .children(
                    outline,
                    select.label(h.div.class("choice-label")).children(...title()),
                    select.trigger(field.member(h.button.class("choice-control"))).children(select.value(h.span)),
                    arrow,
                  ),
                ...notes,
                select
                  .positioner(h.div.class("choice-positioner"))
                  .children(
                    select
                      .popup(h.div.class("choice-menu"))
                      .children(
                        ...Array.map(options, (option) =>
                          entry(select.item({ element: h.div, value: option.value }), option),
                        ),
                      ),
                  ),
              ),
          });
        }
        return Combobox(h, {
          props: {
            ...shared,
            inputValue: typed ?? name,
            locale: h.reads.words.language,
            autoHighlight: true,
            // What was found for the text may match it in something that its name does not say, such as an address.
            filter: empty === undefined ? "contains" : "none",
          },
          onEmit: {
            RequestedOpen: () => Message.Opened(),
            RequestedClose: () => Message.Closed(),
            Picked: picked,
            RequestedInputValue: ({ inputValue, reason }) =>
              reason === "input-change" || reason === "input-clear" ? Message.Typed({ text: inputValue }) : undefined,
            Highlighted: () => undefined,
            Settled: ({ open }) => Message.Settled({ isOpen: open }),
          },
          view: (combobox) =>
            root.children(
              combobox
                .inputGroup(h.div.class("choice-field"))
                .children(
                  outline,
                  combobox.label(h.div.class("choice-label")).children(...title()),
                  combobox.input(field.member(h.input.class("choice-control").attr("spellcheck", "false"))),
                  arrow,
                ),
              ...notes,
              combobox
                .positioner(h.div.class("choice-positioner"))
                .children(
                  combobox
                    .popup(h.div.class("choice-menu"))
                    .children(
                      combobox.empty(h.div.class("choice-note")).children(empty ?? common.notFound),
                      combobox
                        .list(h.div)
                        .children(
                          ...Array.map(isDrawn ? combobox.items : [], (option) =>
                            entry(combobox.item({ element: h.div, value: option.value }), option),
                          ),
                        ),
                    ),
                ),
            ),
        });
      },
    });
  },
});
