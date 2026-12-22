import { Icon } from "@nmnmcc/material/Icon";
import { Array, Option, Schema } from "effect";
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
import { GatewayName, type GatewayView, ModuleInput, notificationsPath, type Told } from "#domain/Modules";
import { WaySettings } from "#domain/Payments";
import { addressIn } from "#domain/Site";

import { commands, queries } from "../../Client.ts";
import { brought } from "../../ModuleFields.ts";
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

/**
 * The form can hold the settings of any payment provider. What is wrong with
 * them is said by the plugin that brings it, as only the server has its schema.
 */
const GatewayForm = Form.make("GatewayForm", {
  input: ModuleInput,
  command: SaveGateway,
  args: (payload) => ({ payload }),
  forget: withoutSecrets,
});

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

      // How customers see the way, apart from what the provider is told.
      const seen = ({ currencies: taken, name: gateway }: GatewayView) =>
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
                  taken !== null && h.p.class("notice").children(own.way.takes(words.format.list(taken))),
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

      // A provider that sends all of its events has none to choose.
      const told = ({ label, name }: GatewayView, { events }: Told) =>
        h.section
          .class("notice stack")
          .children(
            h.h3(own.notifications),
            h.p(own.address(words.translate(label))),
            h.p(Copyable(h, { key: "address", props: { text: addressIn(visit.site, notificationsPath(name)) } })),
            Array.isReadonlyArrayNonEmpty(events) && h.p(own.events),
            Array.isReadonlyArrayNonEmpty(events) &&
              h.ul(
                ...Array.map(events, (event) =>
                  h.li.key(event).children(Copyable(h, { key: event, props: { text: event } })),
                ),
              ),
          );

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
                  label: ({ label }) => words.translate(label),
                  about: ({ about }) => words.translate(about),
                  icon: "credit_card",
                  edit: h.props.route.search.edit,
                  href: (edit) => StaffRoute.Gateways.href({ search: { edit } }),
                  form: (account) => {
                    const inputs = brought(words, account.fields);
                    return h.div.class("stack stack-l").children(
                      GatewayForm(h, {
                        props: { subject: null, initial: valuesOf(account, inputs) },
                        onEmit: { Sent: () => Message.Saved() },
                        view: (form) =>
                          AccountInputs(h, words, texts, form, {
                            account,
                            inputs,
                            enabled: { label: own.offer },
                            href: StaffRoute.Gateways.href(),
                            before:
                              account.notifications === null
                                ? undefined
                                : { setting: account.notifications.before, view: told(account, account.notifications) },
                          }),
                      }),
                      seen(account),
                    );
                  },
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
