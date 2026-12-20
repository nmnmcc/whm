import { Array, Option, pipe, Schema, SchemaTransformation } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Copyable } from "#components/Copyable";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";
import { fieldsOf, GatewayInput, GatewayName, gateways, notifications, notificationsPath } from "#domain/Modules";
import { addressIn } from "#domain/Site";

import { commands, queries } from "../../Client.ts";
import { type Inputs, ModuleSettings } from "../../ModuleFields.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { AccountInputs, AccountTable, valuesOf, withoutSecrets } from "./ModuleForm.ts";

class ListGateways extends UiHttpApi.QueryService<ListGateways>()("staff/ListGateways", {
  ...queries,
  group: "setup",
  endpoint: "gateways",
}) {}
class SaveGateway extends UiHttpApi.CommandService<SaveGateway>()("staff/SaveGateway", {
  ...commands,
  group: "setup",
  endpoint: "saveGateway",
}) {}

/** The form can hold the settings of any gateway. What is wrong with them is said by the one that it is for. */
const GatewayForm = Form.make("GatewayForm", {
  input: Schema.Struct({ name: GatewayName, enabled: Schema.Boolean, settings: ModuleSettings }).pipe(
    Schema.decodeTo(Schema.toType(GatewayInput), SchemaTransformation.passthrough({ strict: false })),
  ),
  command: SaveGateway,
  args: (payload) => ({ payload }),
  forget: withoutSecrets,
});

const inputs: Readonly<Record<GatewayName, Inputs>> = {
  banktransfer: fieldsOf(gateways.banktransfer.settings),
  paypal: fieldsOf(gateways.paypal.settings),
  stripe: fieldsOf(gateways.stripe.settings),
};

/** Nobody notifies wsctl of a bank transfer. */
const events: Readonly<Record<GatewayName, ReadonlyArray<string>>> = { banktransfer: [], ...notifications };

const { Gateways: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Saved: {} });

export const Gateways = Html.component({
  name: "Gateways",
  props: Schema.Struct({ route: StaffRoute.subset(["Gateways"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { gateways: { query: ListGateways, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const own = texts.setup.modules;
      const labelOf = (name: GatewayName) => gateways[name].label || texts.modules.bankTransfer;

      const told = (name: GatewayName) =>
        Array.isReadonlyArrayNonEmpty(events[name])
          ? h.section
              .class("notice stack narrow")
              .children(
                h.h3(own.notifications),
                h.p(own.address(labelOf(name))),
                h.p(Copyable(h, { props: { text: addressIn(visit.site, notificationsPath(name)) } })),
                h.p(own.events),
                h.ul(...Array.map(events[name], (event) => h.li.key(event).children(h.code(event)))),
              )
          : null;

      return Page(h, {
        props: { title: texts.titles.Gateways },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            Loaded(h, words, h.queries.gateways, (accounts) =>
              h.div.class("stack").children(
                pipe(
                  accounts,
                  Array.findFirst(({ name }) => name === h.props.route.search.edit),
                  Option.match({
                    onNone: () => null,
                    onSome: (account) =>
                      h.section
                        .key(account.name)
                        .class("card stack")
                        .children(
                          h.h2(labelOf(account.name)),
                          told(account.name),
                          GatewayForm(h, {
                            props: { subject: null, initial: valuesOf(account, inputs[account.name]) },
                            onEmit: { Sent: () => Message.Saved() },
                            view: (form) =>
                              AccountInputs(h, words, texts, form, {
                                account,
                                inputs: inputs[account.name],
                                enabled: { label: own.offer },
                                href: StaffRoute.Gateways.href(),
                              }),
                          }),
                        ),
                  }),
                ),
                AccountTable(h, words, texts, accounts, {
                  label: labelOf,
                  href: (edit) => StaffRoute.Gateways.href({ search: { edit } }),
                }),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListGateways.layer, SaveGateway.layer]));
