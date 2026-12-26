/** The payment methods that providers keep for a customer, which staff add, change and remove for them. */
import { Array, Option, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LinkButton } from "#components/Button";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Loaded } from "#components/Loaded";
import * as More from "#components/More";
import * as Order from "#components/Order";
import { PayMethodInputs, PayMethodTable } from "#components/PayMethods";
import { Empty } from "#components/Show";
import { Words } from "#components/Words";
import { CustomerId, PayMethodId } from "#domain/Ids";
import { PayMethodEdit } from "#domain/Payments";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { AddMethod, GetMethodLink } from "./AddMethod.ts";
import { CustomerPage, GetCustomer } from "./Frame.ts";

class ListPayMethods extends UiHttpApi.QueryService<ListPayMethods>()("staff/ListPayMethods", {
  ...queries,
  group: "staffBilling",
  endpoint: "payMethods",
}) {}
class ListKeepers extends UiHttpApi.QueryService<ListKeepers>()("staff/ListKeepers", {
  ...queries,
  group: "staffBilling",
  endpoint: "payMethodKeepers",
}) {}
class WithdrawMethodLink extends UiHttpApi.CommandService<WithdrawMethodLink>()("staff/WithdrawMethodLink", {
  ...commands,
  group: "staffBilling",
  endpoint: "withdrawMethodLink",
}) {}
class ArrangePayMethods extends UiHttpApi.CommandService<ArrangePayMethods>()("staff/ArrangePayMethods", {
  ...commands,
  group: "staffBilling",
  endpoint: "arrangePayMethods",
}) {}
class EditPayMethod extends UiHttpApi.CommandService<EditPayMethod>()("staff/EditPayMethod", {
  ...commands,
  group: "staffBilling",
  endpoint: "editPayMethod",
}) {}
class RemovePayMethod extends UiHttpApi.CommandService<RemovePayMethod>()("staff/RemovePayMethod", {
  ...commands,
  group: "staffBilling",
  endpoint: "removePayMethod",
}) {}

const WithdrawButton = Action.make("WithdrawMethodLink", CustomerId, {
  command: WithdrawMethodLink,
  args: (id) => ({ params: { id } }),
});

const Subject = Schema.Struct({ id: CustomerId, method: PayMethodId });
const args = (params: typeof Subject.Type) => ({ params });
const Menu = More.make("Menu", Subject, {
  remove: More.doing({ command: RemovePayMethod, needs: "billing.delete", args }),
});

const MethodOrder = Order.make(
  "MethodOrder",
  { id: PayMethodId, about: CustomerId },
  { command: ArrangePayMethods, args: (payload, id) => ({ params: { id }, payload }) },
);

const EditForm = Form.about("EditForm", Subject, {
  input: PayMethodEdit,
  command: EditPayMethod,
  args: (payload, params) => ({ params, payload }),
});
const filled = Form.filled(PayMethodEdit);

const Message = UiSchema.TaggedEnum({ Saved: {} });

const { CustomerPayMethods: address } = Router.navigable(StaffRoute);

export const CustomerPayMethods = Html.component({
  name: "CustomerPayMethods",
  props: Schema.Struct({ route: StaffRoute.subset(["CustomerPayMethods"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    customer: { query: GetCustomer, args: ({ props }) => ({ params: props.route.params }) },
    methods: { query: ListPayMethods, args: ({ props }) => ({ params: props.route.params }) },
    keepers: { query: ListKeepers, args: ({ props }) => ({ params: props.route.params }) },
    asked: { query: GetMethodLink, args: ({ props }) => ({ params: props.route.params }) },
  },
})
  .make({
    init: () => null,
    update: {
      Saved: ($) => $.run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { common } = words.messages;
      const own = common.payMethods;
      const { params, search } = h.props.route;
      const { edit, form: front, kept } = search;
      const { payMethods: staffs } = texts.customers;
      const mayChange = visit.may("billing.change");
      const here = (more: typeof search) => StaffRoute.CustomerPayMethods.href({ params, search: more });

      return CustomerPage(h, h.reads, h.queries.customer, "CustomerPayMethods", (customer) =>
        h.div.class("stack").children(
          Loaded(h, words, h.queries.asked, (asked) =>
            Loaded(h, words, h.queries.keepers, ({ gateways }) => {
              const { open } = asked;
              const canAdd = mayChange && Array.isReadonlyArrayNonEmpty([...asked.gateways, ...gateways]);
              return h.div.class("stack").children(
                canAdd &&
                  h.div
                    .class("row")
                    .children(
                      LinkButton(h, { label: own.add, icon: "add", look: "main", href: here({ form: "add" }) }),
                    ),
                open !== null &&
                  h.div.class("notice row-apart").children(
                    h.span(staffs.open(open.recipient, words.format.day(open.until))),
                    mayChange &&
                      WithdrawButton(h, {
                        props: {
                          subject: customer.id,
                          label: staffs.withdraw,
                          look: "text",
                          success: staffs.withdrawn,
                        },
                      }),
                  ),
                Front(h, {
                  props: { title: canAdd && front === "add" ? own.add : null, name: "form" },
                  slots: {
                    form:
                      canAdd && front === "add"
                        ? AddMethod(h, { props: { id: customer.id, asked, here: gateways } })
                        : null,
                  },
                }),
              );
            }),
          ),
          kept === "pending" && h.p.class("notice").attr("role", "status").children(own.pending),
          kept === "failed" && h.p.class("notice notice-bad").attr("role", "alert").children(own.failed),
          Loaded(h, words, h.queries.methods, (methods) => {
            const editing = Option.getOrNull(Array.findFirst(methods, ({ id }) => id === edit));
            return h.div.class("stack").children(
              Front(h, {
                props: { title: editing === null ? null : own.edit, name: "edit" },
                slots: {
                  form:
                    editing === null
                      ? null
                      : EditForm(h, {
                          key: editing.id,
                          props: {
                            subject: { id: customer.id, method: editing.id },
                            initial: filled(editing),
                            success: common.saved,
                          },
                          onEmit: { Sent: () => Message.Saved() },
                          view: (form) =>
                            PayMethodInputs(h, words, Fields.of(h, words, form), {
                              region: customer.address?.country ?? null,
                              back: here({}),
                            }),
                        }),
                },
              }),
              Array.isReadonlyArrayNonEmpty(methods)
                ? PayMethodTable(h, words, {
                    methods,
                    place: ({ id, label }) =>
                      MethodOrder(h, {
                        key: id,
                        props: { id, about: customer.id, all: Array.map(methods, (method) => method.id), label },
                      }),
                    actions: ({ id, label }) =>
                      Menu(h, {
                        key: id,
                        props: {
                          subject: { id: customer.id, method: id },
                          label,
                          entries: [
                            { label: common.edit, icon: "edit", href: here({ edit: id }) },
                            {
                              name: "remove",
                              label: common.remove,
                              icon: "delete",
                              isBad: true,
                              doubt: { question: own.question(label), consequence: own.consequence },
                            },
                          ],
                        },
                      }),
                  })
                : Empty(h, { text: staffs.empty }),
            );
          }),
        ),
      );
    },
  })
  .pipe(
    Component.provide([
      GetCustomer.layer,
      ListPayMethods.layer,
      ListKeepers.layer,
      GetMethodLink.layer,
      WithdrawMethodLink.layer,
      ArrangePayMethods.layer,
      EditPayMethod.layer,
      RemovePayMethod.layer,
    ]),
  );
