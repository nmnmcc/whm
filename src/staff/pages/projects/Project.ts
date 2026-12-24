/**
 * A project with all there is to it: its tasks, the time worked on them and
 * the timer that runs, what was written and kept, what it is linked to, and
 * what happened.
 */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Front } from "#components/Front";
import { Loaded, LoadedPage } from "#components/Loaded";
import { Log } from "#components/Log";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { ProgressOf, worked } from "#components/Projects";
import { Detail, Figures, Part } from "#components/Record";
import { Day, Facts, Moment, Pager } from "#components/Show";
import { ProjectBadge, TicketBadge } from "#components/Status";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { Amount } from "#domain/Amount";
import { InvoiceId, ProjectId, TicketId } from "#domain/Ids";
import { limitOf, ProjectTerms, type ProjectView } from "#domain/Projects";
import { activityText } from "#localization/ActivityText";

import { commands, queries } from "../../Client.ts";
import { CustomerBeside } from "../../CustomerBar.ts";
import { CustomerLink, InvoiceLink, ServiceLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ProjectFiles } from "./ProjectFiles.ts";
import { ProjectForms } from "./ProjectForms.ts";
import { ProjectMenu } from "./ProjectMenu.ts";
import { ProjectTalk } from "./ProjectTalk.ts";
import { ProjectTasks, StartTimer } from "./ProjectTasks.ts";
import { minutesOf, ProjectTime } from "./ProjectTime.ts";
import { ListProjectStatuses, ListTaskLists, ListWorkers } from "./Queries.ts";

const of = { ...commands, group: "projects" } as const;

class GetProject extends UiHttpApi.QueryService<GetProject>()("staff/GetProject", {
  ...queries,
  group: "projects",
  endpoint: "get",
  // Colleagues work on it meanwhile, and their timers run.
  refetchInterval: "30 seconds",
}) {}
class ProjectLog extends UiHttpApi.QueryService<ProjectLog>()("staff/ProjectLog", {
  ...queries,
  group: "projects",
  endpoint: "log",
}) {}
class StopTimer extends UiHttpApi.CommandService<StopTimer>()("staff/StopTimer", { ...of, endpoint: "stop" }) {}
class UnlinkTicket extends UiHttpApi.CommandService<UnlinkTicket>()("staff/UnlinkTicket", {
  ...of,
  endpoint: "unlinkTicket",
}) {}
class UnlinkInvoice extends UiHttpApi.CommandService<UnlinkInvoice>()("staff/UnlinkInvoice", {
  ...of,
  endpoint: "unlinkInvoice",
}) {}

const StartButton = Action.make("StartTimerButton", ProjectId, {
  command: StartTimer,
  args: (id) => ({ params: { id }, payload: { taskId: null } }),
});
const StopButton = Action.make("StopTimerButton", ProjectId, {
  command: StopTimer,
  args: (id) => ({ params: { id } }),
});
const UnlinkTicketButton = Action.make("UnlinkTicketButton", Schema.Struct({ id: ProjectId, ticketId: TicketId }), {
  command: UnlinkTicket,
  needs: "projects.edit",
  args: (params) => ({ params }),
});
const UnlinkInvoiceButton = Action.make("UnlinkInvoiceButton", Schema.Struct({ id: ProjectId, invoiceId: InvoiceId }), {
  command: UnlinkInvoice,
  needs: "projects.edit",
  args: (params) => ({ params }),
});

const Message = UiSchema.TaggedEnum({ Finished: {} });

const { Project: address } = Router.navigable(StaffRoute);

export const Project = Html.component({
  name: "Project",
  props: Schema.Struct({ route: StaffRoute.subset(["Project"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    project: { query: GetProject, args: ({ props: { route } }) => ({ params: route.params }) },
    log: {
      query: ProjectLog,
      args: ({ props: { route } }) => ({
        params: route.params,
        query: route.search.log === undefined ? {} : { before: route.search.log },
      }),
    },
    statuses: { query: ListProjectStatuses, args: () => ({}) },
    workers: { query: ListWorkers, args: () => ({}) },
    lists: { query: ListTaskLists, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: {
      Finished: ($) => $.run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { common } = messages;
      const { project: shown } = common;
      const { invoicing, projectField, projectTerms } = messages.vocabulary;
      const { project: own } = texts.projects;
      const { params, search } = h.props.route;
      const workers = Option.getOrElse(AsyncResult.value(h.queries.workers), Array.empty);
      const lists = Option.getOrElse(AsyncResult.value(h.queries.lists), Array.empty);
      const statuses = Option.getOrElse(AsyncResult.value(h.queries.statuses), Array.empty);

      const figures = ({ assignee, customer, dueOn, progress, service, startsOn, time }: ProjectView) =>
        Figures(h, [
          [texts.titles.Customer, customer === null ? null : CustomerLink(h, words, visit, customer)],
          [own.assignee, assignee?.name ?? own.nobody],
          [shown.service, service === null ? null : ServiceLink(h, words, visit, service)],
          [shown.start, Day(h, words, startsOn)],
          [shown.dueOn, dueOn === null ? null : Day(h, words, dueOn)],
          [own.progress, ProgressOf(h, words, progress)],
          [shown.altogether, Array.isReadonlyArrayEmpty(time) ? null : worked(words, minutesOf(time))],
        ]);

      const costsOf = ({ billing, costs }: ProjectView) => {
        const { hours, terms } = costs;
        const money = (amount: Amount | null) =>
          billing === null || amount === null ? null : format.money({ amount, currency: billing.currency });
        const worth = ProjectTerms.match(terms, {
          Fixed: ({ amount }) => money(amount),
          Hours: ({ rate }) => {
            const hourly = money(rate);
            return hourly === null ? null : shown.hourly(hourly);
          },
          Free: () => money(Amount.make(0)),
          Ordered: () => null,
        });
        return Part(
          h,
          {
            title: projectField.terms,
            more:
              visit.may("projects.bill") &&
              h.a.attr("href", StaffRoute.Project.href({ params, search: { form: "costs" } })).children(common.edit),
          },
          Facts(h, [
            [projectTerms[terms._tag], worth ?? "–"],
            [projectField.invoicing, terms._tag === "Fixed" ? invoicing[terms.invoicing] : null],
            [projectField.hours, hours === null ? null : format.decimal(hours)],
            [own.limit, money(limitOf(costs))],
            [own.billedSoFar, money(billing === null ? null : billing.billed)],
          ]),
        );
      };

      const facts = ({ createdAt, draft, watchers }: ProjectView) =>
        Part(
          h,
          { title: common.details },
          Facts(h, [
            [
              own.watchers,
              Array.isReadonlyArrayEmpty(watchers) ? null : format.list(Array.map(watchers, ({ name }) => name)),
            ],
            [own.created, Moment(h, words, createdAt)],
            [shown.draft, draft === null ? null : h.a.attr("href", draft).children(draft)],
          ]),
        );

      const links = (project: ProjectView) => {
        const { id, invoices, tickets } = project;
        const linkedTickets = tickets ?? [];
        const linkedInvoices = invoices ?? [];
        // What is linked is found in the menu, so nothing has to stand here while there is nothing.
        return (
          (Array.isReadonlyArrayNonEmpty(linkedTickets) || Array.isReadonlyArrayNonEmpty(linkedInvoices)) &&
          Part(
            h,
            { title: own.links },
            Array.isReadonlyArrayNonEmpty(linkedTickets) &&
              Table(h, words, {
                rows: linkedTickets,
                key: (ticket) => ticket.id,
                empty: { add: null },
                columns: [
                  {
                    name: texts.titles.Ticket,
                    cell: (ticket) =>
                      h.div(
                        h.a
                          .attr("href", StaffRoute.Ticket.href({ params: { id: ticket.id } }))
                          .children(ticket.subject),
                        h.div.class("faint small").children(ticket.number),
                      ),
                  },
                  { name: own.state, cell: ({ status }) => TicketBadge(h, words, status) },
                  {
                    name: null,
                    cell: (ticket) =>
                      UnlinkTicketButton(h, {
                        key: ticket.id,
                        props: { subject: { id, ticketId: ticket.id }, label: own.unlink, look: "text" },
                      }),
                  },
                ],
              }),
            Array.isReadonlyArrayNonEmpty(linkedInvoices) &&
              Table(h, words, {
                rows: linkedInvoices,
                key: (invoice) => invoice.id,
                empty: { add: null },
                columns: [
                  { name: texts.titles.Invoice, cell: (invoice) => InvoiceLink(h, words, visit, invoice) },
                  {
                    name: messages.document.invoicedOn,
                    cell: ({ issuedOn }) => issuedOn !== null && Day(h, words, issuedOn),
                  },
                  { name: messages.document.amount, isNumber: true, cell: ({ total }) => format.money(total) },
                  {
                    name: null,
                    cell: (invoice) =>
                      invoice.isLinked &&
                      UnlinkInvoiceButton(h, {
                        key: invoice.id,
                        props: { subject: { id, invoiceId: invoice.id }, label: own.unlink, look: "text" },
                      }),
                  },
                ],
              }),
          )
        );
      };

      const log = Part(
        h,
        { title: own.log },
        Loaded(h, words, h.queries.log, (found) =>
          h.div.class("stack").children(
            Array.isReadonlyArrayEmpty(found.entries)
              ? h.p.class("empty").children(common.nothing)
              : Log(
                  h,
                  Array.map(found.entries, ({ activity, actor, createdAt, id, name }) => ({
                    key: id,
                    when: format.instant(createdAt),
                    who: name ?? messages.vocabulary.actorKind[actor],
                    what: activityText(h.reads.words, activity),
                  })),
                ),
            Pager(h, words, search.log, nextOf(found), (more) =>
              StaffRoute.Project.href({ params, search: more.before === undefined ? {} : { log: more.before } }),
            ),
          ),
        ),
      );

      return LoadedPage(h, words, h.queries.project, (project) => {
        const { customer, id, status, time, title } = project;
        const running = Array.some(time, (entry) => entry.endedAt === null && entry.admin?.id === visit.session?.id);
        const form = search.form === "link" && customer === null ? undefined : search.form;
        return Page(h, {
          props: { title },
          view: (page) =>
            h.div.class("as-is").children(
              Detail(
                h,
                {
                  title: page.title(h.h1),
                  state: ProjectBadge(h, words, status),
                  actions: [
                    running
                      ? StopButton(h, { key: "stop", props: { subject: id, label: own.stop, look: "main" } })
                      : StartButton(h, { key: "start", props: { subject: id, label: own.start, look: "main" } }),
                    Opening(h, {
                      key: "edit",
                      props: {
                        label: common.edit,
                        icon: "edit",
                        href: StaffRoute.Project.href({ params, search: { form: "edit" } }),
                        needs: "projects.edit",
                      },
                    }),
                    ProjectMenu(h, { props: { project } }),
                  ],
                  figures: figures(project),
                  aside: [
                    costsOf(project),
                    facts(project),
                    ProjectFiles(h, { props: { project } }),
                    links(project),
                    customer !== null && CustomerBeside(h, { props: { customer } }),
                  ],
                },
                ProjectTasks(h, { props: { project, edit: search.edit, workers } }),
                ProjectTime(h, { props: { project, time: search.time, workers } }),
                ProjectTalk(h, { props: { project, workers } }),
                log,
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
            ),
        });
      });
    },
  })
  .pipe(
    Component.provide([
      GetProject.layer,
      ProjectLog.layer,
      StopTimer.layer,
      StartTimer.layer,
      UnlinkTicket.layer,
      UnlinkInvoice.layer,
      ListProjectStatuses.layer,
      ListWorkers.layer,
      ListTaskLists.layer,
    ]),
  );
