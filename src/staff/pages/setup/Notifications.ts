/**
 * Who is told of what: a table of the events, with a column for each place to which they go and for each administrator
 * who has mails. A box holds until it is saved, and what is saved counts at once.
 */
import { Array, Option, pipe, Record, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { BareCheck } from "#components/Control";
import { finding } from "#components/Directory";
import { Heading } from "#components/Editing";
import * as Fields from "#components/Fields";
import { Filter, FilterChoice, FilterText } from "#components/Filter";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Part } from "#components/Record";
import { Empty } from "#components/Show";
import { Rows, Table } from "#components/Table";
import { Views } from "#components/Views";
import { type Wording, Words } from "#components/Words";
import { EventArea, EventName, type HookChoices, type HookView, isOf, needsOfEvent, needsOfHook } from "#domain/Hooks";
import { AdminId, HookId } from "#domain/Ids";
import {
  countedDays,
  noticeOfEvent,
  type Notifications as Known,
  type NotifiedColleague,
  Turn,
  usualEvents,
} from "#domain/Notifications";
import { NoticeWays, StaffNotice } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { conditionsOf, GetHookChoices, HookState, TestButton, TestHook } from "./HookForm.ts";

const group = "hooks";

class ListHooks extends UiHttpApi.QueryService<ListHooks>()("staff/ListHooks", {
  ...queries,
  group,
  endpoint: "list",
}) {}
class GetNotifications extends UiHttpApi.QueryService<GetNotifications>()("staff/GetNotifications", {
  ...queries,
  group,
  endpoint: "notifications",
}) {}
class ChangeNotifications extends UiHttpApi.CommandService<ChangeNotifications>()("staff/ChangeNotifications", {
  ...commands,
  group,
  endpoint: "changeNotifications",
}) {}

/** What the boxes say: which events each hook tells of, and what each administrator has mails about. */
const Boxes = Schema.Struct({
  hooks: Schema.Record(HookId, Schema.Record(EventName, Schema.optionalKey(Schema.Boolean))),
  colleagues: Schema.Record(AdminId, NoticeWays),
});
type Boxes = typeof Boxes.Type;
type Values = typeof Boxes.Encoded;

const boxesOf = (hooks: ReadonlyArray<HookView>, colleagues: ReadonlyArray<NotifiedColleague>): Values => ({
  hooks: Record.fromIterableWith(hooks, ({ events, id }) => [
    id,
    Record.fromIterableWith(events, (event) => [event, true]),
  ]),
  colleagues: Record.fromIterableWith(colleagues, ({ id, notices }) => [id, notices]),
});

/** Only what was changed here is sent, so that what others change meanwhile stays. */
const turnsBetween = (before: Values, after: Boxes): ReadonlyArray<Turn> => [
  ...Array.flatMap(Record.toEntries(after.hooks), ([id, events]) =>
    Array.flatMap(EventName.literals, (event) => {
      const isTold = events[event] === true;
      return isTold === (before.hooks[id]?.[event] === true) ? [] : [Turn.cases.Hook.make({ id, event, isTold })];
    }),
  ),
  ...Array.flatMap(Record.toEntries(after.colleagues), ([id, notices]) =>
    Array.flatMap(StaffNotice.literals, (notice) => {
      const way = notices[notice] ?? null;
      return way === (before.colleagues[id]?.[notice] ?? null) ? [] : [Turn.cases.Colleague.make({ id, notice, way })];
    }),
  ),
];

const ChangesForm = Form.about("ChangesForm", Schema.Null, {
  input: Boxes,
  command: ChangeNotifications,
  args: (after, _, before) => ({ payload: { turns: turnsBetween(before, after) } }),
});

/** An event, and the part of wsctl in which it happens. */
interface Row {
  readonly event: EventName;
  readonly area: EventArea;
}

/** What stands in the table, and what the boxes hold. */
interface Shown {
  readonly rows: Array.NonEmptyReadonlyArray<Row>;
  readonly hooks: ReadonlyArray<HookView>;
  readonly choices: HookChoices;
  readonly known: Known;
  /** The ID of the only column of boxes that is shown, if it is one. */
  readonly to: string | undefined;
  readonly whole: Form.Cell<Values, Values>;
  /** What the boxes held at first. */
  readonly saved: Values;
}

/** The events with their boxes, as one control, because there can be some thousands of them. */
const BoxTable = (
  h: Html.H<Form.Change<Values>>,
  tell: Form.Tell<Values>,
  {
    texts,
    visit,
    words,
  }: { readonly texts: StaffTexts; readonly visit: Component.Shared.Value<typeof Visit>; readonly words: Wording },
  { choices, hooks, known: { colleagues, counts }, rows, saved, to, whole }: Shown,
) => {
  const { hooks: own, permissions, profile } = texts;
  const { format } = words;
  const { hooks: told, colleagues: wished } = whole.value;
  const mayChange = visit.may("settings.change");
  const isTold = (hook: HookView, event: EventName) => told[hook.id]?.[event] === true;
  const wayOf = ({ id }: NotifiedColleague, notice: StaffNotice) => wished[id]?.[notice];
  const happened = (event: EventName) =>
    pipe(
      Array.findFirst(counts, (one) => one.event === event),
      Option.match({ onNone: () => 0, onSome: ({ count }) => count }),
    );
  const destinations = (event: EventName) =>
    Array.filter(hooks, (hook) => hook.enabled && isTold(hook, event)).length +
    Option.match(noticeOfEvent(event), {
      onNone: () => 0,
      onSome: (notice) =>
        Array.filter(colleagues, (one) => Array.contains(one.seen, notice) && wayOf(one, notice) !== undefined).length,
    });

  /** A box, and below it what holds back some of what it stands for, or how it comes. */
  const box = (
    label: string,
    {
      isChecked,
      isOff,
      note,
      turned,
    }: {
      readonly isChecked: boolean;
      readonly isOff: boolean;
      readonly note: string;
      readonly turned: (isOn: boolean) => Values;
    },
  ) =>
    h.div
      .class("box-noted")
      .children(
        BareCheck(h, { label, isChecked, isOff, onToggle: (isOn) => tell(turned(isOn)) }),
        isChecked && note !== "" && h.span.class("faint small").children(note),
      );

  const ofHook = (hook: HookView) => {
    const cell = Form.at(Form.at(whole, "hooks"), hook.id);
    const isOff = !mayChange || !Array.every(needsOfHook(hook), visit.may);
    return {
      name: hook.enabled ? hook.name : own.silent(hook.name),
      isBox: true,
      cell: ({ event }: Row) =>
        box(own.told(hook.name, own.name[event]), {
          isChecked: isTold(hook, event),
          isOff,
          note: format.list(conditionsOf(words, choices, hook.conditions, event)),
          turned: (isOn) => Form.at(cell, event).set(isOn ? true : undefined),
        }),
    };
  };

  const ofColleague = (one: NotifiedColleague) => {
    const cell = Form.at(Form.at(whole, "colleagues"), one.id);
    return {
      name: one.name,
      isBox: true,
      cell: ({ event }: Row) =>
        Option.match(
          Option.filter(noticeOfEvent(event), (notice) => Array.contains(one.seen, notice)),
          {
            onNone: () => null,
            onSome: (notice) =>
              box(own.told(one.name, profile.own.notice[notice]), {
                isChecked: wayOf(one, notice) !== undefined,
                isOff: !mayChange || !one.mayChange,
                note: wayOf(one, notice) === "digest" ? profile.own.ways.digest : "",
                // Whoever takes a box away and puts it back has not said that the mails come otherwise.
                turned: (isOn) =>
                  Form.at(cell, notice).set(isOn ? (saved.colleagues[one.id]?.[notice] ?? "now") : undefined),
              }),
          },
        ),
    };
  };

  const isShown = ({ id }: { readonly id: string }) => to === undefined || to === id;
  return Rows(h, words, {
    rows,
    key: ({ event }) => event,
    moved: own.events,
    columns: [
      {
        name: own.event,
        cell: ({ area, event }) =>
          h.div.children(own.name[event], h.div.class("faint small").children(permissions.areas[area])),
      },
      {
        name: own.lately(format.number(countedDays)),
        isNumber: true,
        cell: ({ event }) => format.number(happened(event)),
      },
      // Whoever does not see the others would take what only they are told of for untold.
      ...(visit.may("admins")
        ? [
            {
              name: own.destinations,
              isNumber: true,
              cell: ({ event }: Row) => {
                const count = destinations(event);
                return h.span
                  .class(count === 0 && Array.contains(usualEvents, event) && "late")
                  .children(format.number(count));
              },
            },
          ]
        : []),
      ...Array.map(Array.filter(hooks, isShown), ofHook),
      ...Array.map(Array.filter(colleagues, isShown), ofColleague),
    ],
  });
};

export const Notifications = Html.component({
  name: "Notifications",
  props: Schema.Struct({ route: StaffRoute.subset(["Notifications"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    hooks: { query: ListHooks, args: () => ({}) },
    choices: { query: GetHookChoices, args: () => ({}) },
    known: { query: GetNotifications, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { hooks: own, permissions, setup, titles } = texts;
      const { format } = words;
      const { area: onlyArea, find = "", to, view } = h.props.route.search;
      const mayChange = visit.may("settings.change");
      // What is changed in the table matters most, and its button stands below it.
      const add = { label: own.add, href: StaffRoute.NewHook.href(), isSide: true };

      const all: ReadonlyArray<Row> = Array.flatMap(EventArea.literals, (area) =>
        Array.map(
          Array.filter(EventName.literals, (event) => isOf(area, event) && visit.may(needsOfEvent[event])),
          (event) => ({ event, area }),
        ),
      );
      const usual = Array.filter(all, ({ event }) => Array.contains(usualEvents, event));
      const isFound = finding(find);
      const rows = Array.filter(
        view === undefined ? usual : all,
        ({ area, event }) => (onlyArea === undefined || onlyArea === area) && isFound(own.name[event]),
      );

      const others = Struct.omit(h.props.route.search, ["view"]);
      const everything = StaffRoute.Notifications.href({ search: { ...others, view: "all" } });
      const viewed = (label: string, isCurrent: boolean, inside: ReadonlyArray<Row>, href: string) => ({
        label,
        count: format.number(inside.length),
        isCurrent,
        href,
      });

      return Page(h, {
        props: { title: titles.Notifications },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Heading(h, page.title(h.h1), add),
            Views(h, own.events, [
              viewed(own.usual, view === undefined, usual, StaffRoute.Notifications.href({ search: others })),
              viewed(own.everything, view === "all", all, everything),
            ]),
            Loaded(
              h,
              words,
              AsyncResult.all({ hooks: h.queries.hooks, choices: h.queries.choices, known: h.queries.known }),
              ({ choices, hooks, known }) =>
                h.div.class("stack stack-l").children(
                  Filter(
                    h,
                    FilterText({ label: own.event, name: "find", value: find === "" ? undefined : find }),
                    FilterChoice({
                      label: permissions.area,
                      name: "area",
                      value: onlyArea,
                      options: Array.map(
                        Array.filter(EventArea.literals, (area) => Array.some(all, (row) => row.area === area)),
                        (value) => ({ value, label: permissions.areas[value] }),
                      ),
                    }),
                    FilterChoice({
                      label: own.to,
                      name: "to",
                      value: to,
                      options: Array.map([...hooks, ...known.colleagues], ({ id, name }) => ({
                        value: id,
                        label: name,
                      })),
                    }),
                  ),
                  ChangesForm(h, {
                    props: { subject: null, initial: boxesOf(hooks, known.colleagues) },
                    view: (form) => {
                      const fields = Fields.of(h, words, form);
                      const { known: saved, whole } = form;
                      return fields.form(
                        Part(
                          h,
                          { title: own.events },
                          Array.isReadonlyArrayNonEmpty(rows)
                            ? fields.drawn(whole, (inside, tell) =>
                                BoxTable(inside, tell, h.reads, { choices, hooks, known, rows, saved, to, whole }),
                              )
                            : Empty(h, {
                                text: own.noEvents,
                                add: view === undefined ? { label: own.everything, href: everything } : null,
                              }),
                        ),
                        fields.save(),
                      );
                    },
                  }),
                  Part(
                    h,
                    { title: own.destinations },
                    Table(h, words, {
                      rows: hooks,
                      key: ({ id }) => id,
                      empty: { text: own.none, add },
                      columns: [
                        {
                          name: setup.name,
                          cell: ({ id, name }) =>
                            h.a.attr("href", StaffRoute.Hook.href({ params: { id } })).children(name),
                        },
                        { name: own.channel, isShort: true, cell: ({ place }) => own.channels[place.channel] },
                        { name: own.url.Program, cell: ({ place }) => place.name },
                        {
                          name: own.events,
                          isNumber: true,
                          cell: ({ events }) => format.number(events.length),
                        },
                        { name: own.state, isShort: true, cell: (hook) => HookState(h, texts, hook) },
                        {
                          name: null,
                          isShort: true,
                          cell: (hook) =>
                            mayChange &&
                            Array.every(needsOfHook(hook), visit.may) &&
                            TestButton(h, {
                              key: hook.id,
                              props: { subject: hook.id, label: own.test, success: own.tested, look: "text" },
                            }),
                        },
                      ],
                    }),
                  ),
                ),
            ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      ListHooks.layer,
      GetHookChoices.layer,
      GetNotifications.layer,
      ChangeNotifications.layer,
      TestHook.layer,
    ]),
  );
