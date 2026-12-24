/** A new project, for a customer or for nobody yet. One that comes from a ticket is linked to it. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";
import { ProjectId, TaskListId, TicketId } from "#domain/Ids";

import { commands } from "../../Client.ts";
import { customerQueries } from "../../CustomerField.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListCustomerServices } from "../customers/Records.ts";
import { customerOf, ProjectAbout, ProjectFields } from "./ProjectFields.ts";
import { ListProjectStatuses, ListTaskLists, ListWorkers } from "./Queries.ts";

class CreateProject extends UiHttpApi.CommandService<CreateProject>()("staff/CreateProject", {
  ...commands,
  group: "projects",
  endpoint: "create",
}) {}

const Beginning = Schema.Struct({
  about: ProjectAbout,
  taskListId: Schema.NullOr(TaskListId),
  ticketId: Schema.NullOr(TicketId),
});

const BeginForm = Form.make("BeginForm", {
  input: Beginning,
  command: CreateProject,
  args: ({ about, ...more }) => ({ payload: { ...about, ...more, customerId: customerOf(about.customerId) } }),
});

const Message = UiSchema.TaggedEnum({ Created: { id: ProjectId } });

const { Project: address } = Router.navigable(StaffRoute);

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
  },
})
  .make({
    init: () => null,
    update: { Created: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { newProject: own } = texts.projects;
      const { customer, ticket } = h.props.route.search;
      const lists = Option.getOrElse(AsyncResult.value(h.queries.lists), Array.empty);
      return Page(h, {
        props: { title: texts.titles.NewProject },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            ticket !== undefined && h.p.class("notice").children(own.fromTicket),
            Loaded(h, words, AsyncResult.all({ statuses: h.queries.statuses, workers: h.queries.workers }), (offered) =>
              BeginForm(h, {
                props: {
                  success: null,
                  subject: null,
                  initial: {
                    about: {
                      title: "",
                      customerId: customer ?? "",
                      assigneeId: visit.session?.id ?? null,
                      status: "open",
                      dueOn: null,
                      serviceId: null,
                      draft: null,
                    },
                    taskListId: null,
                    ticketId: ticket ?? null,
                  },
                },
                onEmit: { Sent: ({ result }) => Message.Created({ id: result }) },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  return fields.form(
                    ...ProjectFields(h, { texts, words, session: visit.session }, form, fields.cell("about"), {
                      ...offered,
                      service: null,
                    }),
                    Array.isReadonlyArrayNonEmpty(lists) &&
                      fields.optionalSelect(fields.cell("taskListId"), {
                        label: own.taskList,
                        none: own.noTaskList,
                        options: Array.map(lists, ({ id, name }) => ({ value: id, label: name })),
                      }),
                    fields.submit(own.create),
                  );
                },
              }),
            ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      ListProjectStatuses.layer,
      ListWorkers.layer,
      ListTaskLists.layer,
      CreateProject.layer,
      customerQueries,
      ListCustomerServices.layer,
    ]),
  );
