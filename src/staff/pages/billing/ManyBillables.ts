/** What staff do with several billable items of the list at once. */
import { Array, Schema, Struct } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Close, Front } from "#components/Front";
import * as More from "#components/More";
import * as Several from "#components/Several";
import { Words } from "#components/Words";
import { BillableEntry, PlanInput } from "#domain/Billables";
import { BillableId } from "#domain/Ids";
import { usualDays } from "#domain/Invoices";
import { Refusals } from "#domain/Several";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class Invoice extends UiHttpApi.CommandService<Invoice>()("staff/InvoiceBillables", {
  ...commands,
  group: "staffBilling",
  endpoint: "invoiceBillables",
}) {}
class Plan extends UiHttpApi.CommandService<Plan>()("staff/PlanBillables", {
  ...commands,
  group: "staffBilling",
  endpoint: "planBillables",
}) {}
class Remove extends UiHttpApi.CommandService<Remove>()("staff/RemoveBillables", {
  ...commands,
  group: "staffBilling",
  endpoint: "removeBillables",
}) {}

const Subject = Schema.Array(BillableId);
type Subject = typeof Subject.Type;
const needs = "billing.change";

const Deeds = More.make("BillablesDeeds", Subject, {
  invoice: More.doing({ command: Invoice, needs, args: (billables: Subject) => ({ payload: { billables } }) }),
  next: More.doing({
    command: Plan,
    needs,
    args: (billables: Subject) => ({ payload: { billables, plan: { _tag: "NextInvoice" as const } } }),
  }),
  remove: More.doing({ command: Remove, needs, args: (billables: Subject) => ({ payload: { billables } }) }),
});

const DayForm = Form.about("PlanBillablesForm", Subject, {
  input: PlanInput.cases.On,
  command: Plan,
  args: (plan, billables) => ({ payload: { billables, plan } }),
});

const Refused = { refused: Refusals(Schema.String) };
const Message = UiSchema.TaggedEnum({ Done: Refused, Sent: Refused });

/** What repeats has days of its own, and forgets them if it is planned anew. So that is only offered for the others. */
export const BillablesActions = Html.component({
  name: "BillablesActions",
  props: Schema.Struct({
    route: StaffRoute.subset(["Billables"]),
    chosen: Schema.NonEmptyArray(BillableEntry),
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: {
      Done: ($, { refused }) => $.send(Several.Chosen, Several.Worked({ refused })),
      Sent: ($, { refused }) =>
        $.run(Close.make({ name: "form" }).pipe(Command.asNoop)).send(Several.Chosen, Several.Worked({ refused })),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages, today } = words;
      const { billing, catalog, setup } = texts;
      const own = billing.billables;
      const { chosen, route } = h.props;
      const subject = Array.map(chosen, Struct.get("id"));
      const many = format.count(subject.length);
      const areOpen = Array.every(chosen, ({ plan }) => plan !== null);
      const arePlannable = areOpen && Array.every(chosen, ({ plan }) => plan?._tag !== "Every");
      const isPlanning = route.search.form === "day" && arePlannable && visit.may(needs);
      const back = StaffRoute.Billables.href({ search: Struct.omit(route.search, ["form"]) });

      const entries: ReadonlyArray<More.Entry | false> = [
        areOpen && {
          name: "invoice",
          label: own.invoiceNow,
          icon: "invoice",
          doubt: { question: own.invoiceQuestion(many), consequence: own.invoiceConsequence },
        },
        arePlannable && { name: "next", label: own.nextInvoice, icon: "file" },
        arePlannable && {
          label: own.onDay,
          icon: "calendar",
          href: StaffRoute.Billables.href({ search: { ...route.search, form: "day" } }),
        },
        areOpen && {
          name: "remove",
          label: messages.common.remove,
          icon: "close",
          isBad: true,
          doubt: { question: own.removeQuestion(many), consequence: catalog.consequence },
        },
      ];

      return h.div.class("as-is").children(
        visit.may(needs) &&
          Deeds(h, {
            props: { subject, entries: Array.filter(entries, (entry) => entry !== false), shown: 4 },
            onEmit: { Done: ({ refused }) => Message.Done({ refused }) },
          }),
        Front(h, {
          props: { name: "form", title: isPlanning ? own.onDay : null },
          slots: {
            form: isPlanning
              ? DayForm(h, {
                  props: {
                    subject,
                    initial: { _tag: "On", day: today, daysToPay: usualDays, notify: true },
                    success: null,
                  },
                  onEmit: { Sent: ({ result }) => Message.Sent({ refused: result }) },
                  view: (form) => {
                    const fields = Fields.of(h, words, form);
                    const daysToPay = fields.cell("daysToPay");
                    return fields.form(
                      fields.day(fields.cell("day"), { label: own.nextOn }),
                      fields.integer(daysToPay, {
                        label: own.daysToPay,
                        unit: setup.settings.units.days(format.count(daysToPay.value)),
                      }),
                      fields.checkbox(fields.cell("notify"), { label: billing.refunding.notify }),
                      fields.finish(messages.common.save, back),
                    );
                  },
                })
              : null,
          },
        }),
      );
    },
  })
  .pipe(Component.provide([Invoice.layer, Plan.layer, Remove.layer, Close.layer]));
