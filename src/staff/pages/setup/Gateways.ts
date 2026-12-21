import { Icon } from "@nmnmcc/material/Icon";
import { Array, Option, Schema, SchemaTransformation } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Copyable } from "#components/Copyable";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Words } from "#components/Words";
import {
  fieldsOf,
  GatewayInput,
  GatewayName,
  gateways,
  notifications,
  notificationsPath,
  type SettingName,
} from "#domain/Modules";
import { WaySettings } from "#domain/Payments";
import { addressIn } from "#domain/Site";

import { commands, queries } from "../../Client.ts";
import { type Inputs, ModuleSettings } from "../../ModuleFields.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListCurrencies } from "../catalog/Parts.ts";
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
class ListWays extends UiHttpApi.QueryService<ListWays>()("staff/ListWays", {
  ...queries,
  group: "setup",
  endpoint: "ways",
}) {}
class SaveWay extends UiHttpApi.CommandService<SaveWay>()("staff/SaveWay", {
  ...commands,
  group: "setup",
  endpoint: "saveWay",
}) {}

const WayForm = Form.about("WayForm", GatewayName, {
  input: WaySettings,
  command: SaveWay,
  args: (payload, gateway) => ({ params: { gateway }, payload }),
});
const wayOf = Form.filled(WaySettings);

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
  authorizenet: fieldsOf(gateways.authorizenet.settings),
  banktransfer: fieldsOf(gateways.banktransfer.settings),
  gocardless: fieldsOf(gateways.gocardless.settings),
  mollie: fieldsOf(gateways.mollie.settings),
  paypal: fieldsOf(gateways.paypal.settings),
  stripe: fieldsOf(gateways.stripe.settings),
};

/** Nobody notifies wsctl of a bank transfer. */
const events: Readonly<Partial<Record<GatewayName, ReadonlyArray<string>>>> = notifications;

/** The setting above which the address for notifications stands: the one that the processor gives for them, else what follows the keys. */
const noticeBefore: Readonly<Partial<Record<GatewayName, SettingName>>> = {
  authorizenet: "sandbox",
  paypal: "webhookId",
};

const { Gateways: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Saved: {} });

export const Gateways = Html.component({
  name: "Gateways",
  props: Schema.Struct({ route: StaffRoute.subset(["Gateways"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    gateways: { query: ListGateways, args: () => ({}) },
    ways: { query: ListWays, args: () => ({}) },
    currencies: { query: ListCurrencies, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const own = texts.setup.modules;
      const labelOf = (name: GatewayName) => gateways[name].label || texts.modules.bankTransfer;

      // How customers see the way, apart from what the provider is told.
      const seen = (gateway: GatewayName) =>
        Loaded(
          h,
          words,
          AsyncResult.all({ ways: h.queries.ways, currencies: h.queries.currencies }),
          ({ currencies, ways }) =>
            WayForm(h, {
              props: {
                subject: gateway,
                initial: wayOf(
                  Option.getOrElse(
                    Array.findFirst(ways, (way) => way.gateway === gateway),
                    () => ({ name: {}, position: 0, atOrder: true, convertsTo: null }),
                  ),
                ),
              },
              onEmit: { Sent: () => Message.Saved() },
              view: (form) => {
                const fields = Fields.of(h, words, form);
                return fields.form(
                  h.h3(own.way.title),
                  fields.translated(fields.cell("name"), { label: own.way.name, hint: own.way.nameHint }),
                  fields.integer(fields.cell("position"), {
                    label: texts.support.departments.position,
                    hint: own.way.positionHint,
                  }),
                  fields.checkbox(fields.cell("atOrder"), { label: own.way.atOrder, hint: own.way.atOrderHint }),
                  fields.optionalSelect(fields.cell("convertsTo"), {
                    label: own.way.convertsTo,
                    hint: own.way.convertsToHint,
                    none: own.way.ownCurrency,
                    options: Array.map(currencies, ({ code }) => ({ value: code, label: code })),
                  }),
                  fields.finish(words.messages.common.save, StaffRoute.Gateways.href()),
                );
              },
            }),
        );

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
                    h.div.class("stack stack-l").children(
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
                              setting: noticeBefore[account.name] ?? "webhookSecret",
                              view: told(account.name),
                            },
                          }),
                      }),
                      seen(account.name),
                    ),
                }),
              ),
            ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([ListGateways.layer, SaveGateway.layer, ListWays.layer, SaveWay.layer, ListCurrencies.layer]),
  );
