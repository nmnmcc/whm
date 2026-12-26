/** The ways in which customers can pay: what each is called, for what and for whom it is, and in which currency it takes their money. */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Icon } from "#components/Icon";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head, Part } from "#components/Record";
import { Empty, Status } from "#components/Show";
import { Rows } from "#components/Table";
import { Words } from "#components/Words";
import type { CurrencyView } from "#domain/Currencies";
import { CustomerId } from "#domain/Ids";
import { GatewayName } from "#domain/Modules";
import { WaySettings, type WayHindrance } from "#domain/Payments";

import { queries } from "../../Client.ts";
import { customerQueries, WhichCustomer } from "../../CustomerField.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListCurrencies } from "../catalog/Parts.ts";
import { ListGroups } from "../customers/Groups.ts";
import { ArrangeWays, ListGateways, SaveWay } from "./Parts.ts";
import { wayName, type WayRow, WayTable } from "./WayTable.ts";

class ListWays extends UiHttpApi.QueryService<ListWays>()("staff/ListWays", {
  ...queries,
  group: "setup",
  endpoint: "ways",
}) {}
class TryWays extends UiHttpApi.QueryService<TryWays>()("staff/TryWays", {
  ...queries,
  group: "staffBilling",
  endpoint: "waysToPay",
}) {}

const WayForm = Form.about("WayForm", GatewayName, {
  input: WaySettings,
  command: SaveWay,
  args: (payload, gateway) => ({ params: { gateway }, payload }),
});
const filled = Form.filled(WaySettings);

const { Ways: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Saved: {}, Picked: { customer: CustomerId } });

export const Ways = Html.component({
  name: "Ways",
  props: Schema.Struct({ route: StaffRoute.subset(["Ways"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    gateways: { query: ListGateways, args: () => ({}) },
    ways: { query: ListWays, args: () => ({}) },
    currencies: { query: ListCurrencies, args: () => ({}) },
    /** Whoever may not see customers does not see for which groups a way is, and leaves them as they are. */
    groups: { query: ListGroups, args: ({ reads: { visit } }) => (visit.may("customers") ? {} : undefined) },
    trial: {
      query: TryWays,
      args: ({ props: { route } }) =>
        route.search.customer === undefined ? undefined : { params: { id: route.search.customer } },
    },
  },
})
  .make({
    init: () => null,
    update: {
      Saved: ($) =>
        $.run(address.push({ search: Struct.pick($.props.route.search, ["customer"]) }).pipe(Command.asNoop)),
      Picked: ($, { customer }) => $.run(address.push({ search: { customer } }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { setup, titles } = texts;
      const { format, messages, translate } = words;
      const own = setup.ways;
      const { customer, edit } = h.props.route.search;

      const form = (
        { gateway: { currencies: taken, keeps, label, name }, way }: WayRow,
        currencies: ReadonlyArray<CurrencyView>,
      ) =>
        WayForm(h, {
          key: name,
          props: { subject: name, initial: filled(way) },
          onEmit: { Sent: () => Message.Saved() },
          view: (sent) => {
            const fields = Fields.of(h, words, sent);
            const groups = Option.getOrElse(AsyncResult.value(h.queries.groups), () => []);
            const codes = Array.map(currencies, ({ code }) => ({ value: code, label: code }));
            const standard = Array.findFirst(currencies, ({ isDefault }) => isDefault);
            return fields.form(
              fields.translated(fields.cell("name"), { label: own.name, hint: own.nameHint(translate(label)) }),
              fields.checkbox(fields.cell("atOrder"), { label: own.atOrder }),
              fields.checkbox(fields.cell("atInvoice"), { label: own.atInvoice }),
              keeps && fields.checkbox(fields.cell("atRenewal"), { label: own.atRenewal }),
              codes.length > 1 &&
                fields.checks(fields.cell("currencies"), {
                  label: own.currencies,
                  hint: texts.catalog.promotions.noneMeansAll,
                  options: codes,
                }),
              fields.optionalSelect(fields.cell("convertsTo"), {
                label: own.convertsTo,
                hint: taken === null ? undefined : own.takes(format.list(taken)),
                none: own.ownCurrency,
                options: codes,
              }),
              Array.isReadonlyArrayNonEmpty(groups) &&
                fields.checks(fields.cell("groups"), {
                  label: titles.CustomerGroups,
                  hint: texts.catalog.promotions.noneMeansAll,
                  options: Array.map(groups, (group) => ({ value: group.id, label: group.name })),
                }),
              ...Option.match(standard, {
                onNone: () => [],
                onSome: (currency) => [
                  fields.optionalAmount(fields.cell("minimum"), currency, { label: own.minimum }),
                  fields.optionalAmount(fields.cell("maximum"), currency, { label: own.maximum }),
                ],
              }),
              fields.finish(
                messages.common.save,
                StaffRoute.Ways.href({ search: Struct.pick(h.props.route.search, ["customer"]) }),
              ),
            );
          },
        });

      /** What a customer is offered, and what keeps the other ways from them. */
      const trial = (rows: ReadonlyArray<WayRow>) => {
        const stateOf = (hindrance: WayHindrance | null, currency: string) =>
          hindrance === null
            ? Status(h, "good", own.available)
            : Status(h, "quiet", hindrance === "currency" ? own.notIn(currency) : own.otherGroup);
        return Part(
          h,
          { title: own.trial },
          h.div.class("stack").children(
            WhichCustomer(h, { onEmit: { Picked: ({ id }) => Message.Picked({ customer: id }) } }),
            customer !== undefined &&
              Loaded(h, words, h.queries.trial, ({ currency, customer: tried, ways }) =>
                h.div.class("stack").children(
                  h.p(
                    h.a
                      .attr("href", StaffRoute.Customer.href({ params: { id: tried.id } }))
                      .children(h.strong(tried.name)),
                    ` · ${currency}`,
                  ),
                  !Array.isReadonlyArrayNonEmpty(ways)
                    ? Empty(h, { text: own.none })
                    : Rows(h, words, {
                        rows: ways,
                        key: ({ gateway }) => gateway,
                        columns: [
                          {
                            name: setup.name,
                            cell: ({ gateway }) =>
                              Option.match(
                                Array.findFirst(rows, ({ id }) => id === gateway),
                                { onNone: () => gateway, onSome: (row) => wayName(words, row) },
                              ),
                          },
                          { name: setup.state, cell: ({ hindrance }) => stateOf(hindrance, currency) },
                        ],
                      }),
                ),
              ),
          ),
        );
      };

      const { currencies, gateways, ways } = h.queries;
      return Page(h, {
        props: { title: titles.Ways },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, { title: page.title(h.h1) }),
            Loaded(h, words, AsyncResult.all({ currencies, gateways, ways }), (loaded) => {
              // They come in the order in which customers see them.
              const rows = Array.flatMap(loaded.ways, (way): ReadonlyArray<WayRow> =>
                Array.map(
                  Array.filter(loaded.gateways, ({ name, settings }) => name === way.gateway && settings !== null),
                  (gateway) => ({ id: way.gateway, gateway, way }),
                ),
              );
              const open = Option.getOrUndefined(Array.findFirst(rows, ({ id }) => id === edit));
              return h.div.class("stack stack-l").children(
                !Array.some(rows, ({ gateway }) => gateway.enabled) &&
                  h.p.class("notice notice-warn").children(Icon(h, "info"), h.span(own.none)),
                Array.isReadonlyArrayEmpty(rows)
                  ? Empty(h, {
                      text: messages.common.nothing,
                      add: {
                        label: titles.NewConnection,
                        href: StaffRoute.NewConnection.href({ search: { kind: "gateway" } }),
                      },
                    })
                  : WayTable(h, { props: { rows } }),
                Array.isReadonlyArrayNonEmpty(rows) && visit.may("customers") && visit.may("billing") && trial(rows),
                Front(h, {
                  props: { title: open === undefined ? null : wayName(words, open), name: "edit" },
                  slots: { form: open === undefined ? null : form(open, loaded.currencies) },
                }),
              );
            }),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      ListGateways.layer,
      ListWays.layer,
      SaveWay.layer,
      ArrangeWays.layer,
      ListCurrencies.layer,
      ListGroups.layer,
      TryWays.layer,
      customerQueries,
    ]),
  );
