/** Something that a customer is to pay for: what it costs, when it is invoiced, and the invoices that it was on. */
import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LinkButton } from "#components/Button";
import { Front } from "#components/Front";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Detail, Figures, Part } from "#components/Record";
import { Day, type Mood, Status } from "#components/Show";
import { InvoiceBadge } from "#components/Status";
import { Table } from "#components/Table";
import { Course, type Step } from "#components/Timeline";
import { Words } from "#components/Words";
import type { CalendarDate } from "#domain/CalendarDate";
import { BillableId, CustomerId } from "#domain/Ids";
import type { Money } from "#domain/Money";

import { commands, queries } from "../../Client.ts";
import { CustomerBeside } from "../../CustomerBar.ts";
import { History } from "../../History.ts";
import { CustomerLink, InvoiceNumber } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { EditBillable } from "./EditBillable.ts";

class GetBillable extends UiHttpApi.QueryService<GetBillable>()("staff/GetBillable", {
  ...queries,
  group: "staffBilling",
  endpoint: "billable",
}) {}
class InvoiceBillable extends UiHttpApi.CommandService<InvoiceBillable>()("staff/InvoiceBillable", {
  ...commands,
  group: "staffBilling",
  endpoint: "invoiceAhead",
}) {}
class StopBillable extends UiHttpApi.CommandService<StopBillable>()("staff/StopBillable", {
  ...commands,
  group: "staffBilling",
  endpoint: "stopBillable",
}) {}
class RemoveBillable extends UiHttpApi.CommandService<RemoveBillable>()("staff/RemoveBillable", {
  ...commands,
  group: "staffBilling",
  endpoint: "removeBillable",
}) {}

const InvoiceButton = Action.make("InvoiceBillableButton", Schema.Struct({ id: BillableId, customerId: CustomerId }), {
  command: InvoiceBillable,
  args: ({ customerId, id }) => ({
    params: { id: customerId },
    payload: { services: [], addons: [], domains: [], billables: [id] },
  }),
});
const StopButton = Action.make("StopBillableButton", BillableId, {
  command: StopBillable,
  args: (id) => ({ params: { id } }),
});
const RemoveButton = Action.make("RemoveBillableButton", BillableId, {
  command: RemoveBillable,
  args: (id) => ({ params: { id } }),
  backTo: () => StaffRoute.Billables.href(),
});

/** So many of the invoices before are enough to see what is usual. */
const mostBefore = 2;

const moods = { held: "quiet", planned: "info", over: "good" } as const satisfies Readonly<Record<string, Mood>>;

const Message = UiSchema.TaggedEnum({ Finished: {} });

const { Billable: address } = Router.navigable(StaffRoute);

export const Billable = Html.component({
  name: "Billable",
  props: Schema.Struct({ route: StaffRoute.subset(["Billable"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { billable: { query: GetBillable, args: ({ props: { route } }) => ({ params: route.params }) } },
})
  .make({
    init: () => null,
    update: {
      Finished: ($) => $.run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages, today } = words;
      const { common, document } = messages;
      const { billing, catalog, sales, titles } = texts;
      const own = billing.billables;
      const { params, search } = h.props.route;

      return LoadedPage(h, words, h.queries.billable, (billable) => {
        const { ahead, cost, customer, description, id, invoices, nextOn, note, plan, taxable, worth } = billable;
        const mayChange = visit.may("billing.change");
        const wasInvoiced = Array.isReadonlyArrayNonEmpty(invoices);
        const state = plan === null ? "over" : plan._tag === "Held" ? "held" : "planned";
        const standing = own.states[state];

        const at = (when: "next" | "past", day: CalendarDate, amount: Money): Step => ({
          when,
          name: format.money(amount),
          at: day,
          time: format.day(day),
        });
        // What was cancelled is not paid for, and says nothing of what comes.
        const billed = Array.take(
          Array.filter(invoices, ({ status }) => status !== "cancelled"),
          mostBefore,
        );
        const steps: ReadonlyArray<Step> = [
          ...Array.map(Array.reverse(billed), ({ amount, issuedOn }) => at("past", issuedOn, amount)),
          { when: "now", name: standing, at: today, time: format.day(today) },
          ...Array.map(ahead, (day) => at("next", day, cost)),
        ];

        return Page(h, {
          props: { title: description },
          view: (page) =>
            h.div.class("as-is").children(
              Detail(
                h,
                {
                  title: page.title(h.h1),
                  state: Status(h, moods[state], standing),
                  actions: mayChange
                    ? [
                        plan !== null &&
                          InvoiceButton(h, {
                            props: { subject: { id, customerId: customer.id }, label: own.invoiceNow, look: "main" },
                          }),
                        LinkButton(h, {
                          label: common.edit,
                          href: StaffRoute.Billable.href({ params, search: { form: "edit" } }),
                        }),
                        // What was on an invoice stays with the books.
                        wasInvoiced
                          ? plan !== null &&
                            StopButton(h, {
                              props: {
                                subject: id,
                                label: own.stop,
                                doubt: { question: own.stopQuestion(description), consequence: own.stopConsequence },
                              },
                            })
                          : RemoveButton(h, {
                              props: {
                                subject: id,
                                label: common.remove,
                                look: "bad",
                                doubt: { question: catalog.question(description), consequence: catalog.consequence },
                              },
                            }),
                      ]
                    : [],
                  figures: Figures(h, [
                    [titles.Customer, CustomerLink(h, words, visit, customer)],
                    [document.amount, format.money(cost)],
                    [own.hours, worth._tag === "Hours" ? format.decimal(worth.hours) : null],
                    [
                      own.rate,
                      worth._tag === "Hours" ? format.money({ amount: worth.rate, currency: cost.currency }) : null,
                    ],
                    [own.period, plan?._tag === "Every" ? own.interval(plan.step, format.count(plan.every)) : null],
                    [own.nextOn, nextOn === null ? null : Day(h, words, nextOn)],
                    [
                      own.left,
                      plan?._tag === "Every" ? (plan.left === null ? own.endless : format.number(plan.left)) : null,
                    ],
                    [billing.lines.taxable, taxable ? null : common.no],
                  ]),
                  timeline: steps.length > 1 && Course(h, steps),
                  aside: [
                    History(h, { props: { kind: "Billable", id } }),
                    note !== "" && Part(h, { title: billing.internalNote }, h.p(note)),
                    CustomerBeside(h, { props: { customer } }),
                  ],
                },
                wasInvoiced &&
                  Part(
                    h,
                    { title: titles.Invoices },
                    Table(h, words, {
                      rows: invoices,
                      key: (invoice) => invoice.id,
                      empty: { add: null },
                      columns: [
                        { name: titles.Invoice, cell: (invoice) => InvoiceNumber(h, words, visit, invoice) },
                        { name: document.invoicedOn, cell: ({ issuedOn }) => Day(h, words, issuedOn) },
                        { name: sales.state, cell: ({ status }) => InvoiceBadge(h, words, status) },
                        { name: document.amount, isNumber: true, cell: ({ amount }) => format.money(amount) },
                      ],
                    }),
                  ),
              ),
              Front(h, {
                props: { name: "form", title: search.form === "edit" ? own.edit : null },
                slots: {
                  form:
                    search.form === "edit"
                      ? EditBillable(h, { props: { billable }, onEmit: { Saved: () => Message.Finished() } })
                      : null,
                },
              }),
            ),
        });
      });
    },
  })
  .pipe(Component.provide([GetBillable.layer, InvoiceBillable.layer, StopBillable.layer, RemoveBillable.layer]));
