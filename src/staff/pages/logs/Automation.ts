/** What the daily work will do for single records in the days ahead, and putting some of it off. */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Filter, FilterChoice, FilterText } from "#components/Filter";
import { List } from "#components/List";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Several } from "#components/Several";
import { Moment, Pager } from "#components/Show";
import { nextOf } from "#components/Table";
import { Words } from "#components/Words";
import {
  isGrave,
  isPostponable,
  needOf,
  type PostponableId,
  type ScheduleEntry,
  ScheduledTask,
  usualDays,
} from "#domain/DailySchedule";

import { queries } from "../../Client.ts";
import { CustomerLink, InvoiceNumber } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListGroups } from "../customers/Groups.ts";
import { DailyButton, DailyLate, OrderDaily } from "./Daily.ts";
import { Postponing } from "./Postponing.ts";
import { objectName, objectPage, taskName } from "./Scheduled.ts";

class ListSchedule extends UiHttpApi.QueryService<ListSchedule>()("staff/ListSchedule", {
  ...queries,
  group: "logs",
  endpoint: "dailySchedule",
}) {}

/** How many times of the work can be looked at, beside the usual. */
const spans = [1, 14];

export const Automation = Html.component({
  name: "Automation",
  props: Schema.Struct({ route: StaffRoute.subset(["Automation"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    schedule: {
      query: ListSchedule,
      args: ({ props: { route } }) => ({ query: Struct.omit(route.search, ["postpone"]) }),
    },
    groups: { query: ListGroups, args: ({ reads: { visit } }) => (visit.sees("CustomerGroups") ? {} : undefined) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { common, vocabulary } = words.messages;
      const { daily: own } = texts.logs;
      const { plan } = own;
      const { route } = h.props;
      const filter = Struct.omit(route.search, ["postpone"]);
      const { days, groupId, search, task } = filter;
      const groups = Option.getOrElse(AsyncResult.value(h.queries.groups), Array.empty);
      const span = (many: number) => (many === 1 ? plan.nextRun : plan.nextDays(words.format.count(many)));

      /** What is put off with it, for whoever may do that. */
      const postponable = ({ id, task: of }: Pick<ScheduleEntry, "id" | "task">): PostponableId | null => {
        const need = needOf(of);
        return isPostponable(id) && need !== null && visit.may(need) ? id : null;
      };
      const nameOf = (entry: ScheduleEntry) =>
        plan.about(taskName(words, texts, entry), objectName(words, texts, entry));
      const postponing = (what: PostponableId | "chosen") =>
        StaffRoute.Automation.href({ search: { ...filter, postpone: what } });

      return Page(h, {
        props: { title: texts.titles.Automation },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [
                DailyButton(h, { props: { subject: null, label: own.order, look: "side", success: own.ordered } }),
                visit.sees("Settings") &&
                  LinkButton(h, {
                    label: texts.titles.Settings,
                    icon: "settings",
                    href: StaffRoute.Settings.href({ params: { section: "automation" } }),
                  }),
              ],
            }),
            DailyLate(h, { props: {} }),
            Filter(
              h,
              FilterText({ label: plan.search, name: "search", value: search }),
              FilterChoice({
                label: own.what,
                name: "task",
                value: task,
                options: Array.map(ScheduledTask.literals, (value) => ({
                  value,
                  label: vocabulary.scheduledTask[value],
                })),
              }),
              FilterChoice({
                label: plan.period,
                name: "days",
                value: days === undefined ? undefined : `${days}`,
                none: span(usualDays),
                options: Array.map(spans, (many) => ({ value: `${many}`, label: span(many) })),
              }),
              ...(Array.isReadonlyArrayNonEmpty(groups)
                ? [
                    FilterChoice({
                      label: texts.customers.fields.group,
                      name: "groupId",
                      value: groupId,
                      options: Array.map(groups, ({ id, name }) => ({ value: id, label: name })),
                    }),
                  ]
                : []),
            ),
            Loaded(h, words, h.queries.schedule, (schedule) =>
              h.div.class("stack").children(
                Several(
                  h,
                  words,
                  {
                    rows: schedule.entries,
                    name: nameOf,
                    actions:
                      Array.some(schedule.entries, (entry) => postponable(entry) !== null) &&
                      (() => [LinkButton(h, { label: plan.postpone, icon: "schedule", href: postponing("chosen") })]),
                  },
                  List(h, words, {
                    label: texts.titles.Automation,
                    rows: schedule.entries,
                    name: nameOf,
                    title: (entry) => objectName(words, texts, entry),
                    href: ({ subject }) => objectPage(visit, subject),
                    canChoose: (entry) => postponable(entry) !== null,
                    empty: Array.isReadonlyArrayEmpty(Struct.keys(filter)) ? plan.nothing : common.notFound,
                    first: { name: own.subject },
                    columns: [
                      { name: plan.date, cell: (row, { at }) => Moment(row, words, at) },
                      {
                        name: own.what,
                        cell: (row, entry) =>
                          row.span.class(isGrave(entry.task) && "late").children(taskName(words, texts, entry)),
                      },
                      {
                        name: texts.titles.Customer,
                        cell: (row, { subject }) => CustomerLink(row, words, visit, subject.customer),
                      },
                      {
                        name: texts.titles.Invoice,
                        cell: (row, { invoice }) => invoice && InvoiceNumber(row, words, visit, invoice),
                      },
                      {
                        name: plan.amount,
                        isNumber: true,
                        cell: (_, { amount }) => amount && words.format.money(amount),
                      },
                    ],
                    next: (entry) => {
                      const what = postponable(entry);
                      return what === null ? null : { label: plan.postpone, href: postponing(what) };
                    },
                  }),
                  Postponing(h, { props: { route, entries: schedule.entries } }),
                ),
                Pager(h, words, filter.before, nextOf(schedule), (more) =>
                  StaffRoute.Automation.href({ search: { ...Struct.omit(filter, ["before"]), ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListSchedule.layer, ListGroups.layer, OrderDaily.layer]));
