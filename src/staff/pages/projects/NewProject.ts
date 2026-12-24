/**
 * A new project, for a customer or for nobody yet, with its tasks and what it costs. A list of tasks lays them out from
 * the day on which it begins. One that comes from a ticket is linked to it.
 */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Field } from "#components/Control";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head, Part } from "#components/Record";
import { Words } from "#components/Words";
import { ProjectId, TaskListId, TicketId } from "#domain/Ids";
import { ProjectCosts, type TaskListView, type Workdays } from "#domain/Projects";
import type { Colleague } from "#domain/Support";

import { commands, queries } from "../../Client.ts";
import { customerQueries } from "../../CustomerField.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListCustomerServices, ListCustomerTickets } from "../customers/Records.ts";
import { ServicesOf } from "../support/ServicesOf.ts";
import { GetTicket } from "../support/Ticket.ts";
import { CostsFields, listed } from "./CostsFields.ts";
import { beginningOn, blankTask, following, type Plan, PlannedTask } from "./Laying.ts";
import { GetProjectPayer, Payer } from "./Payer.ts";
import { customerOf, ProjectAbout, projectFields } from "./ProjectFields.ts";
import { ListProjectStatuses, ListTaskLists, ListWorkers } from "./Queries.ts";

class CreateProject extends UiHttpApi.CommandService<CreateProject>()("staff/CreateProject", {
  ...commands,
  group: "projects",
  endpoint: "create",
}) {}
class GetWorkdays extends UiHttpApi.QueryService<GetWorkdays>()("staff/GetWorkdays", {
  ...queries,
  group: "projectSetup",
  endpoint: "workdays",
}) {}

const Beginning = Schema.Struct({
  about: ProjectAbout,
  /** Without them, it costs what its list says. */
  costs: Schema.NullOr(ProjectCosts),
  ticketId: Schema.NullOr(TicketId),
  /** The list whose tasks stand among those of the project. */
  taskListId: Schema.NullOr(TaskListId),
  tasks: Schema.Array(PlannedTask),
});
type Beginning = typeof Beginning.Encoded;

const BeginForm = Form.make("BeginForm", {
  input: Beginning,
  command: CreateProject,
  args: ({ about, costs, taskListId, tasks, ticketId }) => ({
    payload: {
      ...about,
      customerId: customerOf(about.customerId),
      costs,
      ticketId,
      taskListId,
      // Whoever sees to the project does its tasks, until somebody else is given one.
      tasks: Array.map(tasks, ({ assigneeId, dueOn, title }) => ({
        title,
        dueOn,
        assigneeId: assigneeId ?? about.assigneeId,
        checklist: [],
      })),
    },
  }),
});

/** A project from another list: its tasks, whoever it names, and what it costs. */
const from = (whole: Beginning, list: TaskListView | undefined, time: Workdays): Beginning => {
  const { about, ...planned } = withPlan(whole, following(planOf(whole), list?.tasks ?? [], time));
  return {
    ...planned,
    about: { ...about, assigneeId: list?.nextId ?? about.assigneeId },
    taskListId: list?.id ?? null,
    costs: null,
  };
};

const nameOf = (workers: ReadonlyArray<Colleague>, id: string): string | null =>
  Option.getOrNull(
    Option.map(
      Array.findFirst(workers, (worker) => worker.id === id),
      Struct.get("name"),
    ),
  );

/** What was agreed on in the currency of one customer is nothing that another one pays. */
const costsOfNext = (costs: Beginning["costs"]) =>
  costs === null || costs.terms._tag === "Fixed" || (costs.terms._tag === "Hours" && costs.terms.rate !== null)
    ? null
    : costs;

const planOf = ({ about: { dueOn, startsOn }, tasks }: Beginning): Plan => ({ dueOn, startsOn, tasks });
const withPlan = (whole: Beginning, { dueOn, startsOn, tasks }: Plan): Beginning => ({
  ...whole,
  about: { ...whole.about, dueOn, startsOn },
  tasks,
});

const Message = UiSchema.TaggedEnum({ Created: { id: ProjectId } });

const { Project: address } = Router.navigable(StaffRoute);

const noTicket = AsyncResult.success(null);

export const NewProject = Html.component({
  name: "NewProject",
  props: Schema.Struct({ route: StaffRoute.subset(["NewProject"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    statuses: { query: ListProjectStatuses, args: () => ({}) },
    workers: { query: ListWorkers, args: () => ({}) },
    lists: { query: ListTaskLists, args: () => ({}) },
    time: { query: GetWorkdays, args: () => ({}) },
    ticket: {
      query: GetTicket,
      args: ({ props }) =>
        props.route.search.ticket === undefined ? undefined : { params: { id: props.route.search.ticket } },
    },
  },
})
  .make({
    init: () => null,
    update: { Created: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { newProject: own, project: shown, tasks: texted } = texts.projects;
      const { common } = words.messages;
      const { customer, ticket } = h.props.route.search;
      const offers = AsyncResult.all({
        lists: h.queries.lists,
        statuses: h.queries.statuses,
        ticket: ticket === undefined ? noTicket : h.queries.ticket,
        time: h.queries.time,
        workers: h.queries.workers,
      });
      const customerId = h.id("customer");
      const ticketId = h.id("ticket");
      return Page(h, {
        props: { title: texts.titles.NewProject },
        view: (page) =>
          h.article.class("stack stack-l").children(
            Head(h, { title: page.title(h.h1) }),
            Loaded(h, words, offers, ({ lists, statuses, ticket: source, time, workers }) => {
              const asker = source !== null && source.requester._tag === "Customer" ? source.requester : null;
              return BeginForm(h, {
                props: {
                  success: null,
                  subject: null,
                  initial: {
                    about: {
                      title: source?.subject ?? "",
                      customerId: asker?.id ?? customer ?? "",
                      assigneeId: visit.session?.id ?? null,
                      status: "open",
                      startsOn: words.today,
                      dueOn: null,
                      serviceId: source?.service?.id ?? null,
                      draft: null,
                    },
                    costs: null,
                    ticketId: source?.id ?? null,
                    taskListId: null,
                    tasks: [],
                  },
                },
                onEmit: { Sent: ({ result }) => Message.Created({ id: result }) },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  const { value: whole } = form.whole;
                  const about = fields.cell("about");
                  const tasks = fields.cell("tasks");
                  const list = Array.findFirst(lists, ({ id }) => id === whole.taskListId);
                  const chosen = about.value.customerId;
                  return ServicesOf(h, {
                    props: { chosen },
                    view: ({ services }) =>
                      Payer(h, {
                        props: { chosen },
                        view: ({ payer, tickets }) => {
                          const price = Option.getOrNull(
                            Option.map(
                              Array.findFirst(payer?.prices ?? [], ({ taskListId }) => taskListId === whole.taskListId),
                              Struct.get("price"),
                            ),
                          );
                          const way = Option.getOrElse(Option.map(list, Struct.get("way")), () => "Hours" as const);
                          const costs = fields.cell("costs");
                          const {
                            assignee,
                            customer: whose,
                            dueOn: due,
                            service,
                            title: name,
                          } = projectFields(
                            h,
                            { texts, words, session: visit.session },
                            form,
                            {
                              ...about,
                              // Neither the tickets nor the currency of one customer are those of another.
                              set: (next) =>
                                next.customerId === chosen
                                  ? about.set(next)
                                  : form.whole.set({
                                      ...whole,
                                      about: next,
                                      ticketId: null,
                                      costs: costsOfNext(whole.costs),
                                    }),
                            },
                            { service: null, services, statuses, workers },
                          );
                          return fields.sections(
                            h.div.class("parts").children(
                              h.div.class("stack stack-l").children(
                                Part(
                                  h,
                                  { title: own.about },
                                  name,
                                  h.div.class("columns columns-s").children(
                                    // What comes from a ticket is for whoever asked in it, and stays with it.
                                    source === null
                                      ? whose
                                      : Field(
                                          h,
                                          words,
                                          { id: customerId, label: shown.customer, isRequired: true },
                                          h.div
                                            .class("box")
                                            .children(
                                              h.output.id(customerId).children(asker?.name ?? shown.noCustomer),
                                            ),
                                        ),
                                    source === null
                                      ? Array.isReadonlyArrayNonEmpty(tickets) &&
                                          fields.optionalSelect(fields.cell("ticketId"), {
                                            label: own.ticket,
                                            none: common.none,
                                            options: Array.map(tickets, ({ id, number, subject }) => ({
                                              value: id,
                                              label: `${number} · ${subject}`,
                                            })),
                                          })
                                      : Field(
                                          h,
                                          words,
                                          { id: ticketId, label: own.ticket, isRequired: true },
                                          h.div.class("box").children(h.output.id(ticketId).children(source.number)),
                                        ),
                                    service,
                                    assignee,
                                    fields.day(
                                      {
                                        ...Form.at(about, "startsOn"),
                                        set: (startsOn) => withPlan(whole, beginningOn(planOf(whole), startsOn, time)),
                                      },
                                      { label: common.project.start },
                                    ),
                                    Array.isReadonlyArrayNonEmpty(lists) &&
                                      fields.optionalSelect(
                                        {
                                          ...fields.cell("taskListId"),
                                          set: (taskListId) =>
                                            from(
                                              whole,
                                              Option.getOrUndefined(
                                                Array.findFirst(lists, ({ id }) => id === taskListId),
                                              ),
                                              time,
                                            ),
                                        },
                                        {
                                          label: own.taskList,
                                          none: common.none,
                                          options: Array.map(lists, ({ id, name: called, tasks: those }) => ({
                                            value: id,
                                            label: own.listed(called, words.format.count(those.length)),
                                          })),
                                        },
                                      ),
                                    due,
                                  ),
                                ),
                                visit.may("projects.bill") &&
                                  CostsFields(
                                    h,
                                    { texts, words },
                                    form,
                                    { ...costs, value: costs.value ?? listed(way, price, payer !== null) },
                                    { payer, price },
                                  ),
                              ),
                              Part(
                                h,
                                {
                                  title: own.tasks,
                                  more: fields.changes(texted.add, Form.added(tasks, blankTask)),
                                },
                                Array.isReadonlyArrayEmpty(tasks.value)
                                  ? h.p.class("faint").children(texted.empty)
                                  : h.div.class("task-rows unlabelled").children(
                                      ...Array.map(Form.entriesOf(tasks), (row, index) =>
                                        h.div
                                          .key(`${index}`)
                                          .class("task-row")
                                          .children(
                                            fields.text(Form.at(row, "title"), { label: texted.title }),
                                            fields.optionalDay(Form.at(row, "dueOn"), { label: common.project.dueOn }),
                                            h.div
                                              .class("entry-changes")
                                              .children(
                                                fields.changesBeside(
                                                  "up",
                                                  common.moveUp,
                                                  Form.moved(tasks, index, -1),
                                                  index > 0,
                                                ),
                                                fields.changesBeside(
                                                  "down",
                                                  common.moveDown,
                                                  Form.moved(tasks, index, 1),
                                                  index < tasks.value.length - 1,
                                                ),
                                                fields.changesBeside(
                                                  "delete",
                                                  common.takeOut,
                                                  Form.removed(tasks, index),
                                                ),
                                              ),
                                            row.value.assigneeId !== null &&
                                              h.span.class("faint").children(nameOf(workers, row.value.assigneeId)),
                                          ),
                                      ),
                                    ),
                              ),
                            ),
                            fields.finish(
                              common.save,
                              ticket === undefined
                                ? StaffRoute.Projects.href()
                                : StaffRoute.Ticket.href({ params: { id: ticket } }),
                            ),
                          );
                        },
                      }),
                  });
                },
              });
            }),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      ListProjectStatuses.layer,
      ListWorkers.layer,
      ListTaskLists.layer,
      GetTicket.layer,
      GetWorkdays.layer,
      GetProjectPayer.layer,
      CreateProject.layer,
      customerQueries,
      ListCustomerServices.layer,
      ListCustomerTickets.layer,
    ]),
  );
