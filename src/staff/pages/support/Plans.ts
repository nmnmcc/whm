/** What is to happen to a ticket later, and what has come of it. */
import { Array, DateTime, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Part } from "#components/Record";
import { Rights } from "#components/Rights";
import { Status, Moment, type Mood } from "#components/Show";
import { Words } from "#components/Words";
import { noAction, TicketPlanInput, TicketPlanView } from "#domain/Automation";
import { DepartmentId, TicketId, TicketPlanId } from "#domain/Ids";
import { PlanLimit, type PlanState } from "#domain/Vocabulary";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { TroubleText } from "../logs/TroubleText.ts";
import { ActionFields, Doings } from "./Actions.ts";
import { Choices } from "./Desk.ts";

class PlanTicket extends UiHttpApi.CommandService<PlanTicket>()("staff/PlanTicket", {
  ...commands,
  group: "staffTickets",
  endpoint: "plan",
}) {}
class DropPlan extends UiHttpApi.CommandService<DropPlan>()("staff/DropPlan", {
  ...commands,
  group: "staffTickets",
  endpoint: "dropPlan",
}) {}

const PlanForm = Form.about("PlanForm", TicketId, {
  input: TicketPlanInput,
  command: PlanTicket,
  args: (payload, id) => ({ params: { id }, payload }),
});

const DropButton = Action.make("DropButton", Schema.Struct({ id: TicketId, planId: TicketPlanId }), {
  command: DropPlan,
  args: (params) => ({ params }),
});

const moods: Readonly<Record<PlanState, Mood>> = { planned: "warn", done: "good", dropped: "quiet", failed: "bad" };

export const Plans = Html.component({
  name: "Plans",
  props: Schema.Struct({
    ticketId: TicketId,
    plans: Schema.Array(TicketPlanView),
    choices: Choices,
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, rights: Rights },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { rights, texts, words } = h.reads;
      const { vocabulary } = words.messages;
      const { plans: own } = texts.support;
      const { choices, plans, ticketId } = h.props;

      return Part(
        h,
        {
          title: own.title,
          more:
            rights.may() &&
            h.a
              .attr("href", StaffRoute.Ticket.href({ params: { id: ticketId }, search: { form: "plan" } }))
              .children(own.add),
        },
        Array.isReadonlyArrayEmpty(plans)
          ? h.p.class("faint").children(words.messages.common.nothing)
          : h.div.class("stack").children(
              ...Array.map(plans, (plan) =>
                h.div.key(plan.id).children(
                  h.div
                    .class("row-apart")
                    .children(
                      Moment(h, words, plan.dueAt),
                      Status(h, moods[plan.state], vocabulary.planState[plan.state]),
                    ),
                  Doings(h, h.reads, plan.does, choices),
                  h.div
                    .class("faint small")
                    .children(vocabulary.planLimit[plan.limit], plan.planner !== null && ` · ${own.by(plan.planner)}`),
                  plan.trouble !== null &&
                    h.div
                      .class("small")
                      .children(plan.state === "planned" && own.again, TroubleText(h, h.reads, plan.trouble)),
                  plan.state === "planned" &&
                    DropButton(h, {
                      key: plan.id,
                      props: { subject: { id: ticketId, planId: plan.id }, label: own.drop, look: "text" },
                    }),
                ),
              ),
            ),
      );
    },
  })
  .pipe(Component.provide(DropPlan.layer));

/** What most people mean by a while. */
const aWhile = { _tag: "After", hours: 72 } as const;

const Message = UiSchema.TaggedEnum({ Sent: {} });
const Events = UiSchema.TaggedEnum({ Planned: {} });

/** The form by which something is planned. */
export const Planning = Html.component({
  name: "Planning",
  props: Schema.Struct({ ticketId: TicketId, departmentId: DepartmentId, choices: Choices }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: { Sent: ($) => $.emit(Events.Planned()) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { vocabulary } = words.messages;
      const { plans: own } = texts.support;
      const { choices, departmentId, ticketId } = h.props;
      return PlanForm(h, {
        props: {
          subject: ticketId,
          initial: { due: aWhile, limit: "until_reply", does: noAction },
        },
        onEmit: { Sent: () => Message.Sent() },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          const due = fields.cell("due");
          const after = due.value._tag === "After" ? { ...due, value: due.value } : null;
          const at = due.value._tag === "At" ? { ...due, value: due.value } : null;
          return fields.form(
            fields.select<"After" | "At">(
              {
                path: `${due.path}.kind`,
                value: due.value._tag,
                set: (kind) =>
                  due.set(kind === "After" ? aWhile : { _tag: "At", at: DateTime.add(words.openedAt, { days: 1 }) }),
              },
              {
                label: own.due,
                options: [
                  { value: "After", label: own.after },
                  { value: "At", label: own.at },
                ],
              },
            ),
            after !== null && fields.integer(Form.at(after, "hours"), { label: own.hours }),
            at !== null && fields.moment(Form.at(at, "at"), { label: own.moment }),
            ActionFields(h, h.reads, form, fields.cell("does"), choices, departmentId),
            fields.select(fields.cell("limit"), {
              label: own.limit,
              options: Array.map(PlanLimit.literals, (limit) => ({
                value: limit,
                label: vocabulary.planLimit[limit],
              })),
            }),
            fields.finish(own.save, StaffRoute.Ticket.href({ params: { id: ticketId } })),
          );
        },
      });
    },
  })
  .pipe(Component.provide(PlanTicket.layer));
