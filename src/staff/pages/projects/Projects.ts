/** The projects that staff work on, with what is due, who works on them now, and what is not billed yet. */
import { Array, Equal, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterChoice, FilterOrder, FilterText, ofView } from "#components/Filter";
import { List } from "#components/List";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { ProgressLine } from "#components/Projects";
import { Head } from "#components/Record";
import { PatchAddress } from "#components/Searching";
import { Several } from "#components/Several";
import { Day, Pager, Status } from "#components/Show";
import { ProjectBadge } from "#components/Status";
import { Words, type Wording } from "#components/Words";
import { ProjectEntry, type ProjectFilter, ProjectOrder, ProjectStanding, runningFor } from "#domain/Projects";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { Clock } from "../../Clock.ts";
import { CustomerLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { SavedViews } from "../../SavedViews.ts";
import { Selection } from "../../Selection.ts";
import { Texts } from "../../Texts.ts";
import { projectsAsked } from "../../Viewed.ts";
import { Visit } from "../../Visit.ts";
import { ChoiceOfDue } from "../overview/Narrowing.ts";
import { colleaguesIn } from "../support/Desk.ts";
import { Kinds } from "./Kinds.ts";
import { CountProjects, ListProjects, ListProjectStatuses, ListWorkers, statusesIn } from "./Queries.ts";

/** The projects of a part of the list. Those with a timer that runs go on with it. */
const ProjectRows = Html.component({
  name: "ProjectRows",
  props: Schema.Struct({ rows: Schema.Array(ProjectEntry), route: StaffRoute.subset(["Projects"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit, clock: Clock },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { clock, texts, visit, words } = h.reads;
    const { format, messages, today } = words;
    const { list: own, tasks, time } = texts.projects;
    const { rows, route } = h.props;
    return List(h, words, {
      label: texts.titles.Projects,
      name: ({ title }) => title,
      rows,
      href: ({ id }) => StaffRoute.Project.href({ params: { id } }),
      sorting: ProjectOrder.sorting(projectsAsked(route.search)),
      empty: own.empty,
      first: { name: own.title, by: "title" },
      columns: [
        {
          name: texts.titles.Customer,
          by: "customer",
          cell: (row, { customer }) => (customer === null ? null : CustomerLink(row, words, visit, customer)),
        },
        {
          name: own.assignee,
          cell: (row, { assignee }) =>
            assignee === null ? row.span.class("faint").children(own.nobody) : assignee.name,
        },
        {
          name: own.state,
          cell: (row, { isWaiting, status }) =>
            row.div.class("words").children(
              // A status of the operator says more than that the work goes on.
              (!isWaiting || status.id !== "open") && ProjectBadge(row, words, status),
              isWaiting && row.div(Status(row, "quiet", own.waiting)),
            ),
        },
        { name: own.tasks, cell: (row, { progress }) => ProgressLine(row, words, progress) },
        {
          name: messages.common.project.dueOn,
          by: "dueOn",
          cell: (row, { dueOn, status }) =>
            dueOn === null
              ? null
              : row.span.class(status.meaning === "open" && dueOn < today && "late").children(Day(row, words, dueOn)),
        },
        {
          name: messages.common.project.duration,
          isNumber: true,
          cell: (_, { minutes, timers }) => format.worked(minutes + runningFor(timers, clock.now)),
        },
        {
          name: tasks.timer,
          isNumber: true,
          cell: (row, { timers }) =>
            Array.isReadonlyArrayNonEmpty(timers)
              ? row.div(
                  ...Array.map(timers, (timer) =>
                    row.div
                      .key(timer.admin?.id ?? "former")
                      .children(
                        format.worked(runningFor([timer], clock.now)),
                        row.div.class("faint small").children(timer.admin?.name ?? time.former),
                      ),
                  ),
                )
              : null,
        },
        {
          name: time.unbilled,
          isNumber: true,
          cell: (_, { unbilled }) => (unbilled === null ? null : format.money(unbilled)),
        },
      ],
    });
  },
});

/** What the list calls the ways in which a project stands. */
const standingsIn = ({ messages: { vocabulary } }: Wording, { projects: { list } }: StaffTexts) => ({
  unfinished: vocabulary.projectMeaning.open,
  waiting: list.waiting,
  finished: vocabulary.projectMeaning.done,
});

/** What tells the usual views of the list from each other. */
const kinds = ["state", "only", "due", "billing"] as const;
type Kind = Pick<ProjectFilter, (typeof kinds)[number]>;

export const Projects = Html.component({
  name: "Projects",
  props: Schema.Struct({ route: StaffRoute.subset(["Projects"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    projects: { query: ListProjects, args: ({ props: { route } }) => ({ query: projectsAsked(route.search) }) },
    counts: { query: CountProjects, args: () => ({}) },
    statuses: { query: ListProjectStatuses, args: () => ({}) },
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
      const { list: own } = texts.projects;
      const { route } = h.props;
      const filter = projectsAsked(route.search);
      const { assigneeId, before, customerId, due, invoiceId, search, state, ticketId } = filter;
      const kept = Struct.omit(filter, ["before", "order", ...kinds]);
      const isNarrowed = Array.isReadonlyArrayNonEmpty(Struct.keys(kept));
      const counts = Option.getOrNull(AsyncResult.value(h.queries.counts));
      const now = Struct.pick(filter, kinds);

      const view = (label: string, count: number | undefined, kind: Kind) => ({
        label,
        // The numbers are those of all projects, and would be wrong beside a list that is narrowed down.
        count: isNarrowed || count === undefined ? undefined : format.number(count),
        isCurrent: Equal.equals(now, kind),
        href: StaffRoute.Projects.href({ search: { ...kept, ...kind } }),
      });
      const standings = standingsIn(words, texts);
      const goingOn = { state: "unfinished" } as const;
      const tabs = [
        view(standings.unfinished, counts?.projects.unfinished, goingOn),
        // Who sees only their own has nothing to choose there.
        ...(visit.may("projects.all")
          ? [view(own.mine, counts?.projects.mine, { ...goingOn, only: "mine" as const })]
          : []),
        view(standings.waiting, counts?.projects.waiting, { state: "waiting" }),
        view(texts.planning.todos.late, counts?.projects.late, { ...goingOn, due: "late" }),
        view(texts.projects.time.unbilled, counts?.projects.unbilled, { billing: "unbilled" }),
        view(standings.finished, counts?.projects.finished, { state: "finished" }),
      ];

      const statuses = Option.getOrElse(AsyncResult.value(h.queries.statuses), Array.empty);
      const workers = Option.getOrElse(AsyncResult.value(h.queries.workers), Array.empty);
      const states = [
        ...Array.map(ProjectStanding.literals, (value) => ({ value, label: standings[value] })),
        // Those that wsctl gives by itself say nothing else than how a project stands.
        ...Array.filter(statusesIn(words, statuses), ({ value }) => value !== "open" && value !== "done"),
      ];
      const isOfTab = Array.some(tabs, ({ isCurrent }) => isCurrent);
      const parts = (byState: ReturnType<typeof FilterChoice>) => [
        FilterText({ label: own.search, name: "search", value: search }),
        FilterChoice({
          label: own.assignee,
          name: "assigneeId",
          value: assigneeId,
          options: colleaguesIn(workers, visit.session, texts.support.tickets.me),
        }),
        ofView(isOfTab, byState),
        ofView(isOfTab, ChoiceOfDue(texts, due)),
      ];
      const choice = { label: own.state, name: "state" };
      // The list has those that go on unless it is asked for more, so that going back to them clears the choice.
      const usual = projectsAsked(Struct.omit(route.search, ["state"])).state;
      const ofState =
        usual === undefined
          ? FilterChoice({ ...choice, value: state, options: states })
          : FilterChoice({
              ...choice,
              none: standings.unfinished,
              value: state === usual ? undefined : (state ?? "any"),
              options: [
                { value: "any", label: messages.common.all },
                ...Array.filter(states, ({ value }) => value !== usual),
              ],
            });

      return Page(h, {
        props: { title: titles.Projects },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [
                Kinds(h, texts, "Projects"),
                Opening(h, {
                  props: {
                    label: titles.NewProject,
                    href: StaffRoute.NewProject.href({
                      search: customerId === undefined ? {} : { customer: customerId },
                    }),
                    look: "side",
                    icon: "add",
                  },
                }),
              ],
            }),
            SavedViews(h, {
              props: {
                label: own.state,
                tabs,
                list: "Projects",
                asked: { _tag: "Projects", filter: Struct.omit(filter, ["before"]) },
                parts: parts(FilterChoice({ ...choice, value: state, options: states })),
                saving: route.search.saving,
              },
            }),
            Filter(
              h,
              ...parts(ofState),
              FilterOrder(ProjectOrder.sorting(filter), {
                title: own.title,
                customer: titles.Customer,
                dueOn: messages.common.project.dueOn,
                begun: own.begun,
              }),
            ),
            Selection(
              h,
              texts,
              [customerId, ticketId, invoiceId],
              StaffRoute.Projects.href({
                search: Struct.omit(filter, ["before", "customerId", "ticketId", "invoiceId"]),
              }),
            ),
            Loaded(h, words, h.queries.projects, ({ entries, next }) =>
              h.div.class("stack").children(
                Several(
                  h,
                  words,
                  { rows: entries, name: ({ title }) => title, actions: false },
                  Clock(h, {
                    props: { isRunning: Array.some(entries, ({ timers }) => Array.isReadonlyArrayNonEmpty(timers)) },
                    view: () => ProjectRows(h, { props: { rows: entries, route } }),
                  }),
                ),
                Pager(h, words, before, next ?? undefined, (more) =>
                  StaffRoute.Projects.href({ search: { ...Struct.omit(filter, ["before"]), ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      ListProjects.layer,
      CountProjects.layer,
      ListProjectStatuses.layer,
      ListWorkers.layer,
      PatchAddress.layer,
    ]),
  );
