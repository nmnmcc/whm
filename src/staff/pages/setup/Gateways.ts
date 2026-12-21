import { Icon } from "@nmnmcc/material/Icon";
import { Array, Schema, SchemaTransformation } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Copyable } from "#components/Copyable";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Words } from "#components/Words";
import { fieldsOf, GatewayInput, GatewayName, gateways, notifications, notificationsPath } from "#domain/Modules";
import { addressIn } from "#domain/Site";

import { commands, queries } from "../../Client.ts";
import { type Inputs, ModuleSettings } from "../../ModuleFields.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { AccountInputs, Accounts, valuesOf, withoutSecrets } from "./ModuleForm.ts";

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
  gocardless: fieldsOf(gateways.gocardless.settings),
  paypal: fieldsOf(gateways.paypal.settings),
  stripe: fieldsOf(gateways.stripe.settings),
};

/** Nobody notifies wsctl of a bank transfer. */
const events: Readonly<Partial<Record<GatewayName, ReadonlyArray<string>>>> = notifications;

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

      // A processor that sends all of its events has none to choose.
      const told = (name: GatewayName) => {
        const chosen = events[name];
        return chosen === undefined
          ? null
          : h.section
              .class("notice stack")
              .children(
                h.h3(own.notifications),
                h.p(own.address(labelOf(name))),
                h.p(Copyable(h, { key: "address", props: { text: addressIn(visit.site, notificationsPath(name)) } })),
                Array.isReadonlyArrayNonEmpty(chosen) && h.p(own.events),
                Array.isReadonlyArrayNonEmpty(chosen) &&
                  h.ul(
                    ...Array.map(chosen, (event) =>
                      h.li.key(event).children(Copyable(h, { key: event, props: { text: event } })),
                    ),
                  ),
              );
      };

      return Page(h, {
        props: { title: texts.titles.Gateways },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, { title: page.title(h.h1), about: texts.setup.hub.about.Gateways }),
            Loaded(h, words, h.queries.gateways, (accounts) =>
              h.div.class("stack").children(
                !Array.some(accounts, ({ enabled }) => enabled) &&
                  h.p.class("notice notice-warn").children(Icon(h, "info"), h.span(own.noWay)),
                Accounts(h, texts, accounts, {
                  label: labelOf,
                  about: own.about,
                  icon: "credit_card",
                  edit: h.props.route.search.edit,
                  href: (edit) => StaffRoute.Gateways.href({ search: { edit } }),
                  form: (account) =>
                    GatewayForm(h, {
                      props: { subject: null, initial: valuesOf(account, inputs[account.name]) },
                      onEmit: { Sent: () => Message.Saved() },
                      view: (form) =>
                        AccountInputs(h, words, texts, form, {
                          account,
                          inputs: inputs[account.name],
                          enabled: { label: own.offer },
                          href: StaffRoute.Gateways.href(),
                          before: {
                            setting: account.name === "paypal" ? "webhookId" : "webhookSecret",
                            view: told(account.name),
                          },
                        }),
                    }),
                }),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListGateways.layer, SaveGateway.layer]));
