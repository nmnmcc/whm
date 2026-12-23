import { Icon } from "@nmnmcc/material/Icon";
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Words } from "#components/Words";
import { GatewayName, type GatewayView } from "#domain/Modules";
import { WaySettings } from "#domain/Payments";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { ListCurrencies } from "../catalog/Parts.ts";
import { GatewayAccount, ListGateways } from "./GatewayAccount.ts";
import { Accounts } from "./ModuleForm.ts";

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

const { Gateways: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Saved: {} });

export const Gateways = Html.component({
  name: "Gateways",
  props: Schema.Struct({ route: StaffRoute.subset(["Gateways"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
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
      const { texts, words } = h.reads;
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
                  form: (account) =>
                    h.div.class("stack stack-l").children(
                      GatewayAccount(h, {
                        props: { account, back: StaffRoute.Gateways.href() },
                        onEmit: { Saved: () => Message.Saved() },
                      }),
                      seen(account),
                    ),
                }),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListGateways.layer, ListWays.layer, SaveWay.layer, ListCurrencies.layer]));
