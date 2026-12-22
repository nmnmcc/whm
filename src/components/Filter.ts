/**
 * What narrows a list down: a field to search in, and a chip for each choice.
 * It stands in the address, so that the result can be linked and reloaded, and
 * takes effect at once.
 */
import { Button } from "@nmnmcc/material/Button";
import { DatePickerDialog } from "@nmnmcc/material/DatePicker";
import { Icon } from "@nmnmcc/material/Icon";
import { IconButton } from "@nmnmcc/material/IconButton";
import { Menu, MenuItem } from "@nmnmcc/material/Menu";
import { Ripple } from "@nmnmcc/material/Ripple";
import { Array, Effect, Option, Schema, Stream, Record } from "effect";
import { Command, Component, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { CalendarDate, fromMidnight, midnight } from "#domain/CalendarDate";
import { SpanName, usualSpans } from "#domain/Spans";

import { PatchAddress } from "./Searching.ts";
import { Words } from "./Words.ts";

const about = { label: Schema.String, name: Schema.String, value: Schema.UndefinedOr(Schema.String) };
const Day = Schema.Struct({ name: Schema.String, value: Schema.UndefinedOr(CalendarDate) });

/** A part of a filter. Its name is the one in the search of the route. */
const Part = Schema.TaggedUnion({
  Text: about,
  Day: {
    label: Schema.String,
    ...Day.fields,
    /** The one that counts without a choice, if it is known. */
    usual: Schema.UndefinedOr(CalendarDate),
  },
  /** The days between two, one of the usual spans or any. */
  Span: { label: Schema.String, from: Day, until: Day },
  Choice: {
    ...about,
    options: Schema.Array(Schema.Struct({ value: Schema.String, label: Schema.String })),
    /** What is shown without a choice, if that is not everything. */
    none: Schema.UndefinedOr(Schema.String),
  },
});
type Part = typeof Part.Type;

/** What the address has of it: one name, or two for the ends of a span. */
const entriesOf = (part: Part): ReadonlyArray<{ readonly name: string; readonly value: string | undefined }> =>
  part._tag === "Span" ? [part.from, part.until] : [part];

interface Named<A extends string> {
  readonly label: string;
  readonly name: string;
  readonly value: A | undefined;
}

export const FilterText = (named: Named<string>): Part => ({ _tag: "Text", ...named });

export const FilterDay = ({ usual, ...named }: Named<CalendarDate> & { readonly usual?: CalendarDate }): Part => ({
  _tag: "Day",
  usual,
  ...named,
});

export const FilterSpan = (span: Omit<Extract<Part, { readonly _tag: "Span" }>, "_tag">): Part => ({
  _tag: "Span",
  ...span,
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
  Chosen: {
    patch: Schema.Record(Schema.String, Schema.UndefinedOr(Schema.String)),
    byDays: Schema.NullOr(Schema.String),
  },
  /** Somebody wants to choose the days of a span one by one. */
  WantedDays: { name: Schema.String },
  Opened: { name: Schema.NullOr(Schema.String) },
  Emptied: {},
});

/** Without a choice nothing is in the address, so that no choice can ever be called like this. */
const anything = "";

/** Stands for days that somebody chooses one by one. */
const days = "days";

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
    /** The choice whose menu is open, or the day whose calendar is. */
    open: Schema.NullOr(Schema.String),
    /** The span whose days are chosen one by one, even if they are those of a usual one. */
    byDays: Schema.NullOr(Schema.String),
  }),
  message: Message,
  reads: { words: Words },
})
  .make({
    init: () => ({ typed: null, open: null, byDays: null }),
    update: ($, message) => {
      return Message.match(message, {
        Typed: (typed) => $.evolve({ typed: () => typed }),
        Rested: () => {
          const { typed } = $.model;
          return typed === null
            ? $.model
            : $.evolve({ typed: () => null }).run(narrow({ [typed.name]: given(typed.text) }));
        },
        Chosen: ({ byDays, patch }) => $.evolve({ open: () => null, byDays: () => byDays }).run(narrow(patch)),
        WantedDays: ({ name }) => $.evolve({ open: () => null, byDays: () => name }),
        Opened: ({ name }) => $.evolve({ open: () => name }),
        Emptied: () =>
          $.set({ typed: null, open: null, byDays: null }).run(
            narrow(
              Record.fromEntries(
                Array.map(Array.flatMap($.props.parts, entriesOf), ({ name }) => [name, undefined] as const),
              ),
            ),
          ),
      });
    },
    subscriptions: ({ model: { typed } }) => [
      typed !== null &&
        Subscription.make("resting", [typed.name, typed.text], () =>
          Stream.fromEffect(Effect.as(Effect.sleep("300 millis"), Message.Rested())),
        ),
    ],
    view: (h, { byDays, open, typed }) => {
      const { parts } = h.props;
      const { format, messages, today } = h.reads.words;
      const { common } = messages;
      const chip = (isSet: boolean) =>
        h.button.class("chip md-interactive").attrs({ type: "button", "data-set": isSet ? "" : undefined });

      /** A chip whose menu has the choices, of which the first one lets everything through. */
      const choice = (
        name: string,
        label: string,
        {
          none = common.any,
          options,
          value = anything,
        }: Partial<Pick<typeof Part.cases.Choice.Type, "none" | "value">> &
          Pick<typeof Part.cases.Choice.Type, "options">,
        pick: (value: string | undefined) => typeof Message.Type,
      ) => {
        const chosen = Array.findFirst(options, (option) => option.value === value);
        const all = [{ value: anything, label: none }, ...options];
        return Menu(h, {
          key: name,
          props: {
            open: open === name,
            items: Array.map(all, (option) => ({ ...option, checked: option.value === value })),
          },
          onEmit: (event) =>
            event._tag === "Picked"
              ? pick(given(event.value))
              : event._tag === "RequestedOpen"
                ? Message.Opened({ name })
                : event._tag === "RequestedClose"
                  ? Message.Opened({ name: null })
                  : undefined,
          view: (menu) =>
            h.div.class("chip-menu").children(
              menu.trigger({
                element: chip(Option.isSome(chosen))
                  .attr("title", label)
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
      };

      /** A chip that opens a calendar. A day that is known without a choice cannot be taken away. */
      const day = (label: string, { name, value }: typeof Day.Type, usual?: CalendarDate) => {
        const shown = value ?? usual;
        return h.div
          .key(name)
          .class("chip-menu")
          .children(
            chip(value !== undefined)
              .attr("aria-haspopup", "dialog")
              .on("click", Message.Opened({ name }))
              .children(
                Ripple(h),
                h.span(label),
                shown !== undefined && h.span(format.day(shown)),
                Icon(h, "calendar_today"),
              ),
            DatePickerDialog(h, {
              props: {
                open: open === name,
                value: shown === undefined ? null : midnight(shown),
                today: midnight(today),
                locale: format.locale,
                clearable: usual === undefined,
              },
              onEmit: {
                Confirmed: ({ date }) =>
                  Message.Chosen({ patch: { [name]: date === null ? undefined : fromMidnight(date) }, byDays }),
                RequestedClose: () => Message.Opened({ name: null }),
              },
            }),
          );
      };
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
                  onPress: Message.Chosen({ patch: { [name]: undefined }, byDays }),
                }),
            );
        },
        Day: ({ label, usual, ...each }) => day(label, each, usual),
        Span: ({ from, label, until }) => {
          const usual = usualSpans(today);
          const isAsked = from.value !== undefined || until.value !== undefined;
          const chosen = Array.findFirst(
            SpanName.literals,
            (name) => usual[name].from === from.value && usual[name].until === until.value,
          );
          const isByDays = byDays === from.name || (isAsked && Option.isNone(chosen));
          return h.div
            .key(from.name)
            .class("as-is")
            .children(
              choice(
                from.name,
                label,
                {
                  value: isByDays ? days : Option.getOrUndefined(chosen),
                  options: [
                    ...Array.map(SpanName.literals, (value) => ({ value, label: common.spans.names[value] })),
                    { value: days, label: common.spans.byDays },
                  ],
                },
                (value) => {
                  if (value === days) return Message.WantedDays({ name: from.name });
                  const span = Option.map(
                    Array.findFirst(SpanName.literals, (name) => name === value),
                    (name) => usual[name],
                  );
                  return Message.Chosen({
                    patch: Option.match(span, {
                      onNone: () => ({ [from.name]: undefined, [until.name]: undefined }),
                      onSome: (those) => ({ [from.name]: those.from, [until.name]: those.until }),
                    }),
                    byDays: null,
                  });
                },
              ),
              isByDays && day(common.spans.from, from),
              isByDays && day(common.spans.until, until),
            );
        },
        Choice: ({ label, name, none, options, value }) =>
          choice(name, label, { none, options, value }, (picked) =>
            Message.Chosen({ patch: { [name]: picked }, byDays }),
          ),
      });
      return h.div
        .class("filter")
        .attr("role", "search")
        .children(
          ...Array.map(parts, part),
          Array.some(Array.flatMap(parts, entriesOf), ({ value }) => value !== undefined) &&
            Button(h, { label: common.clearAll, color: "text", onPress: Message.Emptied() }),
        );
    },
  })
  .pipe(Component.provide(PatchAddress.layer));

/** Parts that do not apply are left out. */
export const Filter = <M>(h: Html.H<M>, ...parts: ReadonlyArray<Part | false>) =>
  Bar(h, { props: { parts: Array.filter(parts, (part) => part !== false) } });
