/** Within which time tickets are answered, when somebody is there to do it, and who is reminded of it. */
import { Array, Duration, Option, Predicate, Result, Schema, SchemaTransformation, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { IconButton } from "#components/Button";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Part } from "#components/Record";
import { Table } from "#components/Table";
import { Unfold } from "#components/Unfold";
import { Words } from "#components/Words";
import { addDays, isBefore } from "#domain/CalendarDate";
import { noNumber } from "#domain/Problem";
import {
  countedDays,
  type Kept,
  noTargets,
  ReplyReminder,
  type ReplyTargets,
  ReplyTimesInput,
  type ReplyTimesView,
} from "#domain/ReplyTimes";
import type { ColleagueView } from "#domain/Support";
import { daysOfWeek, lengthOf, RestDay, RestDays, Shift, someSunday } from "#domain/WorkTime";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { colleaguesIn, ListColleagues } from "./Desk.ts";

class GetReplyTimes extends UiHttpApi.QueryService<GetReplyTimes>()("staff/GetReplyTimes", {
  ...queries,
  group: "desk",
  endpoint: "replyTimes",
}) {}
class SetReplyTimes extends UiHttpApi.CommandService<SetReplyTimes>()("staff/SetReplyTimes", {
  ...commands,
  group: "desk",
  endpoint: "setReplyTimes",
}) {}

/** What was just added has fields. What was there before says what it is in one line, and can be taken out. */
const Added = { isNew: Schema.Boolean };

const RestDayRow = Schema.Struct({ ...Added, ...RestDay.fields }).pipe(
  Schema.decodeTo(
    Schema.toType(RestDay),
    SchemaTransformation.transform({
      decode: ({ day, name, shift }) => ({ day, name, shift }),
      encode: (day) => ({ ...day, isNew: false }),
    }),
  ),
);

const Side = Schema.Literals(["before", "after"]);

/** A reminder as one says it: so many hours before an answer is due or after that. */
const ReminderRow = Schema.Struct({
  ...Added,
  side: Side,
  minutes: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 525_600 })),
  reader: ReplyReminder.fields.reader,
}).pipe(
  Schema.decodeTo(
    Schema.toType(ReplyReminder),
    SchemaTransformation.transform({
      decode: ({ minutes, reader, side }) => ({ minutes: side === "before" ? 0 - minutes : minutes, reader }),
      encode: ({ minutes, reader }) => ({
        isNew: false,
        side: minutes < 0 ? ("before" as const) : ("after" as const),
        minutes: Math.abs(minutes),
        reader,
      }),
    }),
  ),
);

const Input = Schema.Struct({
  ...ReplyTimesInput.fields,
  restDays: Schema.Array(RestDayRow).pipe(Schema.decodeTo(Schema.toType(RestDays))),
  reminders: Schema.Array(ReminderRow).pipe(Schema.decodeTo(Schema.toType(ReplyTimesInput.fields.reminders))),
});
type Values = typeof Input.Encoded;
type Reader = Values["reminders"][number]["reader"];

/** What a rest day says that is not being typed. */
const readRestDay = Schema.decodeOption(RestDayRow);

/** Those who are reminded because of their part in a ticket. */
const readers = [{ _tag: "Assignee" }, { _tag: "Department" }] as const;

const ReplyTimesForm = Form.about("ReplyTimesForm", Schema.Null, {
  input: Input,
  command: SetReplyTimes,
  args: (payload) => ({ payload }),
});
const filled = Form.filled(Input);

const usualShift = { from: "09:00", until: "18:00" };

/** Whom a choice stands for: somebody by their ID, or those whom the ticket is about. */
const keyOf = (reader: Reader): string => (reader._tag === "Admin" ? reader.adminId : reader._tag);

export const ReplyTimes = Html.component({
  name: "ReplyTimes",
  props: Schema.Struct({ route: StaffRoute.subset(["ReplyTimes"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    times: { query: GetReplyTimes, args: () => ({}) },
    colleagues: { query: ListColleagues, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { common, vocabulary } = words.messages;
      const { format, today, translate } = words;
      const { replyTimes: own, tickets } = texts.support;

      const inTime = ({ all, inTime: some }: Kept) =>
        all === 0 ? "–" : `${format.number(some)} / ${format.number(all)}`;

      /** From when until when, where the name of the day stands before it. */
      const clocksOf = (
        fields: Fields.Fields<never, Values>,
        shift: Form.Cell<typeof Shift.Encoded, Values>,
        day: string,
      ) =>
        h.div
          .class("clocks unlabelled")
          .children(
            fields.text(Form.at(shift, "from"), { label: own.from(day), type: "time" }),
            h.span.attr("aria-hidden", "true").children("–"),
            fields.text(Form.at(shift, "until"), { label: own.until(day), type: "time" }),
          );

      const targetsOf = (
        fields: Fields.Fields<never, Values>,
        values: Values,
        { departments, kept }: ReplyTimesView,
      ) => {
        const usual = fields.cell("targets");
        const each = Form.entriesOf(fields.cell("departments"));
        const rows = Array.prepend(
          Array.flatMap(departments, ({ id, kept: ofThem, name }) =>
            Array.map(
              Array.filter(each, ({ value }) => value.id === id),
              (department) => ({
                id,
                name: translate(name),
                cell: Form.at(department, "targets"),
                hints: values.targets,
                kept: ofThem,
              }),
            ),
          ),
          { id: "all", name: own.everyone, cell: usual, hints: noTargets, kept },
        );
        const column = (name: string, which: keyof ReplyTargets) => ({
          name,
          cell: ({ cell, hints, name: whose }: (typeof rows)[number]) => {
            const { [which]: usually } = hints;
            const none =
              usually === null || !globalThis.Number.isFinite(usually) ? {} : { none: format.worked(usually) };
            return h.div
              .class("cell-field")
              .children(fields.optionalDuration(Form.at(cell, which), { label: `${whose}, ${name}`, ...none }));
          },
        });
        return h.div.class("targets").children(
          Table(h, words, {
            rows,
            key: ({ id }) => id,
            columns: [
              { name: tickets.department, cell: ({ name }) => name },
              column(vocabulary.priority.high, "high"),
              column(vocabulary.priority.medium, "medium"),
              column(vocabulary.priority.low, "low"),
              column(own.next, "next"),
              { name: own.kept(format.days(countedDays)), isNumber: true, cell: ({ kept: some }) => inTime(some) },
            ],
          }),
        );
      };

      const weekOf = (fields: Fields.Fields<never, Values>, { timeZone }: ReplyTimesView) => {
        const week = fields.cell("week");
        const start = Option.getOrElse(
          Array.findFirst(Struct.keys(week.value), (day) => Predicate.isNotNull(week.value[day])),
          () => null,
        );
        const days = Array.map(daysOfWeek, (name, index) => ({
          name,
          label: format.weekday(addDays(someSunday, index), "long"),
        }));
        return fields.group(
          "week",
          { label: own.hours },
          h.ul.class("week").children(
            ...Array.map(Array.rotate(days, -visit.reading.firstWeekday), ({ label, name }) => {
              const cell = Form.at(week, name);
              const { path, set, value } = cell;
              return h.li
                .key(name)
                .class("week-day")
                .children(
                  fields.rowSwitch(cell, { label, start: (start === null ? null : week.value[start]) ?? usualShift }),
                  h.span(label),
                  value === null
                    ? h.span.class("clocks faint").children(own.rests)
                    : clocksOf(fields, { path, set, value }, label),
                  h.span.class("week-long").children(
                    value === null
                      ? "–"
                      : Option.match(Schema.decodeOption(Shift)(value), {
                          onNone: () => "–",
                          onSome: (shift) => format.duration(lengthOf(shift)),
                        }),
                  ),
                );
            }),
          ),
          h.p
            .class("field-hint")
            .children(
              `${own.zone} `,
              h.a.attr("href", StaffRoute.Settings.href({ params: { section: "company" } })).children(timeZone),
            ),
        );
      };

      /** An entry that was there before: what it is, and what takes it out. */
      const lineOf = (form: Fields.Parts<Values>, at: string, what: string, more: string, without: Values) =>
        h.div
          .key(at)
          .class("entry entry-said")
          .children(
            h.div.class("row-apart").children(h.span(what), h.span(more)),
            form.changes(
              IconButton(h, { icon: "close", label: common.about(common.takeOut, what), isBare: true }),
              without,
            ),
          );

      const restDaysOf = (form: Fields.Parts<Values>, fields: Fields.Fields<never, Values>) => {
        const list = fields.cell("restDays");
        const entries = Array.map(Form.entriesOf(list), (cell, index) => ({ cell, index }));
        const there = Array.getSomes(
          Array.map(entries, ({ cell: { value }, index }) =>
            value.isNew ? Option.none() : Option.map(readRestDay(value), (rest) => ({ ...rest, index })),
          ),
        );
        const [coming, past] = Array.partition(there, (rest) =>
          isBefore(rest.day, today) ? Result.fail(rest) : Result.succeed(rest),
        );
        const line = ({ day, index, name, shift }: (typeof there)[number]) =>
          lineOf(
            form,
            day,
            `${format.day(day)} ${translate(name)}`,
            shift === null ? own.wholeDay : `${format.clock(shift.from)} – ${format.clock(shift.until)}`,
            Form.removed(list, index),
          );
        return fields.group(
          list.path,
          { label: own.restDays },
          Array.isReadonlyArrayNonEmpty(past) &&
            Unfold(h, `${own.past} · ${format.number(past.length)}`, h.div.children(...Array.map(past, line))),
          ...Array.map(coming, line),
          ...Array.map(
            Array.filter(entries, ({ cell }) => cell.value.isNew),
            ({ cell, index }) => {
              const day = Form.at(cell, "day");
              return h.div
                .key(`${index}`)
                .class("entry")
                .children(
                  h.div.class("entry-fields").children(
                    fields.day(day, { label: own.day }),
                    fields.translated(Form.at(cell, "name"), { label: own.name }),
                    fields.switched(
                      Form.at(cell, "shift"),
                      { label: own.opens, start: { from: "09:00", until: "13:00" } },
                      (shift) => clocksOf(fields, shift, own.day),
                    ),
                  ),
                  h.div
                    .class("entry-changes")
                    .children(fields.changesBeside("delete", common.takeOut, Form.removed(list, index))),
                );
            },
          ),
          h.div(
            fields.changes(own.addRestDay, Form.added(list, { isNew: true, day: "", name: {}, shift: null }), "add"),
          ),
        );
      };

      const remindersOf = (
        form: Fields.Parts<Values>,
        fields: Fields.Fields<never, Values>,
        colleagues: ReadonlyArray<ColleagueView>,
      ) => {
        const list = fields.cell("reminders");
        const [first, ...others] = readers;
        const options = [
          { value: keyOf(first), label: own.readers.Assignee, reader: first },
          ...Array.map(others, (reader) => ({ value: keyOf(reader), label: own.readers.Department, reader })),
          ...Array.map(colleaguesIn(colleagues, null, tickets.me), ({ label, value }) => ({
            value,
            label,
            reader: { _tag: "Admin", adminId: value } as const,
          })),
        ];
        const nameOf = (reader: Reader) =>
          Option.match(
            Array.findFirst(options, ({ value }) => value === keyOf(reader)),
            { onNone: () => "–", onSome: Struct.get("label") },
          );
        const momentOf = ({ minutes, side }: Values["reminders"][number]) =>
          minutes === 0 ? own.atDue : own.moments[side](format.duration(Duration.minutes(minutes)));
        const entries = Array.map(Form.entriesOf(list), (cell, index) => ({ cell, index }));
        return fields.group(
          list.path,
          { label: own.reminders },
          ...Array.map(entries, ({ cell, index }) => {
            const { value } = cell;
            const without = Form.removed(list, index);
            if (!value.isNew) return lineOf(form, `${index}`, momentOf(value), nameOf(value.reader), without);
            const reader = Form.at(cell, "reader");
            return h.div
              .key(`${index}`)
              .class("entry")
              .children(
                h.div.class("entry-fields").children(
                  h.div.class("columns").children(
                    fields.duration(Form.at(cell, "minutes"), { label: own.time }),
                    fields.select(Form.at(cell, "side"), {
                      label: own.side,
                      options: Array.map(Side.literals, (side) => ({ value: side, label: own.sides[side] })),
                    }),
                  ),
                  fields.select(
                    {
                      path: reader.path,
                      value: keyOf(reader.value),
                      set: (key) =>
                        reader.set(
                          Option.match(
                            Array.findFirst(options, ({ value: each }) => each === key),
                            { onNone: () => reader.value, onSome: ({ reader: chosen }) => chosen },
                          ),
                        ),
                    },
                    { label: own.reader, options },
                  ),
                ),
                h.div.class("entry-changes").children(fields.changesBeside("delete", common.takeOut, without)),
              );
          }),
          h.div(
            fields.changes(
              own.addReminder,
              Form.added(list, { isNew: true, side: "before", minutes: noNumber, reader: first }),
              "add",
            ),
          ),
        );
      };

      return Page(h, {
        props: { title: texts.titles.ReplyTimes },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            Loaded(
              h,
              words,
              AsyncResult.all({ times: h.queries.times, colleagues: h.queries.colleagues }),
              ({ colleagues, times }) =>
                ReplyTimesForm(h, {
                  props: { subject: null, initial: filled(times) },
                  view: (form) => {
                    const fields = Fields.of(h, words, form);
                    return fields.sheet(
                      Part(
                        h,
                        { title: own.targets, more: h.span.class("faint").children(own.inHours) },
                        targetsOf(fields, form.whole.value, times),
                      ),
                      h.div
                        .class("parts")
                        .children(
                          weekOf(fields, times),
                          restDaysOf(form, fields),
                          remindersOf(form, fields, colleagues),
                          fields.group(
                            "customers",
                            { label: own.customers },
                            fields.checkbox(fields.cell("showsTargets"), { label: own.showsTargets, isSwitch: true }),
                            fields.checkbox(fields.cell("showsHours"), { label: own.showsHours, isSwitch: true }),
                          ),
                        ),
                      fields.save(),
                    );
                  },
                }),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([GetReplyTimes.layer, SetReplyTimes.layer, ListColleagues.layer]));
