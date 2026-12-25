/** The fields of time that was worked: how long, or from when until when, on what, by whom, and whether it costs something. */
import { Array, DateTime, Option, Schema } from "effect";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Reckoned } from "#components/Reckoned";
import type { Wording } from "#components/Words";
import { costOf } from "#domain/Billables";
import * as CalendarDate from "#domain/CalendarDate";
import { noNumber } from "#domain/Problem";
import { hoursOf, minutesIn, type ProjectView, type TimeInput, TimeSpan } from "#domain/Projects";

import type { Reads } from "./Frame.ts";
import type { workersIn } from "./Queries.ts";

type Written = typeof TimeInput.Encoded;
type WrittenSpan = Written["span"];

const read = Schema.decodeOption(TimeSpan);
const isDay = Schema.is(CalendarDate.CalendarDate);
const usualMinutes = 60;

/** How many minutes were filled in, if they are enough to count with. */
const minutesOf = (span: WrittenSpan, now: DateTime.Utc): Option.Option<number> =>
  Option.map(read(span), (known) => minutesIn(known, now));

/** The same time as some of a day. */
const asDay = (span: WrittenSpan, { format, openedAt }: Wording): WrittenSpan =>
  span._tag === "Day"
    ? span
    : {
        _tag: "Day",
        day: format.dayOf(span.startedAt),
        minutes: Option.getOrElse(minutesOf(span, openedAt), () => noNumber),
      };

/** The same time as it may have been on the clock: until now, or as late on another day. */
const asClock = (span: WrittenSpan, { openedAt, today }: Wording): WrittenSpan => {
  if (span._tag === "Clock") return span;
  const minutes = Option.getOrElse(minutesOf(span, openedAt), () => usualMinutes);
  const endedAt = DateTime.subtract(openedAt, { days: isDay(span.day) ? CalendarDate.daysUntil(span.day, today) : 0 });
  return { _tag: "Clock", startedAt: DateTime.subtract(endedAt, { minutes }), endedAt };
};

/** What was worked before it is filled in. */
export const blankTime = (adminId: Written["adminId"], today: CalendarDate.CalendarDate): Written => ({
  adminId,
  taskId: null,
  span: { _tag: "Day", day: today, minutes: noNumber },
  note: "",
  isCharged: true,
});

export const TimeFields = <M>(
  h: Html.H<M>,
  { texts, words }: Reads,
  form: Fields.Parts<Written>,
  { billing, costs, tasks }: ProjectView,
  /** Who can have worked. None for those who may only enter their own time. */
  people: ReturnType<typeof workersIn> | null,
) => {
  const { messages } = words;
  const { project: shown } = messages.common;
  const { forms, time: own } = texts.projects;
  const fields = Fields.of(h, words, form);
  const span = fields.cell("span");
  const { value: worked } = span;
  const rate = billing === null || costs.terms._tag !== "Hours" ? null : billing.rate;
  return [
    fields.segments<WrittenSpan["_tag"]>(
      {
        path: "way",
        value: worked._tag,
        set: (way) => span.set(way === "Day" ? asDay(worked, words) : asClock(worked, words)),
      },
      {
        label: own.how,
        options: [
          { value: "Day", label: own.duration },
          { value: "Clock", label: own.fromUntil },
        ],
      },
    ),
    h.div.class("columns columns-s").children(
      fields.optionalSelect(fields.cell("taskId"), {
        label: shown.task,
        none: own.noTask,
        options: Array.map(tasks, (task) => ({ value: task.id, label: task.title })),
      }),
      people !== null && fields.select(fields.cell("adminId"), { label: own.who, options: people }),
    ),
    worked._tag === "Day"
      ? h.div
          .key("day")
          .class("columns columns-s")
          .children(
            fields.day(Form.at({ ...span, value: worked }, "day"), { label: own.day }),
            fields.duration(Form.at({ ...span, value: worked }, "minutes"), { label: own.duration, unit: own.unit }),
          )
      : h.div
          .key("clock")
          .class("columns columns-s")
          .children(
            fields.moment(Form.at({ ...span, value: worked }, "startedAt"), { label: shown.began }),
            fields.moment(Form.at({ ...span, value: worked }, "endedAt"), { label: own.ended }),
          ),
    fields.area(fields.cell("note"), { label: own.note, hint: own.noteHint, rows: 3 }),
    billing !== null && rate !== null && fields.checkbox(fields.cell("isCharged"), { label: own.isCharged }),
    billing !== null &&
      rate !== null &&
      form.whole.value.isCharged &&
      h.div.class("columns columns-s").children(
        Reckoned(h, words, { name: "rate", label: forms.rate, amount: rate, currency: billing.currency }),
        Reckoned(h, words, {
          name: "amount",
          label: messages.document.amount,
          amount: Option.getOrNull(
            Option.map(minutesOf(worked, words.openedAt), (minutes) =>
              costOf({ _tag: "Hours", hours: hoursOf(minutes), rate }),
            ),
          ),
          currency: billing.currency,
        }),
      ),
  ] as const;
};
