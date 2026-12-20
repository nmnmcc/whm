/** What is due on the days of a month, a week or one day, and the events of the operator. */
import { LinkButton } from "@nmnmcc/material/Button";
import { LinkIconButton } from "@nmnmcc/material/IconButton";
import { Array, DateTime, Option, pipe, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Editing, Heading } from "#components/Editing";
import * as Fields from "#components/Fields";
import { Filter, FilterChoice } from "#components/Filter";
import * as Form from "#components/Form";
import { Tabs } from "#components/Frame";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { type Wording, Words } from "#components/Words";
import {
  CalendarEntry,
  CalendarEventInput,
  type DayEntries,
  EntryKind,
  needsOfEntry,
  Repetition,
} from "#domain/Calendar";
import { addDays, addMonths, type CalendarDate, dayOfMonth, daysUntil } from "#domain/CalendarDate";
import { CalendarEventId } from "#domain/Ids";

import { commands, queries } from "../../Client.ts";
import { CustomerLink, DomainLink, ServiceLink } from "../../Links.ts";
import { CalendarView, StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

const group = "planning";

class ListDays extends UiHttpApi.QueryService<ListDays>()("staff/ListDays", {
  ...queries,
  group,
  endpoint: "calendar",
}) {}
class GetEvent extends UiHttpApi.QueryService<GetEvent>()("staff/GetEvent", { ...queries, group, endpoint: "event" }) {}
class AddEvent extends UiHttpApi.CommandService<AddEvent>()("staff/AddEvent", {
  ...commands,
  group,
  endpoint: "addEvent",
}) {}
class EditEvent extends UiHttpApi.CommandService<EditEvent>()("staff/EditEvent", {
  ...commands,
  group,
  endpoint: "editEvent",
}) {}
class RemoveEvent extends UiHttpApi.CommandService<RemoveEvent>()("staff/RemoveEvent", {
  ...commands,
  group,
  endpoint: "removeEvent",
}) {}

const AddForm = Form.make("AddForm", {
  input: CalendarEventInput,
  command: AddEvent,
  args: (payload) => ({ payload }),
});
const EditForm = Form.about("EditForm", CalendarEventId, {
  input: CalendarEventInput,
  command: EditEvent,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(CalendarEventInput);
const RemoveButton = Action.make("RemoveButton", CalendarEventId, {
  command: RemoveEvent,
  args: (id) => ({ params: { id } }),
});

/** How many of each kind a day names. The rest is counted, and stands on the page of the day. */
const named: Readonly<Record<CalendarView, number>> = { month: 3, week: 8, day: 200 };

/** The first and the last day that a view has. A month has whole weeks. */
const spanOf = ({ format }: Wording, view: CalendarView, day: CalendarDate) => {
  if (view === "day") return { from: day, to: day };
  if (view === "week") {
    const from = format.startOfWeek(day);
    return { from, to: addDays(from, 6) };
  }
  const last = addDays(addMonths(day, 1, 1), -1);
  return { from: format.startOfWeek(addMonths(day, 0, 1)), to: addDays(format.startOfWeek(last), 6) };
};

/** The same day some months, weeks or days later. */
const moved = (view: CalendarView, day: CalendarDate, by: -1 | 1): CalendarDate =>
  view === "month" ? addMonths(day, by, dayOfMonth(day)) : addDays(day, view === "week" ? by * 7 : by);

const Message = UiSchema.TaggedEnum({ Saved: {} });
const { Calendar: address } = Router.navigable(StaffRoute);

export const Calendar = Html.component({
  name: "Calendar",
  props: Schema.Struct({ route: StaffRoute.subset(["Calendar"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    days: {
      query: ListDays,
      args: ({ props: { route }, reads: { words } }) => {
        const { day = words.today, kind, view = "month" } = route.search;
        return {
          query: { ...spanOf(words, view, day), each: named[view], ...(kind !== undefined && { kind }) },
        };
      },
    },
    event: {
      query: GetEvent,
      args: ({ props: { route } }) => {
        const { edit } = route.search;
        return edit === undefined || edit === "new" ? undefined : { params: { id: edit } };
      },
    },
  },
})
  .make({
    init: () => null,
    update: {
      Saved: ($) => $.run(address.push({ search: Struct.omit($.props.route.search, ["edit"]) }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages, today, translate } = words;
      const { common } = messages;
      const { calendar: own } = texts.planning;
      const { edit, ...shown } = h.props.route.search;
      const { day = today, kind, view = "month" } = shown;
      const { from, to } = spanOf(words, view, day);
      const linkTo = (search: Partial<typeof h.props.route.search>) =>
        StaffRoute.Calendar.href({ search: { ...shown, ...search } });

      const inputs = (fields: Fields.Fields<typeof Message.Type, typeof CalendarEventInput.Encoded>) =>
        fields.form(
          fields.text(fields.cell("title"), { label: own.title }),
          h.div.class("columns").children(
            fields.day(fields.cell("startsOn"), { label: own.startsOn }),
            fields.day(fields.cell("endsOn"), { label: own.endsOn }),
            fields.optionalText(fields.cell("startsAt"), {
              label: own.startsAt,
              type: "time",
              hint: own.timesHint(DateTime.zoneToString(visit.site.timeZone)),
            }),
            fields.optionalText(fields.cell("endsAt"), { label: own.endsAt, type: "time" }),
            fields.optionalSelect(fields.cell("repeats"), {
              label: own.repeats,
              none: own.once,
              options: Array.map(Repetition.literals, (value) => ({ value, label: own.repetitions[value] })),
            }),
            fields.optionalDay(fields.cell("until"), { label: own.until, hint: own.untilHint }),
          ),
          fields.area(fields.cell("text"), { label: own.text, rows: 4 }),
          fields.finish(common.save, linkTo({})),
        );

      const entryOf = (on: CalendarDate) => {
        const isWhole = view === "day";
        const about = (customer: Parameters<typeof CustomerLink>[2]) =>
          isWhole ? CustomerLink(h, visit, customer) : h.span.class("faint small").children(customer.name);
        return CalendarEntry.match({
          Event: ({ endsAt, id, startsAt, startsOn, title }) =>
            h.div(
              startsAt !== null &&
                startsOn === on &&
                h.span
                  .class("small")
                  .children(
                    isWhole && endsAt !== null
                      ? `${format.clock(startsAt)} – ${format.clock(endsAt)} `
                      : `${format.clock(startsAt)} `,
                  ),
              h.a.attr("href", linkTo({ edit: id })).children(title),
            ),
          Todo: ({ assignee, id, title }) =>
            h.div(
              h.a.attr("href", StaffRoute.Todos.href({ search: { edit: id } })).children(title),
              assignee !== null && h.span.class("faint small").children(` ${assignee.name}`),
            ),
          Service: ({ customer, service }) =>
            h.div(
              isWhole
                ? ServiceLink(h, words, visit, service)
                : h.a
                    .attr("href", StaffRoute.Service.href({ params: { id: service.id } }))
                    .children(service.domain === null ? translate(service.product) : format.host(service.domain)),
              " ",
              about(customer),
            ),
          Addon: ({ customer, name, service }) =>
            h.div(
              h.a.attr("href", StaffRoute.Service.href({ params: { id: service.id } })).children(translate(name)),
              " ",
              about(customer),
            ),
          Domain: ({ customer, ...domain }) => h.div(DomainLink(h, words, visit, domain), " ", about(customer)),
        });
      };

      /** What a day has of each kind. Events are known as such without a title. */
      const groupsOf = (on: CalendarDate, all: ReadonlyArray<DayEntries>) =>
        pipe(
          EntryKind.literals,
          Array.flatMap((each) => Array.filter(all, (one) => one.day === on && one.kind === each)),
          Array.map((one) => {
            const rest = one.count - one.entries.length;
            return h.div
              .key(one.kind)
              .children(
                one.kind !== "Event" && h.p.class("faint small").children(own.kinds[one.kind]),
                h.ul
                  .class("calendar-list")
                  .children(
                    ...Array.map(one.entries, (entry, index) => h.li.key(`${index}`).children(entryOf(on)(entry))),
                  ),
                rest > 0 &&
                  h.p
                    .class("small")
                    .children(
                      h.a
                        .attr("href", linkTo({ view: "day", day: on, kind: one.kind }))
                        .children(own.more(format.count(rest))),
                    ),
              );
          }),
        );

      const grid = (all: ReadonlyArray<DayEntries>) => {
        const days = Array.makeBy(daysUntil(from, to) + 1, (index) => addDays(from, index));
        return h.table.class("calendar").children(
          h.thead(
            h.tr(
              ...Array.map(Array.take(days, 7), (on) =>
                h.th.key(on).attr("scope", "col").children(format.weekday(on, "short")),
              ),
            ),
          ),
          h.tbody(
            ...Array.map(Array.chunksOf(days, 7), (week) =>
              h.tr.key(Array.headNonEmpty(week)).children(
                ...Array.map(week, (on) => {
                  const groups = groupsOf(on, all);
                  return h.td
                    .key(on)
                    .attrs({
                      "aria-current": on === today ? "date" : undefined,
                      "data-empty": groups.length === 0 ? "" : undefined,
                      "data-beyond": view === "month" && addMonths(on, 0, 1) !== addMonths(day, 0, 1) ? "" : undefined,
                    })
                    .children(
                      h.a
                        .class("calendar-day")
                        .attrs({ href: linkTo({ view: "day", day: on }), "aria-label": format.day(on) })
                        .children(`${dayOfMonth(on)}`),
                      ...groups,
                    );
                }),
              ),
            ),
          ),
        );
      };

      const title = {
        month: () => format.month(day),
        week: () => format.period({ start: from, end: addDays(to, 1) }),
        day: () => `${format.weekday(day, "long")}, ${format.day(day)}`,
      }[view]();

      return Page(h, {
        props: { title: texts.titles.Calendar },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), { label: texts.titles.NewEvent, href: linkTo({ edit: "new" }) }),
            h.p(own.intro),
            Tabs(
              h,
              own.shows,
              Array.map(CalendarView.literals, (each) => ({
                href: linkTo({ view: each }),
                label: own.views[each],
                current: each === view ? "page" : undefined,
              })),
            ),
            h.div.class("row-apart").children(
              h.h2.attr("aria-live", "polite").children(title),
              h.nav
                .class("row")
                .attr("aria-label", title)
                .children(
                  LinkIconButton(h, {
                    icon: "chevron_backward",
                    ariaLabel: own.before,
                    href: linkTo({ day: moved(view, day, -1) }),
                  }),
                  LinkButton(h, {
                    label: own.today,
                    color: "outlined",
                    href: StaffRoute.Calendar.href({ search: Struct.omit(shown, ["day"]) }),
                  }),
                  LinkIconButton(h, {
                    icon: "chevron_forward",
                    ariaLabel: own.after,
                    href: linkTo({ day: moved(view, day, 1) }),
                  }),
                ),
            ),
            Filter(
              h,
              FilterChoice({
                label: own.kind,
                name: "kind",
                value: kind,
                options: pipe(
                  EntryKind.literals,
                  Array.filter((each) => needsOfEntry[each] === "any" || visit.may(needsOfEntry[each])),
                  Array.map((each) => ({ value: each, label: own.kinds[each] })),
                ),
              }),
            ),
            AsyncResult.isFailure(h.queries.event) && Loaded(h, words, h.queries.event, () => h.div()),
            Editing(h, edit, Option.toArray(AsyncResult.value(h.queries.event)), {
              adding: {
                title: texts.titles.NewEvent,
                form: () =>
                  AddForm(h, {
                    props: {
                      subject: null,
                      initial: {
                        title: "",
                        text: "",
                        startsOn: day,
                        endsOn: day,
                        startsAt: null,
                        endsAt: null,
                        repeats: null,
                        until: null,
                      },
                    },
                    onEmit: { Sent: () => Message.Saved() },
                    view: (form) => inputs(Fields.of(h, words, form)),
                  }),
              },
              changing: {
                title: own.edit,
                form: (event) =>
                  h.div.class("stack").children(
                    EditForm(h, {
                      props: { subject: event.id, initial: filled(event) },
                      onEmit: { Sent: () => Message.Saved() },
                      view: (form) => inputs(Fields.of(h, words, form)),
                    }),
                    RemoveButton(h, {
                      props: {
                        subject: event.id,
                        label: common.remove,
                        look: "plain",
                        doubt: { question: own.question(event.title), consequence: own.consequence },
                      },
                      onEmit: { Done: () => Message.Saved() },
                    }),
                  ),
              },
            }),
            Loaded(h, words, h.queries.days, (all) =>
              view !== "day"
                ? grid(all)
                : h.div
                    .class("stack")
                    .children(
                      ...groupsOf(day, all),
                      Array.isReadonlyArrayEmpty(all) && h.p.class("empty").children(own.nothing),
                    ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListDays.layer, GetEvent.layer, AddEvent.layer, EditEvent.layer, RemoveEvent.layer]));
