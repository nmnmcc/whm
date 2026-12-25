/** What is still to be done on all projects, that which is due first before the rest. Each task is ticked off and timed in its line. */
import { Array, Equal, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterChoice, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Day, Pager } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { ProjectTaskEntry, type ProjectTaskFilter, runningFor } from "#domain/Projects";

import { Clock } from "../../Clock.ts";
import { StaffRoute } from "../../routes.ts";
import { SavedViews } from "../../SavedViews.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ChoiceOfDue } from "../overview/Narrowing.ts";
import { Kinds } from "./Kinds.ts";
import { CountProjects, ListProjects, ListTasks, ListWorkers, workersIn } from "./Queries.ts";
import { Others, taskControls, TaskName, TimerButton } from "./TaskControls.ts";

/** The tasks of a part of the list. */
const TaskRows = Html.component({
  name: "TaskRows",
  props: Schema.Struct({ rows: Schema.Array(ProjectTaskEntry) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit, clock: Clock },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { clock, texts, visit, words } = h.reads;
      const { format, messages, today } = words;
      const { list, project: about, tasks: own } = texts.projects;
      const { session } = visit;
      return Table(h, words, {
        rows: h.props.rows,
        key: ({ id }) => id,
        empty: { text: own.allDone, add: null },
        columns: [
          {
            name: own.title,
            cell: ({ id: taskId, project: { id }, title }) =>
              TaskName(h, { texts, words }, { subject: { id, taskId }, title, isDone: false }),
          },
          {
            name: list.title,
            cell: ({ project: { id, title } }) =>
              h.a.attr("href", StaffRoute.Project.href({ params: { id } })).children(title),
          },
          {
            name: own.assignee,
            cell: ({ assignee, isForCustomer }) =>
              isForCustomer
                ? about.customer
                : assignee === null
                  ? h.span.class("faint").children(own.nobody)
                  : assignee.name,
          },
          {
            name: messages.common.project.dueOn,
            cell: ({ dueOn }) => dueOn !== null && h.span.class(dueOn < today && "late").children(Day(h, words, dueOn)),
          },
          {
            name: messages.common.project.duration,
            isNumber: true,
            cell: ({ minutes, timers }) =>
              h.div(
                format.worked(minutes + runningFor(timers, clock.now)),
                Others(h, { texts, words }, session, timers),
              ),
          },
          {
            name: own.timer,
            cell: ({ id: taskId, isForCustomer, project: { id }, timers }) =>
              TimerButton(h, texts, session, { subject: { id, taskId }, timers, isOpen: !isForCustomer }),
          },
        ],
      });
    },
  })
  .pipe(Component.provide([...taskControls]));

/** What tells the usual views of the list from each other. */
const kinds = ["only", "due"] as const;
type Kind = Pick<ProjectTaskFilter, (typeof kinds)[number]>;

export const Tasks = Html.component({
  name: "Tasks",
  props: Schema.Struct({ route: StaffRoute.subset(["Tasks"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    tasks: {
      query: ListTasks,
      args: ({ props: { route } }) => ({ query: Struct.omit(route.search, ["saving"]) }),
    },
    counts: { query: CountProjects, args: () => ({}) },
    projects: { query: ListProjects, args: () => ({ query: { state: "unfinished" as const } }) },
    workers: { query: ListWorkers, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { titles } = texts;
      const { list, project: about, tasks: own } = texts.projects;
      const { saving, ...filter } = h.props.route.search;
      const { before, due, holder, projectId, search } = filter;
      const kept = Struct.omit(filter, ["before", "order", ...kinds]);
      const isNarrowed = Array.isReadonlyArrayNonEmpty(Struct.keys(kept));
      const counts = Option.getOrNull(AsyncResult.value(h.queries.counts));
      const now = Struct.pick(filter, kinds);

      const view = (label: string, count: number | undefined, kind: Kind) => ({
        label,
        count: isNarrowed || count === undefined ? undefined : format.number(count),
        isCurrent: Equal.equals(now, kind),
        href: StaffRoute.Tasks.href({ search: { ...kept, ...kind } }),
      });
      const workers = Option.getOrElse(AsyncResult.value(h.queries.workers), Array.empty);
      const projects = Option.match(AsyncResult.value(h.queries.projects), {
        onNone: () => [],
        onSome: ({ entries }) => entries,
      });
      const parts = [
        FilterText({ label: own.search, name: "search", value: search }),
        FilterChoice({
          label: own.assignee,
          name: "holder",
          value: holder,
          options: [...workersIn(workers, visit.session), { value: "customer" as const, label: about.customer }],
        }),
        FilterChoice({
          label: list.title,
          name: "projectId",
          value: projectId,
          options: Array.map(projects, ({ id, title }) => ({ value: id, label: title })),
        }),
        ChoiceOfDue(texts, due),
      ];

      return Page(h, {
        props: { title: titles.Tasks },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, { title: page.title(h.h1), actions: [Kinds(h, texts, "Tasks")] }),
            SavedViews(h, {
              props: {
                label: own.views,
                tabs: [
                  view(messages.common.all, counts?.tasks.all, {}),
                  view(own.mine, counts?.tasks.mine, { only: "mine" }),
                  view(texts.planning.todos.late, counts?.tasks.late, { due: "late" }),
                  view(texts.overview.queue.week, counts?.tasks.week, { due: "week" }),
                ],
                list: "Tasks",
                asked: { _tag: "Tasks", filter: Struct.omit(filter, ["before"]) },
                parts,
                saving,
              },
            }),
            Filter(h, ...parts),
            Loaded(h, words, h.queries.tasks, ({ entries, next }) =>
              h.div.class("stack").children(
                Clock(h, {
                  props: { isRunning: Array.some(entries, ({ timers }) => Array.isReadonlyArrayNonEmpty(timers)) },
                  view: () => TaskRows(h, { props: { rows: entries } }),
                }),
                Pager(h, words, before, next ?? undefined, (more) =>
                  StaffRoute.Tasks.href({ search: { ...Struct.omit(filter, ["before"]), ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListTasks.layer, CountProjects.layer, ListProjects.layer, ListWorkers.layer]));
