/** The payment methods that providers keep for the customer, and the ways to add, change and remove them. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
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
import { Page } from "#components/Page";
import { PayMethodInputs, PayMethodTable } from "#components/PayMethods";
import { Head } from "#components/Record";
import { Empty } from "#components/Show";
import { Words } from "#components/Words";
import { PayMethodId } from "#domain/Ids";
import { GatewayName } from "#domain/Modules";
import { Element, Keeping, PayMethodEdit } from "#domain/Payments";
import { moduleName } from "#localization/Cells";

import { commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class ListPayMethods extends UiHttpApi.QueryService<ListPayMethods>()("customer/ListPayMethods", {
  ...queries,
  group: "billing",
  endpoint: "payMethods",
}) {}
class ListKeepers extends UiHttpApi.QueryService<ListKeepers>()("customer/ListKeepers", {
  ...queries,
  group: "billing",
  endpoint: "payMethodKeepers",
}) {}
class KeepPayMethod extends UiHttpApi.CommandService<KeepPayMethod>()("customer/KeepPayMethod", {
  ...commands,
  group: "billing",
  endpoint: "keepPayMethod",
  invalidates: () => [],
}) {}
class PreferPayMethod extends UiHttpApi.CommandService<PreferPayMethod>()("customer/PreferPayMethod", {
  ...commands,
  group: "billing",
  endpoint: "preferPayMethod",
}) {}
class EditPayMethod extends UiHttpApi.CommandService<EditPayMethod>()("customer/EditPayMethod", {
  ...commands,
  group: "billing",
  endpoint: "editPayMethod",
}) {}
class RemovePayMethod extends UiHttpApi.CommandService<RemovePayMethod>()("customer/RemovePayMethod", {
  ...commands,
  group: "billing",
  endpoint: "removePayMethod",
}) {}

const AddButton = Action.make("AddButton", GatewayName, {
  command: KeepPayMethod,
  args: (gateway) => ({ payload: { gateway } }),
});

const args = (id: PayMethodId) => ({ params: { id } });
const Menu = More.make("Menu", PayMethodId, {
  prefer: More.doing({ command: PreferPayMethod, args }),
  remove: More.doing({ command: RemovePayMethod, args }),
});

const EditForm = Form.about("EditForm", PayMethodId, {
  input: PayMethodEdit,
  command: EditPayMethod,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(PayMethodEdit);

const Message = UiSchema.TaggedEnum({ Begun: { gateway: GatewayName, keeping: Keeping }, Saved: {} });

const { PayMethods: address } = Router.navigable(CustomerRoute);

export const PayMethods = Html.component({
  name: "PayMethods",
  props: Schema.Struct({ route: CustomerRoute.subset(["PayMethods"]) }),
  /** The form of a provider in which a method is added, which only that provider can open. */
  model: Schema.Struct({ element: Schema.NullOr(Element) }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    methods: { query: ListPayMethods, args: () => ({}) },
    keepers: { query: ListKeepers, args: () => ({}) },
  },
})
  .make({
    init: () => ({ element: null }),
    update: {
      Begun: ($, { gateway, keeping }) =>
        Keeping.match(keeping, {
          Redirect: ({ url }) => $.run(Leave.make({ to: url.href }).pipe(Command.asNoop)),
          Embedded: ({ element }) =>
            $.set({ element }).run(address.push({ search: { add: gateway } }).pipe(Command.asNoop)),
        }),
      Saved: ($) => $.run(address.push().pipe(Command.asNoop)),
    },
    view: (h, { element }) => {
      const { texts, visit, words } = h.reads;
      const { common } = words.messages;
      const own = common.payMethods;
      const { empty, intro, perInvoice } = texts.billing.payMethods;
      const { add, edit, kept } = h.props.route.search;
      const all = AsyncResult.all({ keepers: h.queries.keepers, methods: h.queries.methods });

      return Page(h, {
        props: { title: texts.titles.PayMethods },
        view: (page) =>
          h.section.class("stack").children(
            Loaded(h, words, all, ({ keepers: { canRemove, gateways }, methods }) => {
              const title = page.title(h.h1);
              if (Array.isReadonlyArrayEmpty(gateways) && Array.isReadonlyArrayEmpty(methods)) {
                const invoices = {
                  label: texts.titles.Invoices,
                  icon: "receipt_long",
                  href: CustomerRoute.Invoices.href(),
                };
                return h.div.class("stack").children(title, Empty(h, { text: perInvoice, add: invoices }));
              }
              const adding = Array.map(gateways, (gateway, index) =>
                AddButton(h, {
                  key: gateway,
                  props: {
                    subject: gateway,
                    label: gateways.length === 1 ? own.add : own.addWith(moduleName(gateway, words.naming)),
                    look: index === 0 ? "primary" : "usual",
                  },
                  onEmit: { Done: ({ result }) => Message.Begun({ gateway, keeping: result }) },
                }),
              );
              const editing = Option.getOrNull(Array.findFirst(methods, ({ id }) => id === edit));
              return h.div.class("stack").children(
                Head(h, { title, about: intro, actions: Array.isReadonlyArrayEmpty(methods) ? [] : adding }),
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
                Front(h, {
                  key: "edit",
                  props: { title: editing === null ? null : own.edit, name: "edit" },
                  slots: {
                    form:
                      editing === null
                        ? null
                        : EditForm(h, {
                            key: editing.id,
                            props: { subject: editing.id, initial: filled(editing), success: common.saved },
                            onEmit: { Sent: () => Message.Saved() },
                            view: (form) =>
                              PayMethodInputs(h, words, Fields.of(h, words, form), {
                                region: visit.reading.region,
                                back: CustomerRoute.PayMethods.href(),
                              }),
                          }),
                  },
                }),
                Array.isReadonlyArrayNonEmpty(methods)
                  ? PayMethodTable(h, words, methods, ({ id, isDefault, label, name }) =>
                      Menu(h, {
                        key: id,
                        props: {
                          subject: id,
                          label: name === "" ? label : name,
                          entries: [
                            ...(isDefault ? [] : [{ name: "prefer", label: own.prefer, icon: "star" }]),
                            {
                              label: common.edit,
                              icon: "edit",
                              href: CustomerRoute.PayMethods.href({ search: { edit: id } }),
                            },
                            ...(canRemove
                              ? [
                                  {
                                    name: "remove",
                                    label: common.remove,
                                    icon: "delete",
                                    isBad: true,
                                    doubt: { question: own.question(label), consequence: own.consequence },
                                  },
                                ]
                              : []),
                          ],
                        },
                      }),
                    )
                  : h.div.class("empty").children(h.p(empty), h.div.class("row").children(...adding)),
              );
            }),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      ListPayMethods.layer,
      ListKeepers.layer,
      KeepPayMethod.layer,
      PreferPayMethod.layer,
      EditPayMethod.layer,
      RemovePayMethod.layer,
    ]),
  );
