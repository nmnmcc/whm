/** Which time a report is about: one of the usual spans by a press, or any days. */
import { ChipSet, ChipSetItem } from "@nmnmcc/material/Chip";
import { Array, Equal, Option, Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterDay } from "#components/Filter";
import { PatchAddress } from "#components/Searching";
import { CalendarDate } from "#domain/CalendarDate";
import { Span, SpanName, usualSpans } from "#domain/Spans";

import { Texts } from "../../Texts.ts";

/** Stands for days that somebody chooses one by one. */
const days = "days";

const Message = UiSchema.TaggedEnum({ Picked: { value: Schema.String } });

export const SpanChips = Html.component({
  name: "SpanChips",
  props: Schema.Struct({
    /** The one that the report is about. */
    span: Span,
    /** What was asked for. Without it, the report is about the last twelve months. */
    from: Schema.UndefinedOr(CalendarDate),
    until: Schema.UndefinedOr(CalendarDate),
    today: CalendarDate,
  }),
  model: Schema.Struct({ isByDays: Schema.Boolean }),
  message: Message,
  reads: { texts: Texts },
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
            const patch = chosen === "twelve_months" ? { from: undefined, until: undefined } : { from, until };
            return $.set({ isByDays: false }).run(PatchAddress.make({ patch, isStep: true }).pipe(Command.asNoop));
          },
        });
      },
    },
    view: (h, { isByDays }) => {
      const { reports: own } = h.reads.texts;
      const { from, span, today, until } = h.props;
      const usual = usualSpans(today);
      // In January, this month is this year as well. The first one that fits is the one that is meant.
      const chosen = isByDays
        ? Option.none()
        : Array.findFirst(
            from === undefined && until === undefined ? (["twelve_months"] as const) : SpanName.literals,
            (name) => Equal.equals(usual[name], span),
          );
      const isOther = Option.isNone(chosen);
      return h.div.class("stack stack-s").children(
        ChipSet(h, {
          props: {
            label: own.span,
            selection: "single",
            chips: [
              ...Array.map(SpanName.literals, (value) =>
                ChipSetItem.Filter({
                  value,
                  label: own.spans[value],
                  selected: Option.contains(chosen, value),
                }),
              ),
              ChipSetItem.Filter({ value: days, label: own.byDays, icon: "date_range", selected: isOther }),
            ],
          },
          onEmit: (event) => (event._tag === "Toggled" ? Message.Picked({ value: event.value }) : undefined),
        }),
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
