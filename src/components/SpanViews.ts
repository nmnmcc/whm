/** Which days a page is about: one of the usual spans by a press, or any days. */
import { Array, Equal, Option, Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { CalendarDate } from "#domain/CalendarDate";
import { Span, SpanName, usualSpans } from "#domain/Spans";

import { Filter, FilterDay } from "./Filter.ts";
import { PatchAddress } from "./Searching.ts";
import { Views } from "./Views.ts";
import { Words } from "./Words.ts";

/** Stands for days that somebody chooses one by one. */
const days = "days";

const Message = UiSchema.TaggedEnum({ Picked: { value: Schema.String } });

/** The last twelve months, unless the page has something else in mind. */
const presetOf = ({ preset = "twelve_months" }: { readonly preset?: SpanName | undefined }): SpanName => preset;

export const SpanViews = Html.component({
  name: "SpanViews",
  props: Schema.Struct({
    /** The one that the page is about. */
    span: Span,
    /** The one that it is about unless somebody asks for another. */
    preset: Schema.optional(SpanName),
    /** What was asked for. */
    from: Schema.UndefinedOr(CalendarDate),
    until: Schema.UndefinedOr(CalendarDate),
    today: CalendarDate,
  }),
  model: Schema.Struct({ isByDays: Schema.Boolean }),
  message: Message,
  reads: { words: Words },
})
  .make({
    init: () => ({ isByDays: false }),
    update: {
      Picked: ($, { value }) => {
        const name = Array.findFirst(SpanName.literals, (each) => each === value);
        return Option.match(name, {
          onNone: () => ({ isByDays: true }),
          onSome: (chosen) => {
            const { from, until } = usualSpans($.props.today)[chosen];
            const patch = chosen === presetOf($.props) ? { from: undefined, until: undefined } : { from, until };
            return $.set({ isByDays: false }).run(PatchAddress.make({ patch, isStep: true }).pipe(Command.asNoop));
          },
        });
      },
    },
    view: (h, { isByDays }) => {
      const own = h.reads.words.messages.common.spans;
      const { from, span, today, until } = h.props;
      const usual = usualSpans(today);
      // In January, this month is this year as well. The first one that fits is the one that is meant.
      const chosen = isByDays
        ? Option.none()
        : Array.findFirst(from === undefined && until === undefined ? [presetOf(h.props)] : SpanName.literals, (name) =>
            Equal.equals(usual[name], span),
          );
      const isOther = Option.isNone(chosen);
      return h.div.class("stack stack-s").children(
        Views(h, own.label, [
          ...Array.map(SpanName.literals, (value) => ({
            label: own.names[value],
            isCurrent: Option.contains(chosen, value),
            onPress: Message.Picked({ value }),
          })),
          { label: own.byDays, isCurrent: isOther, onPress: Message.Picked({ value: days }) },
        ]),
        isOther &&
          Filter(
            h,
            FilterDay({ label: own.from, name: "from", value: from, usual: span.from }),
            FilterDay({ label: own.until, name: "until", value: until, usual: span.until }),
          ),
      );
    },
  })
  .pipe(Component.provide(PatchAddress.layer));
