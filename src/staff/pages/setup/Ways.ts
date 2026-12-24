/** The ways in which customers can pay: what each is called, where it stands, and in which currency it takes their money. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Icon } from "#components/Icon";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Status } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { GatewayName, type GatewayView } from "#domain/Modules";
import { WaySettings, type WayView } from "#domain/Payments";

import { commands, queries } from "../../Client.ts";
import { modulePlace } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { ListCurrencies } from "../catalog/Parts.ts";
import { ListGateways } from "./Parts.ts";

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
const filled = Form.filled(WaySettings);

const { Ways: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Saved: {} });

/** A provider that is set up, with how customers see it. */
interface Row {
  readonly gateway: GatewayView;
  readonly way: WayView;
}

export const Ways = Html.component({
  name: "Ways",
  props: Schema.Struct({ route: StaffRoute.subset(["Ways"]) }),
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
      const { setup, titles } = texts;
      const { format, messages, translate } = words;
      const own = setup.ways;
      const { edit } = h.props.route.search;

      const nameOf = ({ gateway, way }: Row) => translate(way.name) || translate(gateway.label);

      const form = ({ gateway: { currencies: taken, label, name }, way }: Row, codes: ReadonlyArray<string>) =>
        WayForm(h, {
          key: name,
          props: { subject: name, initial: filled(way) },
          onEmit: { Sent: () => Message.Saved() },
          view: (sent) => {
            const fields = Fields.of(h, words, sent);
            return fields.form(
              fields.translated(fields.cell("name"), { label: own.name, hint: own.nameHint(translate(label)) }),
              fields.integer(fields.cell("position"), { label: texts.support.departments.position }),
              fields.optionalSelect(fields.cell("convertsTo"), {
                label: own.convertsTo,
                hint: taken === null ? undefined : own.takes(format.list(taken)),
                none: own.ownCurrency,
                options: Array.map(codes, (value) => ({ value, label: value })),
              }),
              fields.checkbox(fields.cell("atOrder"), { label: own.atOrder }),
              fields.finish(messages.common.save, StaffRoute.Ways.href()),
            );
          },
        });

      const { currencies, gateways, ways } = h.queries;
      return Page(h, {
        props: { title: titles.Ways },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, { title: page.title(h.h1) }),
            Loaded(h, words, AsyncResult.all({ currencies, gateways, ways }), (loaded) => {
              // They come in the order in which customers see them.
              const rows = Array.flatMap(loaded.ways, (way): ReadonlyArray<Row> =>
                Array.map(
                  Array.filter(loaded.gateways, ({ name, settings }) => name === way.gateway && settings !== null),
                  (gateway) => ({ gateway, way }),
                ),
              );
              const open = Option.getOrUndefined(Array.findFirst(rows, ({ gateway }) => gateway.name === edit));
              const codes = Array.map(loaded.currencies, ({ code }) => code);
              return h.div.class("stack").children(
                !Array.some(rows, ({ gateway }) => gateway.enabled) &&
                  h.p.class("notice notice-warn").children(Icon(h, "info"), h.span(own.none)),
                Table(h, words, {
                  rows,
                  key: ({ gateway }) => gateway.name,
                  empty: {
                    add: {
                      label: titles.NewConnection,
                      href: StaffRoute.NewConnection.href({ search: { kind: "gateway" } }),
                    },
                  },
                  columns: [
                    {
                      name: setup.name,
                      cell: (row) =>
                        h.a
                          .attr("href", StaffRoute.Ways.href({ search: { edit: row.gateway.name } }))
                          .children(nameOf(row)),
                    },
                    {
                      name: own.connection,
                      cell: ({ gateway }) =>
                        h.a.attr("href", modulePlace.gateway(gateway.name).href).children(translate(gateway.label)),
                    },
                    {
                      name: own.currency,
                      cell: ({ gateway: { currencies: taken }, way: { convertsTo } }) =>
                        convertsTo ?? (taken === null ? own.ownCurrency : format.list(taken)),
                    },
                    {
                      name: own.atOrder,
                      cell: ({ way }) => (way.atOrder ? messages.common.yes : messages.common.no),
                    },
                    {
                      name: setup.state,
                      cell: ({ gateway }) =>
                        gateway.enabled ? Status(h, "good", setup.modules.inUse) : Status(h, "quiet", setup.isOff),
                    },
                  ],
                }),
                Front(h, {
                  props: { title: open === undefined ? null : nameOf(open), name: "edit" },
                  slots: { form: open === undefined ? null : form(open, codes) },
                }),
              );
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([ListGateways.layer, ListWays.layer, SaveWay.layer, ListCurrencies.layer]));
