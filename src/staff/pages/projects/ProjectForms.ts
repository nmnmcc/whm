/** What is filled in in front of a project: what it is about, the billing of its time, its tasks as a list, and links. */
import { Array, Option, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { worked } from "#components/Projects";
import { Words } from "#components/Words";
import { ProjectId } from "#domain/Ids";
import type { Need } from "#domain/Permission";
import {
  InvoiceLink,
  minutesBetween,
  ProjectCosts,
  ProjectStatusView,
  ProjectView,
  TaskListChoice,
  TaskListOfProject,
  TaskListView,
  TicketLink,
  TimeBilling,
} from "#domain/Projects";
import { Colleague } from "#domain/Support";
import { Invoicing } from "#domain/Vocabulary";

import { commands } from "../../Client.ts";
import { customerQueries } from "../../CustomerField.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListCustomerInvoices, ListCustomerServices, ListCustomerTickets } from "../customers/Records.ts";
import { ServicesOf } from "../support/ServicesOf.ts";
import { CostsFields } from "./CostsFields.ts";
import { customerOf, ProjectAbout, projectFields } from "./ProjectFields.ts";
import { isEnded } from "./ProjectTime.ts";

const of = { ...commands, group: "projects" } as const;

class EditProject extends UiHttpApi.CommandService<EditProject>()("staff/EditProject", { ...of, endpoint: "edit" }) {}
class SetCosts extends UiHttpApi.CommandService<SetCosts>()("staff/SetCosts", { ...of, endpoint: "setCosts" }) {}
class BillTime extends UiHttpApi.CommandService<BillTime>()("staff/BillTime", { ...of, endpoint: "bill" }) {}
class KeepList extends UiHttpApi.CommandService<KeepList>()("staff/KeepList", { ...of, endpoint: "keepList" }) {}
class TakeList extends UiHttpApi.CommandService<TakeList>()("staff/TakeList", { ...of, endpoint: "takeList" }) {}
class LinkTicket extends UiHttpApi.CommandService<LinkTicket>()("staff/LinkTicket", {
  ...of,
  endpoint: "linkTicket",
}) {}
class LinkInvoice extends UiHttpApi.CommandService<LinkInvoice>()("staff/LinkInvoice", {
  ...of,
  endpoint: "linkInvoice",
}) {}

const about = <A, Whole extends object, Args, Sent, R>(
  name: string,
  input: Schema.Codec<A, Whole>,
  command: Form.Sender<Args, Sent, R>,
  args: (payload: A, id: ProjectId) => Args,
  needs?: Need,
) => Form.about(name, ProjectId, { input, command, args, needs });

const toProject = <P>(payload: P, id: ProjectId) => ({ params: { id }, payload });
const EditForm = about(
  "EditProjectForm",
  ProjectAbout,
  EditProject,
  ({ customerId, ...payload }, id) => toProject({ ...payload, customerId: customerOf(customerId) }, id),
  "projects.edit",
);
const CostsForm = about("ProjectCostsForm", ProjectCosts, SetCosts, toProject, "projects.bill");
const BillForm = about("BillTimeForm", TimeBilling, BillTime, toProject, "projects.bill");
const KeepForm = about("KeepListForm", TaskListOfProject, KeepList, toProject, "projects.edit");
const TakeForm = about("TakeListForm", TaskListChoice, TakeList, toProject);
const TicketForm = about("LinkTicketForm", TicketLink, LinkTicket, toProject, "projects.edit");
const InvoiceForm = about("LinkInvoiceForm", InvoiceLink, LinkInvoice, toProject, "projects.edit");

const filled = Form.filled(ProjectAbout);
const priced = Form.filled(ProjectCosts);

export const ProjectForm = Schema.Literals(["edit", "costs", "bill", "keep", "link", "list"]);
export type ProjectForm = typeof ProjectForm.Type;

const Message = UiSchema.TaggedEnum({ Finished: {} });
const Events = UiSchema.TaggedEnum({ Finished: {} });

export const ProjectForms = Html.component({
  name: "ProjectForms",
  props: Schema.Struct({
    project: ProjectView,
    form: ProjectForm,
    statuses: Schema.Array(ProjectStatusView),
    workers: Schema.Array(Colleague),
    lists: Schema.Array(TaskListView),
  }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    tickets: {
      query: ListCustomerTickets,
      args: ({ props: { form, project }, reads: { visit } }) =>
        form === "link" && project.customer !== null && visit.may("support")
          ? { query: { customerId: project.customer.id } }
          : undefined,
    },
    invoices: {
      query: ListCustomerInvoices,
      args: ({ props: { form, project }, reads: { visit } }) =>
        form === "link" && project.customer !== null && visit.may("billing")
          ? { query: { customerId: project.customer.id } }
          : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: { Finished: ($) => $.emit(Events.Finished()) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { common } = messages;
      const { forms: own } = texts.projects;
      const { invoicing, projectField } = messages.vocabulary;
      const { form, lists, project, statuses, workers } = h.props;
      const { assignee, billing, costs, customer, draft, dueOn, id, service, startsOn, status, tasks, time, title } =
        project;
      const back = StaffRoute.Project.href({ params: { id } });
      const finished = { Sent: () => Message.Finished() };

      const editing = () =>
        EditForm(h, {
          props: {
            subject: id,
            initial: filled({
              title,
              customerId: customer?.id ?? "",
              assigneeId: assignee?.id ?? null,
              status: status.id,
              startsOn,
              dueOn,
              serviceId: service?.id ?? null,
              draft: draft === null ? null : new URL(draft),
            }),
          },
          onEmit: finished,
          view: (sent) => {
            const fields = Fields.of(h, words, sent);
            return ServicesOf(h, {
              props: { chosen: sent.whole.value.customerId },
              view: ({ services }) => {
                const each = projectFields(h, { texts, words, session: visit.session }, sent, sent.whole, {
                  service,
                  services,
                  statuses,
                  workers,
                });
                return fields.form(
                  each.title,
                  each.customer,
                  each.service,
                  each.assignee,
                  each.status,
                  h.div.class("columns columns-s").children(each.startsOn, each.dueOn),
                  each.draft,
                  fields.finish(common.save, back),
                );
              },
            });
          },
        });

      const costing = () =>
        CostsForm(h, {
          props: { subject: id, initial: priced(costs) },
          onEmit: finished,
          view: (sent) =>
            Fields.of(h, words, sent).form(
              CostsFields(h, { texts, words }, sent, sent.whole, {
                payer: billing,
                isOrdered: costs.terms._tag === "Ordered",
              }),
              Fields.of(h, words, sent).finish(common.save, back),
            ),
        });

      const billingForm = () => {
        if (billing === null) return h.div();
        const unbilled = Array.filter(Array.filter(time, isEnded), (entry) => entry.billableId === null);
        const labelOf = (entry: (typeof unbilled)[number]) =>
          Array.join(
            [
              entry.admin?.name ?? own.former,
              ...Option.toArray(
                Option.map(
                  Array.findFirst(tasks, (task) => task.id === entry.taskId),
                  (task) => task.title,
                ),
              ),
              format.instant(entry.startedAt),
              worked(words, minutesBetween(entry.startedAt, entry.endedAt)),
            ],
            " · ",
          );
        return BillForm(h, {
          props: {
            subject: id,
            success: own.billed,
            initial: {
              entries: Array.map(unbilled, (entry) => entry.id),
              rate: billing.rate ?? 0,
              taxable: true,
              invoicing: "next",
            },
          },
          onEmit: finished,
          view: (sent) => {
            const fields = Fields.of(h, words, sent);
            return fields.form(
              h.p(own.billHint),
              fields.checks(fields.cell("entries"), {
                label: own.entries,
                options: Array.map(unbilled, (entry) => ({ value: entry.id, label: labelOf(entry) })),
              }),
              fields.amount(fields.cell("rate"), billing.currency, { label: own.rate }),
              fields.checkbox(fields.cell("taxable"), { label: texts.billing.lines.taxable }),
              fields.radios(fields.cell("invoicing"), {
                label: projectField.invoicing,
                options: Array.map(Invoicing.literals, (value) => ({ value, label: invoicing[value] })),
              }),
              fields.finish(own.bill, back),
            );
          },
        });
      };

      const keeping = () =>
        KeepForm(h, {
          props: { subject: id, success: own.kept, initial: { name: title } },
          onEmit: finished,
          view: (sent) => {
            const fields = Fields.of(h, words, sent);
            return fields.form(
              fields.text(fields.cell("name"), { label: own.listName }),
              fields.finish(own.keep, back),
            );
          },
        });

      const taking = () =>
        TakeForm(h, {
          props: { subject: id, initial: { taskListId: lists[0]?.id ?? "" } },
          onEmit: finished,
          view: (sent) => {
            const fields = Fields.of(h, words, sent);
            return fields.form(
              fields.select(fields.cell("taskListId"), {
                label: own.list,
                options: Array.map(lists, (list) => ({ value: list.id, label: list.name })),
              }),
              fields.finish(own.take, back),
            );
          },
        });

      const linking = () =>
        h.div.class("stack stack-l").children(
          visit.may("support") &&
            Loaded(h, words, h.queries.tickets, ({ entries }) =>
              TicketForm(h, {
                props: { subject: id, success: own.linked, initial: { ticketId: "" } },
                onEmit: finished,
                view: (sent) => {
                  const fields = Fields.of(h, words, sent);
                  return fields.form(
                    fields.select(fields.cell("ticketId"), {
                      label: texts.titles.Ticket,
                      options: Array.map(entries, (ticket) => ({
                        value: ticket.id,
                        label: `${ticket.number} · ${ticket.subject}`,
                      })),
                    }),
                    fields.submit(own.linkTicket),
                  );
                },
              }),
            ),
          visit.may("billing") &&
            Loaded(h, words, h.queries.invoices, ({ entries }) =>
              InvoiceForm(h, {
                props: { subject: id, success: own.linked, initial: { invoiceId: "" } },
                onEmit: finished,
                view: (sent) => {
                  const fields = Fields.of(h, words, sent);
                  return fields.form(
                    fields.select(fields.cell("invoiceId"), {
                      label: texts.titles.Invoice,
                      options: Array.map(entries, (invoice) => ({
                        value: invoice.id,
                        label: `${invoice.number ?? messages.document.invoice} · ${format.money(invoice.total)}`,
                      })),
                    }),
                    fields.submit(own.linkInvoice),
                  );
                },
              }),
            ),
        );

      const shown = {
        edit: editing,
        costs: costing,
        bill: billingForm,
        keep: keeping,
        list: taking,
        link: () => (customer === null ? h.div() : linking()),
      } satisfies Record<ProjectForm, unknown>;
      return shown[form]();
    },
  })
  .pipe(
    Component.provide([
      EditProject.layer,
      SetCosts.layer,
      BillTime.layer,
      KeepList.layer,
      TakeList.layer,
      LinkTicket.layer,
      LinkInvoice.layer,
      ListCustomerTickets.layer,
      ListCustomerInvoices.layer,
      customerQueries,
      ListCustomerServices.layer,
    ]),
  );
