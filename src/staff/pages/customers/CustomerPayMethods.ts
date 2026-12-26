/** The payment methods that providers keep for a customer, which staff add, change and remove for them. */
import { Array, Option, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { ProviderForm } from "#components/Element";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Leave } from "#components/Leave";
import { Loaded } from "#components/Loaded";
import * as More from "#components/More";
import * as Order from "#components/Order";
import { PayMethodInputs, PayMethodTable } from "#components/PayMethods";
import { Empty } from "#components/Show";
import { Words } from "#components/Words";
import { CustomerId, PayMethodId } from "#domain/Ids";
import { GatewayName } from "#domain/Modules";
import { Element, Keeping, PayMethodEdit } from "#domain/Payments";
import { moduleName } from "#localization/Cells";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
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
class KeepPayMethod extends UiHttpApi.CommandService<KeepPayMethod>()("staff/KeepPayMethod", {
  ...commands,
  group: "staffBilling",
  endpoint: "keepPayMethod",
  invalidates: () => [],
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

const AddButton = Action.make("AddButton", Schema.Struct({ id: CustomerId, gateway: GatewayName }), {
  command: KeepPayMethod,
  args: ({ gateway, id }) => ({ params: { id }, payload: { gateway } }),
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

const Message = UiSchema.TaggedEnum({ Begun: { gateway: GatewayName, keeping: Keeping }, Saved: {} });

const { CustomerPayMethods: address } = Router.navigable(StaffRoute);

export const CustomerPayMethods = Html.component({
  name: "CustomerPayMethods",
  props: Schema.Struct({ route: StaffRoute.subset(["CustomerPayMethods"]) }),
  /** The form of a provider in which a method is added, which only that provider can open. */
  model: Schema.Struct({ element: Schema.NullOr(Element) }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    customer: { query: GetCustomer, args: ({ props }) => ({ params: props.route.params }) },
    methods: { query: ListPayMethods, args: ({ props }) => ({ params: props.route.params }) },
    keepers: { query: ListKeepers, args: ({ props }) => ({ params: props.route.params }) },
  },
})
  .make({
    init: () => ({ element: null }),
    update: {
      Begun: ($, { gateway, keeping }) =>
        Keeping.match(keeping, {
          Redirect: ({ url }) => $.run(Leave.make({ to: url.href }).pipe(Command.asNoop)),
          Embedded: ({ element }) =>
            $.set({ element }).run(
              address.push({ params: $.props.route.params, search: { add: gateway } }).pipe(Command.asNoop),
            ),
        }),
      Saved: ($) => $.run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)),
    },
    view: (h, { element }) => {
      const { texts, words } = h.reads;
      const { common } = words.messages;
      const own = common.payMethods;
      const { params, search } = h.props.route;
      const { add, edit, kept } = search;
      const here = (more: typeof search) => StaffRoute.CustomerPayMethods.href({ params, search: more });

      return CustomerPage(h, h.reads, h.queries.customer, "CustomerPayMethods", (customer) =>
        Loaded(h, words, h.queries.keepers, ({ gateways: keepers }) =>
          h.div.class("stack").children(
            h.div.class("row").children(
              ...Array.map(keepers, (gateway, index) =>
                AddButton(h, {
                  key: gateway,
                  props: {
                    subject: { id: customer.id, gateway },
                    label: keepers.length === 1 ? own.add : own.addWith(moduleName(gateway, words.naming)),
                    look: index === 0 ? "main" : "side",
                  },
                  onEmit: { Done: ({ result }) => Message.Begun({ gateway, keeping: result }) },
                }),
              ),
            ),
            kept === "pending" && h.p.class("notice").attr("role", "status").children(own.pending),
            kept === "failed" && h.p.class("notice notice-bad").attr("role", "alert").children(own.failed),
            Front(h, {
              key: "add",
              props: { title: add !== undefined && element !== null ? own.add : null, name: "add" },
              slots: {
                form:
                  element === null
                    ? null
                    : ProviderForm(h, { key: element.clientSecret, props: { element, label: own.keep } }),
              },
            }),
            Loaded(h, words, h.queries.methods, (methods) => {
              const editing = Option.getOrNull(Array.findFirst(methods, ({ id }) => id === edit));
              return h.div.class("stack").children(
                Front(h, {
                  key: "edit",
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
                  : Empty(h, { text: texts.customers.payMethods.empty }),
              );
            }),
          ),
        ),
      );
    },
  })
  .pipe(
    Component.provide([
      GetCustomer.layer,
      ListPayMethods.layer,
      ListKeepers.layer,
      KeepPayMethod.layer,
      ArrangePayMethods.layer,
      EditPayMethod.layer,
      RemovePayMethod.layer,
    ]),
  );
