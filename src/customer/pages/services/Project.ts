/** A project as its customer sees it: how far it has come, what waits for them, and the parts that the operator shows. */
import { Array, Number, Option, Order, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Attached } from "#components/Attached";
import { LinkButton } from "#components/Button";
import { Front } from "#components/Front";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { ProjectMessage, worked } from "#components/Projects";
import { Detail, Figures, Part } from "#components/Record";
import { Day, Facts, Moment } from "#components/Show";
import { ProjectBadge, TaskBadge } from "#components/Status";
import { Table } from "#components/Table";
import { Course, type Step } from "#components/Timeline";
import { type Wording, Words } from "#components/Words";
import { mayAccess } from "#domain/Access";
import type { ProjectTaskId } from "#domain/Ids";
import { minutesBetween, type OwnProjectView } from "#domain/Projects";
import { addressIn } from "#domain/Site";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";
import { purchaseName } from "#localization/Purchases";

import { addresses, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { AnswerTask } from "./AnswerTask.ts";
import { FeePart, feeText, hoursWithin } from "./ProjectFee.ts";
import { GiveFiles, WriteProject } from "./ProjectTalk.ts";

class GetProject extends UiHttpApi.QueryService<GetProject>()("customer/GetProject", {
  ...queries,
  group: "ownProjects",
  endpoint: "get",
}) {}

const Message = UiSchema.TaggedEnum({ Answered: {}, Added: {} });

const { Project: address } = Router.navigable(CustomerRoute);

/** So many steps stand beside each other. A project with more shows those around the one that it is at. */
const most = 7;

/** The begin of a project, its tasks that have a day, and the day when it is due. What is done comes first. */
const stepsOf = (
  { projects: own }: CustomerTexts,
  { format, messages }: Wording,
  { createdAt, dueOn, status, tasks }: OwnProjectView,
): ReadonlyArray<Step> => {
  const isOver = status.meaning === "done";
  const events = [
    { name: own.begin, day: format.dayOf(createdAt), isDone: true },
    ...Array.flatMap(tasks ?? [], ({ dueOn: day, state, title }) =>
      day === null ? [] : [{ name: title, day, isDone: isOver || state === "done" }],
    ),
    ...(dueOn === null ? [] : [{ name: messages.common.project.dueOn, day: dueOn, isDone: isOver }]),
  ];
  const inOrder = Array.sort(
    events,
    Order.mapInput(Order.String, ({ day }: (typeof events)[number]) => day),
  );
  const done = Array.filter(inOrder, ({ isDone }) => isDone);
  const ahead = Array.filter(inOrder, ({ isDone }) => !isDone);
  const step = (when: Step["when"], { day, name }: (typeof events)[number]): Step => ({
    when,
    name,
    at: day,
    time: format.day(day),
  });
  const steps = [
    ...Array.map(done, (event) => step("past", event)),
    ...Array.map(ahead, (event, index) => step(index === 0 ? "now" : "next", event)),
  ];
  const from = Number.clamp(done.length - Math.floor(most / 2), {
    minimum: 0,
    maximum: Math.max(0, steps.length - most),
  });
  return Array.take(Array.drop(steps, from), most);
};

export const Project = Html.component({
  name: "Project",
  props: Schema.Struct({ route: CustomerRoute.subset(["Project"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { project: { query: GetProject, args: ({ props }) => ({ params: props.route.params }) } },
})
  .make({
    init: () => null,
    update: {
      Answered: ($) => $.run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)),
      Added: ($) => $.run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { project: shown } = messages.common;
      const parts = messages.vocabulary.projectPart;
      const { projects: own } = texts;
      const { search } = h.props.route;
      const mayAnswer = visit.session !== null && mayAccess(visit.session, "projects.change");
      return LoadedPage(h, words, h.queries.project, (project) => {
        const { draft, dueOn, fee, files, id, service, status, tasks, tickets, time, title } = project;
        const back = CustomerRoute.Project.href({ params: { id } });
        const answering = (task: ProjectTaskId) =>
          CustomerRoute.Project.href({ params: { id }, search: { do: "accept", task } });
        const waiting = mayAnswer ? Array.filter(tasks ?? [], ({ state }) => state === "waiting") : [];
        const [next] = waiting;
        const answered =
          search.do === "accept" ? Option.getOrNull(Array.findFirst(waiting, (task) => task.id === search.task)) : null;
        const isAdding = search.do === "upload" && files !== null && mayAnswer;
        const steps = stepsOf(texts, words, project);
        const minutes = Array.reduce(time ?? [], 0, (sum, each) => sum + minutesBetween(each.startedAt, each.endedAt));
        const within = fee === null ? null : hoursWithin(fee);
        return Page(h, {
          props: { title, isPrivate: true },
          view: (page) =>
            Detail(
              h,
              {
                title: page.title(h.h1),
                state: ProjectBadge(h, words, status),
                actions: [
                  next !== undefined && LinkButton(h, { label: own.confirm, look: "main", href: answering(next.id) }),
                  draft !== null && LinkButton(h, { label: shown.draft, icon: "external", href: draft }),
                ],
                notices: [
                  Front(h, {
                    key: "accept",
                    props: { title: answered?.title ?? null, name: "do" },
                    slots: {
                      form:
                        answered === null
                          ? null
                          : AnswerTask(h, {
                              props: { projectId: id, task: answered, back },
                              onEmit: { Answered: () => Message.Answered() },
                            }),
                    },
                  }),
                  Front(h, {
                    key: "upload",
                    props: { title: isAdding ? parts.files : null, name: "do" },
                    slots: {
                      form: isAdding
                        ? GiveFiles(h, { props: { id, back }, onEmit: { Added: () => Message.Added() } })
                        : null,
                    },
                  }),
                ],
                figures: Figures(h, [
                  [shown.assignee, project.assignee],
                  [
                    shown.service,
                    service === null
                      ? null
                      : h.a
                          .attr("href", CustomerRoute.Service.href({ params: { id: service.id } }))
                          .children(purchaseName(words, { _tag: "Service", ...service })),
                  ],
                  [own.begin, Day(h, words, format.dayOf(project.createdAt))],
                  [shown.dueOn, dueOn === null ? null : Day(h, words, dueOn)],
                  [
                    parts.time,
                    minutes === 0
                      ? null
                      : own.ofLimit(worked(words, minutes), within === null ? null : worked(words, within)),
                  ],
                  [own.fee, fee === null ? null : feeText(texts, words, fee)],
                ]),
                timeline: steps.length > 1 && Course(h, steps),
                aside: [
                  fee !== null && FeePart(h, texts, words, fee),
                  files !== null &&
                    Part(
                      h,
                      {
                        title: parts.files,
                        more:
                          mayAnswer &&
                          h.a
                            .attr("href", CustomerRoute.Project.href({ params: { id }, search: { do: "upload" } }))
                            .children(own.upload),
                      },
                      Array.isReadonlyArrayEmpty(files)
                        ? h.p.class("faint").children(own.noFiles)
                        : Attached(h, words, files, (fileId) =>
                            addressIn(visit.site, addresses.ownProjects.download({ params: { id, fileId } })),
                          ),
                    ),
                  Array.isReadonlyArrayNonEmpty(tickets) &&
                    Part(
                      h,
                      { title: own.source },
                      Facts(
                        h,
                        Array.map(
                          tickets,
                          ({ number, openedOn, subject }) =>
                            [
                              format.day(openedOn),
                              h.a
                                .attrs({ href: CustomerRoute.Ticket.href({ params: { number } }), title: subject })
                                .children(own.ticket(number)),
                            ] as const,
                        ),
                      ),
                    ),
                ],
              },
              tasks !== null &&
                Part(
                  h,
                  {
                    title: parts.tasks,
                    more:
                      project.progress.tasks > 0 &&
                      h.span
                        .class("faint small")
                        .children(
                          shown.progress(format.number(project.progress.done), format.count(project.progress.tasks)),
                        ),
                  },
                  Table(h, words, {
                    rows: tasks,
                    key: (task) => task.id,
                    empty: { text: shown.noTasks, add: null },
                    columns: [
                      {
                        name: shown.task,
                        cell: (task) =>
                          Array.contains(waiting, task)
                            ? h.a.attr("href", answering(task.id)).children(task.title)
                            : task.title,
                      },
                      {
                        name: shown.assignee,
                        cell: (task) => (task.isForCustomer ? visit.session?.name : task.assignee),
                      },
                      { name: shown.dueOn, cell: (task) => task.dueOn !== null && Day(h, words, task.dueOn) },
                      { name: own.state, cell: (task) => TaskBadge(h, words, task.state) },
                    ],
                  }),
                ),
              time !== null &&
                Array.isReadonlyArrayNonEmpty(time) &&
                Part(
                  h,
                  { title: parts.time },
                  Table(h, words, {
                    rows: time,
                    key: (each) => each.id,
                    empty: { add: null },
                    columns: [
                      {
                        name: shown.who,
                        cell: (each) =>
                          h.div(
                            each.name ?? visit.site.companyName,
                            each.task !== null && h.div.class("faint small").children(each.task),
                          ),
                      },
                      { name: shown.began, cell: (each) => Moment(h, words, each.startedAt) },
                      {
                        name: shown.duration,
                        isNumber: true,
                        cell: (each) => worked(words, minutesBetween(each.startedAt, each.endedAt)),
                      },
                    ],
                  }),
                ),
              project.messages !== null &&
                (mayAnswer || Array.isReadonlyArrayNonEmpty(project.messages)) &&
                Part(
                  h,
                  { title: messages.common.conversation.label },
                  Array.isReadonlyArrayNonEmpty(project.messages) &&
                    h.div
                      .attrs({ role: "log", "aria-label": messages.common.conversation.label })
                      .children(
                        h.ol
                          .class("conversation")
                          .children(
                            ...Array.map(project.messages, (message) =>
                              ProjectMessage(h, words, message, { operator: visit.site.companyName }),
                            ),
                          ),
                      ),
                  mayAnswer && WriteProject(h, { props: { id, takesFiles: files !== null } }),
                ),
            ),
        });
      });
    },
  })
  .pipe(Component.provide(GetProject.layer));
