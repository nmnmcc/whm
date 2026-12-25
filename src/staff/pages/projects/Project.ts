/** A project: when what happens with it, its tasks, how it stands and is billed, and what was written and kept. */
import { Array, Option, Order, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Front } from "#components/Front";
import { Beside } from "#components/Record";
import { type Event, Timeline } from "#components/Timeline";
import { Words, type Wording } from "#components/Words";
import type { ProjectView } from "#domain/Projects";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { projectStatusName } from "#localization/Statuses";

import { CustomerBeside } from "../../CustomerBar.ts";
import { NotesAbout } from "../../NotesAbout.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { GetProject, ProjectPage } from "./Frame.ts";
import { ProjectFiles } from "./ProjectFiles.ts";
import { ProjectForms } from "./ProjectForms.ts";
import { ProjectProperties } from "./ProjectProperties.ts";
import { ProjectRelated } from "./ProjectRelated.ts";
import { ProjectShown } from "./ProjectShown.ts";
import { ProjectTalk } from "./ProjectTalk.ts";
import { ProjectTasks } from "./ProjectTasks.ts";
import { ListProjectStatuses, ListTaskLists, ListWorkers } from "./Queries.ts";
import { billableIn, ProjectSums } from "./Sums.ts";

/** How many of the tasks that are ahead stand among what happens with the project. The table has all of them. */
const most = 2;

/** The work that is due next, the last that was done, and when the project is due and billed. */
const eventsOf = (
  { format, messages: { common }, today }: Wording,
  { projects: { project: own } }: StaffTexts,
  project: ProjectView,
): ReadonlyArray<Event> => {
  const { billing, dueOn, startsOn, tasks } = project;
  const done = Array.last(
    Array.sort(
      Array.flatMap(tasks, ({ doneAt, title }): ReadonlyArray<Event> =>
        doneAt === null ? [] : [[title, format.dayOf(doneAt)]],
      ),
      byDay,
    ),
  );
  const ahead = Array.sort(
    Array.flatMap(tasks, ({ doneAt, dueOn: day, title }): ReadonlyArray<Event> =>
      // The last ones are often due with the project, which has a place of its own.
      doneAt !== null || day === null || day <= today || day === dueOn ? [] : [[title, day]],
    ),
    byDay,
  );
  return [
    [common.project.start, startsOn],
    ...Option.toArray(done),
    ...Array.take(ahead, most),
    [common.project.dueOn, dueOn],
    [
      own.nextInvoice,
      Array.isReadonlyArrayNonEmpty(billableIn(project)) && billing !== null ? billing.nextInvoiceOn : null,
    ],
  ];
};
const byDay = Order.mapInput(Order.String, ([, day]: Event) => day ?? "");

const Message = UiSchema.TaggedEnum({ Finished: {}, Priced: {} });

const { Project: address } = Router.navigable(StaffRoute);

export const Project = Html.component({
  name: "Project",
  props: Schema.Struct({ route: StaffRoute.subset(["Project"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    project: { query: GetProject, args: ({ props: { route } }) => ({ params: route.params }) },
    statuses: { query: ListProjectStatuses, args: () => ({}) },
    workers: { query: ListWorkers, args: () => ({}) },
    lists: { query: ListTaskLists, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: {
      Finished: ($) => $.run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)),
      Priced: ($) =>
        $.run(address.push({ params: $.props.route.params, search: { form: "price" } }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, words } = h.reads;
      const { project: own } = texts.projects;
      const { search } = h.props.route;
      const workers = Option.getOrElse(AsyncResult.value(h.queries.workers), Array.empty);
      const lists = Option.getOrElse(AsyncResult.value(h.queries.lists), Array.empty);
      const statuses = Option.getOrElse(AsyncResult.value(h.queries.statuses), Array.empty);

      return ProjectPage(h, h.reads, h.queries.project, "Project", (project) => {
        const { customer, status, tasks, time } = project;
        // What somebody works on now says more than the status.
        const worked = Array.findFirst(
          tasks,
          (task) =>
            task.doneAt === null &&
            Array.some(time, ({ span, taskId }) => span._tag === "Running" && taskId === task.id),
        );
        const now = Option.match(worked, {
          onNone: () => projectStatusName(words, status),
          onSome: ({ title }) => title,
        });
        const form = search.form === "link" && customer === null ? undefined : search.form;
        return h.div.class("stack stack-l").children(
          Timeline(h, words, status.meaning === "done" ? null : now, eventsOf(words, texts, project)),
          Beside(
            h,
            [
              ProjectProperties(h, {
                props: { project, statuses, workers },
                onEmit: { Priced: () => Message.Priced() },
              }),
              ProjectSums(h, { props: { project } }),
              customer !== null && ProjectShown(h, { props: { project } }),
              ProjectFiles(h, { props: { project } }),
              ProjectRelated(h, { props: { project } }),
              customer !== null && CustomerBeside(h, { props: { customer } }),
              NotesAbout(h, { props: { about: { _tag: "Project", id: project.id } } }),
            ],
            ProjectTasks(h, { props: { project, edit: search.edit, workers } }),
            ProjectTalk(h, { props: { project, workers } }),
          ),
          Front(h, {
            props: { name: "form", title: form === undefined ? null : own.forms[form] },
            slots: {
              form:
                form === undefined
                  ? null
                  : ProjectForms(h, {
                      key: form,
                      props: { project, form, statuses, workers, lists },
                      onEmit: { Finished: () => Message.Finished() },
                    }),
            },
          }),
        );
      });
    },
  })
  .pipe(Component.provide([GetProject.layer, ListProjectStatuses.layer, ListWorkers.layer, ListTaskLists.layer]));
