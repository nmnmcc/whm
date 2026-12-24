/** The payment methods that providers keep for the customer, in the order in which they are charged, and what is charged. */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Loaded } from "#components/Loaded";
import * as Order from "#components/Order";
import { Page } from "#components/Page";
import { PayMethodInputs, PayMethodTable } from "#components/PayMethods";
import { Head, Part } from "#components/Record";
import { Empty, Moment, Pager, Status } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { PayMethodId } from "#domain/Ids";
import { PayMethodEdit } from "#domain/Payments";

import { commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ChargingRules, GetCharging } from "./Charging.ts";
import { KeepMethod } from "./KeepMethod.ts";
import { payLink } from "./PayLink.ts";
import { RemoveMethod } from "./RemoveMethod.ts";
import { ChargesTable, ListScheduled } from "./Scheduled.ts";
import { ListPayMethods } from "./Way.ts";

class ListKeepers extends UiHttpApi.QueryService<ListKeepers>()("customer/ListKeepers", {
  ...queries,
  group: "billing",
  endpoint: "payMethodKeepers",
}) {}
class ListCharges extends UiHttpApi.QueryService<ListCharges>()("customer/ListCharges", {
  ...queries,
  group: "billing",
  endpoint: "charges",
}) {}
class ArrangePayMethods extends UiHttpApi.CommandService<ArrangePayMethods>()("customer/ArrangePayMethods", {
  ...commands,
  group: "billing",
  endpoint: "arrangePayMethods",
}) {}
class EditPayMethod extends UiHttpApi.CommandService<EditPayMethod>()("customer/EditPayMethod", {
  ...commands,
  group: "billing",
  endpoint: "editPayMethod",
}) {}

const MethodOrder = Order.make(
  "MethodOrder",
  { id: PayMethodId, about: Schema.Null },
  { command: ArrangePayMethods, args: (payload) => ({ payload }) },
);

const EditForm = Form.about("EditForm", PayMethodId, {
  input: PayMethodEdit,
  command: EditPayMethod,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(PayMethodEdit);

const Message = UiSchema.TaggedEnum({ Saved: {} });

const { PayMethods: address } = Router.navigable(CustomerRoute);
const back = CustomerRoute.PayMethods.href();

export const PayMethods = Html.component({
  name: "PayMethods",
  props: Schema.Struct({ route: CustomerRoute.subset(["PayMethods"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    methods: { query: ListPayMethods, args: () => ({}) },
    keepers: { query: ListKeepers, args: () => ({}) },
    charging: { query: GetCharging, args: () => ({}) },
    scheduled: { query: ListScheduled, args: () => ({}) },
    charges: { query: ListCharges, args: ({ props }) => ({ query: Struct.pick(props.route.search, ["before"]) }) },
  },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { common, document } = words.messages;
      const { payMethods: shared } = common;
      const { invoices, payMethods: own } = texts.billing;
      const { before, edit, form, kept, remove } = h.props.route.search;
      const all = AsyncResult.all({ keepers: h.queries.keepers, methods: h.queries.methods });
      const scheduled = Array.filter(
        Option.getOrElse(AsyncResult.value(h.queries.scheduled), () => []),
        ({ method }) => method !== null,
      );

      return Page(h, {
        props: { title: texts.titles.PayMethods, isPrivate: true },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Loaded(h, words, all, ({ keepers: { canRemove, gateways }, methods }) => {
              const title = page.title(h.h1);
              const isKept = Array.isReadonlyArrayNonEmpty(methods);
              const editing = Option.getOrNull(Array.findFirst(methods, ({ id }) => id === edit));
              const removing = Option.getOrNull(Array.findFirst(methods, ({ id }) => canRemove && id === remove));
              const ids = Array.map(methods, ({ id }) => id);
              return h.div.class("stack stack-l").children(
                Head(h, {
                  title,
                  actions: [
                    Array.isReadonlyArrayNonEmpty(gateways) &&
                      LinkButton(h, {
                        label: common.add,
                        icon: "add",
                        look: "main",
                        href: CustomerRoute.PayMethods.href({ search: { form: "add" } }),
                      }),
                  ],
                }),
                kept === "pending" && h.p.class("notice").attr("role", "status").children(shared.pending),
                kept === "failed" && h.p.class("notice notice-bad").attr("role", "alert").children(shared.failed),
                Array.isReadonlyArrayNonEmpty(gateways) &&
                  Front(h, {
                    key: "add",
                    props: { title: form === "add" ? shared.add : null, name: "form" },
                    slots: { form: KeepMethod(h, { props: { gateways, kept: methods.length } }) },
                  }),
                Front(h, {
                  key: "edit",
                  props: { title: editing === null ? null : shared.edit, name: "edit" },
                  slots: {
                    form:
                      editing === null
                        ? null
                        : EditForm(h, {
                            key: editing.id,
                            props: { subject: editing.id, initial: filled(editing), success: common.saved },
                            onEmit: { Sent: () => Message.Saved() },
                            view: (inputs) =>
                              PayMethodInputs(h, words, Fields.of(h, words, inputs), {
                                region: visit.reading.region,
                                back,
                              }),
                          }),
                  },
                }),
                Front(h, {
                  key: "remove",
                  props: { title: removing === null ? null : shared.question(removing.label), name: "remove" },
                  slots: {
                    form:
                      removing === null
                        ? null
                        : RemoveMethod(h, {
                            key: removing.id,
                            props: {
                              method: removing,
                              charges: Array.filter(scheduled, ({ method }) => method?.id === removing.id),
                            },
                          }),
                  },
                }),
                isKept
                  ? PayMethodTable(h, words, {
                      methods,
                      place: ({ id, label }) =>
                        MethodOrder(h, { key: id, props: { id, about: null, all: ids, label } }),
                      actions: ({ id }) =>
                        h.div.class("row row-end").children(
                          LinkButton(h, {
                            label: common.edit,
                            look: "text",
                            href: CustomerRoute.PayMethods.href({ search: { edit: id } }),
                          }),
                          canRemove &&
                            LinkButton(h, {
                              label: common.remove,
                              look: "text",
                              href: CustomerRoute.PayMethods.href({ search: { remove: id } }),
                            }),
                        ),
                    })
                  : Empty(
                      h,
                      Array.isReadonlyArrayEmpty(gateways)
                        ? {
                            text: own.perInvoice,
                            add: { label: texts.titles.Invoices, href: CustomerRoute.Invoices.href() },
                          }
                        : { text: own.empty },
                    ),
              );
            }),
            h.div.class("columns columns-l").children(
              Loaded(h, words, h.queries.charging, (charging) => ChargingRules(h, { props: charging })),
              Array.isReadonlyArrayNonEmpty(scheduled) &&
                Part(h, { title: invoices.scheduled }, ChargesTable(h, words, texts, scheduled)),
            ),
            Loaded(h, words, h.queries.charges, (charges) =>
              Part(
                h,
                { title: own.charges },
                Table(h, words, {
                  rows: charges.entries,
                  key: ({ id }) => id,
                  empty: { text: own.noCharges, add: null },
                  columns: [
                    { name: document.day, cell: ({ at }) => Moment(h, words, at) },
                    {
                      name: invoices.invoice,
                      cell: ({ invoices: paid }) =>
                        h.div.class("row").children(
                          ...Array.map(paid, ({ id, number }) =>
                            h.a
                              .key(id)
                              .attr("href", CustomerRoute.Invoice.href({ params: { id } }))
                              .children(number),
                          ),
                        ),
                    },
                    { name: shared.method, cell: ({ method }) => method },
                    {
                      name: invoices.status,
                      cell: ({ invoices: paid, isOwed, status }) =>
                        h.div.class("row").children(
                          Status(h, status === "paid" ? "good" : "bad", own.results[status]),
                          isOwed &&
                            Option.match(Array.head(paid), {
                              onNone: () => null,
                              onSome: ({ id }) =>
                                LinkButton(h, { label: invoices.pay, look: "text", href: payLink(id) }),
                            }),
                        ),
                    },
                    { name: document.amount, isNumber: true, cell: ({ amount }) => words.format.money(amount) },
                  ],
                }),
                Pager(h, words, before, nextOf(charges), (more) => CustomerRoute.PayMethods.href({ search: more })),
              ),
            ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      ListPayMethods.layer,
      ListKeepers.layer,
      GetCharging.layer,
      ListScheduled.layer,
      ListCharges.layer,
      ArrangePayMethods.layer,
      EditPayMethod.layer,
    ]),
  );
